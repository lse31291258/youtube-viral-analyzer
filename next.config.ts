import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Agent SDK는 플랫폼별 Claude 실행 파일을 node_modules에서 찾으므로 번들하지 않는다.
  serverExternalPackages: ["@anthropic-ai/claude-agent-sdk"],
  images: { unoptimized: true },
};

export default nextConfig;
