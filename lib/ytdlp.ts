/**
 * yt-dlp 실행 파일 관리.
 * Python 없이 쓰도록 운영체제별 단독 실행 파일을 bin/ 폴더에 자동으로 내려받고,
 * 며칠마다 최신 버전으로 업데이트한다 (YouTube가 자주 바뀌기 때문).
 */
import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const BIN_DIR = path.join(process.cwd(), "bin");
const STAMP = path.join(BIN_DIR, ".yt-dlp-updated");
const UPDATE_EVERY_MS = 3 * 24 * 60 * 60 * 1000;
const RELEASE = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/";

function assetName(): string {
  const { platform, arch } = process;
  if (platform === "win32") return arch === "arm64" ? "yt-dlp_arm64.exe" : "yt-dlp.exe";
  if (platform === "darwin") return "yt-dlp_macos";
  if (platform === "linux") return arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
  throw new Error(`지원하지 않는 운영체제입니다: ${platform}`);
}

const BIN_PATH = path.join(BIN_DIR, process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function download(): Promise<void> {
  await mkdir(BIN_DIR, { recursive: true });
  const res = await fetch(RELEASE + assetName(), { redirect: "follow" });
  if (!res.ok) throw new Error(`yt-dlp 다운로드 실패 (HTTP ${res.status})`);
  const tmp = BIN_PATH + ".download";
  await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
  await chmod(tmp, 0o755);
  await rename(tmp, BIN_PATH);
  await writeFile(STAMP, String(Date.now()));
}

let ready: Promise<string> | null = null;

/** yt-dlp 실행 파일 경로를 돌려준다. 없으면 내려받고, 오래됐으면 업데이트한다. */
export function ensureYtDlp(): Promise<string> {
  ready ??= (async () => {
    if (!(await exists(BIN_PATH))) {
      console.log("[yt-dlp] 실행 파일을 내려받는 중...");
      await download();
      return BIN_PATH;
    }
    const last = Number(await readFile(STAMP, "utf8").catch(() => "0"));
    if (Date.now() - last > UPDATE_EVERY_MS) {
      console.log("[yt-dlp] 최신 버전 확인 중...");
      await run(BIN_PATH, ["-U"]).catch((e) => console.warn("[yt-dlp] 업데이트 실패:", e.message));
      await writeFile(STAMP, String(Date.now()));
    }
    return BIN_PATH;
  })().catch((e) => {
    ready = null; // 실패하면 다음 요청 때 다시 시도
    throw e;
  });
  return ready;
}

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { maxBuffer: 256 * 1024 * 1024, timeout: 5 * 60 * 1000, windowsHide: true, encoding: "utf8" },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || err.message).trim().split("\n").filter((l) => l.includes("ERROR")).join("\n");
          reject(new Error(msg || stderr || err.message));
        } else resolve(stdout);
      },
    );
  });
}

/** yt-dlp를 실행해 JSON 출력을 파싱해서 돌려준다. */
export async function ytDlpJson<T = Record<string, unknown>>(args: string[]): Promise<T> {
  const bin = await ensureYtDlp();
  const out = await run(bin, ["--no-warnings", "--ignore-config", ...args]);
  return JSON.parse(out) as T;
}
