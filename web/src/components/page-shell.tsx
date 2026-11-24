"use client";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/lib/workspace";

/** 指标目录、数据质量、评测等独立页面：外壳 + 标题 + 一句说明。 */
export function PageShell({
  title,
  note,
  showDb = true,
  children,
}: {
  title: string;
  note?: string;
  /** 页面内容跟当前库有关时在顶栏显示库名 */
  showDb?: boolean;
  children: React.ReactNode;
}) {
  const { db } = useWorkspace();
  return (
    <AppShell
      title={
        <span className="text-muted-foreground">
          <span className="text-foreground">{title}</span>
          {showDb && db && <span className="ml-2 font-mono text-xs">{db}</span>}
        </span>
      }
    >
      <main className="mx-auto w-full max-w-5xl space-y-10 px-4 py-10 md:px-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-medium tracking-tight text-balance">{title}</h1>
          {note && <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">{note}</p>}
        </div>
        {children}
      </main>
    </AppShell>
  );
}
