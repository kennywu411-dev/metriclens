import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WorkspaceProvider } from "@/lib/workspace";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "MetricLens · 经营问数与指标异动归因",
  description: "用中文问经营数据：问是多少，也问为什么变了；每个数字都能追溯到执行过的 SQL",
};

// 深色为默认；用户切换后记在 localStorage，首屏前同步应用，避免闪烁
const themeScript = `try{var t=localStorage.getItem("dp-theme");if(t!=="light")document.documentElement.classList.add("dark")}catch(e){document.documentElement.classList.add("dark")}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <WorkspaceProvider>
          <TooltipProvider delay={200}>{children}</TooltipProvider>
        </WorkspaceProvider>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
