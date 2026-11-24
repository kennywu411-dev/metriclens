import type { NextConfig } from "next";

// STATIC_EXPORT=1：构建成静态站点给 GitHub Pages 做在线演示（见 lib/api.ts 的 STATIC 模式），
// 部署在 /<仓库名> 子路径下，由 NEXT_PUBLIC_BASE_PATH 指定。其余情况是 Docker 用的 standalone。
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  output: staticExport ? "export" : "standalone",
  ...(staticExport ? { basePath, trailingSlash: true, images: { unoptimized: true } } : {}),
  devIndicators: false, // 开发模式角标会挡住侧栏底部，也会出现在截图里
};

export default nextConfig;
