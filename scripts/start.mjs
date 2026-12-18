/**
 * 더블클릭 실행용 런처 (start.bat / start.command 가 이 파일을 실행).
 *
 * 1) 처음이거나 package.json 이 바뀌었으면 npm install
 * 2) 소스가 바뀌었으면 앱을 다시 빌드 (next build)
 * 3) Claude 구독 로그인이 안 돼 있으면 로그인 창을 띄움
 * 4) 앱을 켜고 인터넷 창(브라우저)을 자동으로 열어 줌
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IS_WIN = process.platform === "win32";
const NPM = IS_WIN ? "npm.cmd" : "npm";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const INSTALL_STAMP = path.join(ROOT, "node_modules", ".installed-hash");
const BUILD_ID = path.join(ROOT, ".next", "BUILD_ID");

const say = (msg = "") => console.log(msg);

function fail(msg) {
  say();
  say("=".repeat(60));
  say("[문제 발생] " + msg);
  say("=".repeat(60));
  say("이 창의 내용을 캡처해서 Claude에게 보여 주세요.");
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  // Windows의 npm.cmd 는 shell 을 거쳐야 실행된다
  return spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell: IS_WIN && cmd.endsWith(".cmd"), ...opts });
}

// ------------------------------------------------------------ 1. 패키지 설치
function checkNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 20 || (major === 20 && minor < 9)) {
    fail(`Node.js 20.9 이상이 필요합니다. 지금 버전: ${process.versions.node}\nhttps://nodejs.org 에서 LTS 버전을 설치해 주세요.`);
  }
}

function installPackages() {
  const files = ["package.json", "package-lock.json"].filter((f) => existsSync(path.join(ROOT, f)));
  const hash = createHash("sha256");
  for (const f of files) hash.update(readFileSync(path.join(ROOT, f)));
  const want = hash.digest("hex");
  const have = existsSync(INSTALL_STAMP) ? readFileSync(INSTALL_STAMP, "utf8") : "";
  if (want === have && existsSync(NEXT_BIN)) return;

  say("▶ 필요한 프로그램을 설치하는 중입니다. (처음엔 1~3분 걸려요)");
  const r = run(NPM, ["install", "--no-audit", "--no-fund"]);
  if (r.status !== 0) fail("패키지 설치(npm install)에 실패했습니다. 인터넷 연결을 확인해 주세요.");
  writeFileSync(INSTALL_STAMP, want);
}

// ------------------------------------------------------------ 2. 빌드
function newestMtime(p) {
  if (!existsSync(p)) return 0;
  const st = statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(p).map((f) => newestMtime(path.join(p, f))));
}

function buildIfNeeded() {
  const sources = ["app", "lib", "package.json", "next.config.ts", "tsconfig.json"].map((p) => path.join(ROOT, p));
  const srcTime = Math.max(...sources.map(newestMtime));
  const builtTime = existsSync(BUILD_ID) ? statSync(BUILD_ID).mtimeMs : 0;
  if (builtTime > srcTime) return;

  say("▶ 앱을 준비(빌드)하는 중입니다. (1분 정도 걸려요)");
  const r = run(process.execPath, [NEXT_BIN, "build"], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
  if (r.status !== 0) fail("앱 빌드(next build)에 실패했습니다. 위에 나온 오류를 확인해 주세요.");
}

// ------------------------------------------------------------ 3. Claude 로그인
function claudeCli() {
  // Agent SDK 안에 들어 있는 운영체제별 Claude 실행 파일
  const require = createRequire(path.join(ROOT, "package.json"));
  const exe = IS_WIN ? "claude.exe" : "claude";
  const candidates = [`${process.platform}-${process.arch}`, `${process.platform}-${process.arch}-musl`];
  for (const c of candidates) {
    try {
      const dir = path.dirname(require.resolve(`@anthropic-ai/claude-agent-sdk-${c}/package.json`));
      if (existsSync(path.join(dir, exe))) return path.join(dir, exe);
    } catch {
      /* 이 플랫폼 패키지가 없으면 다음 후보 */
    }
  }
  return "claude"; // PC에 설치된 Claude Code
}

function loggedIn(cli, env) {
  const r = spawnSync(cli, ["auth", "status", "--json"], { encoding: "utf8", env, timeout: 60_000 });
  try {
    return Boolean(JSON.parse(r.stdout).loggedIn);
  } catch {
    return false;
  }
}

function ensureLogin() {
  const cli = claudeCli();
  const env = { ...process.env };
  if (env.USE_API_KEY !== "1") delete env.ANTHROPIC_API_KEY; // 구독 로그인 기준으로 확인

  if (loggedIn(cli, env)) {
    say("▶ Claude 로그인 확인 완료");
    return;
  }
  say();
  say("▶ Claude 로그인이 필요합니다. (처음 한 번만)");
  say("  곧 인터넷 창이 열리면 Claude 유료 구독(Pro/Max) 계정으로 로그인해 주세요.");
  say("  로그인을 마치면 이 창으로 돌아오세요.");
  say();
  const r = spawnSync(cli, ["auth", "login", "--claudeai"], { stdio: "inherit", env });
  if (r.error) fail("Claude 로그인 도구를 찾지 못했습니다.");
  if (!loggedIn(cli, env)) fail("Claude 로그인이 확인되지 않았습니다. 다시 실행해서 로그인해 주세요.");
  say("▶ Claude 로그인 완료");
}

// ------------------------------------------------------------ 4. 앱 실행
function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function freePort(start = 3000) {
  for (let p = start; p < start + 20; p++) if (await portFree(p)) return p;
  fail("사용할 수 있는 포트를 찾지 못했습니다.");
}

function openBrowser(url) {
  const [cmd, args] = IS_WIN ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    /* 브라우저를 못 열면 주소를 직접 입력하면 된다 */
  }
}

async function startApp() {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const app = spawn(process.execPath, [NEXT_BIN, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  app.on("exit", (code) => {
    if (code) fail("앱이 종료되었습니다. 위에 나온 오류 메시지를 확인해 주세요.");
    process.exit(0);
  });

  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  say();
  say("=".repeat(60));
  say(`  ✅ 앱이 켜졌습니다!  ${url}`);
  say("  인터넷 창이 자동으로 열립니다. (안 열리면 위 주소를 직접 입력)");
  say("  ⚠️  이 창을 닫으면 앱도 꺼집니다. 다 쓰면 이 창을 닫으세요.");
  say("=".repeat(60));
  openBrowser(url);

  const stop = () => {
    app.kill();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

say("YouTube 분석기를 시작합니다.");
checkNode();
installPackages();
buildIfNeeded();
ensureLogin();
await startApp();
