"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useState } from "react";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { api } from "@/lib/api";

type Data = Awaited<ReturnType<typeof api.feedbackList>>;

/** 用户反馈：回答下面点的 👍 / 👎。👎 连同原因、SQL 一起记下来，是补充评测集的来源。 */
export function FeedbackPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.feedbackList().then(setData).catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-sm text-muted-foreground">连不上后端，读不到反馈记录。</p>;
  if (!data) return null;
  if (data.items.length === 0)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>还没有反馈</EmptyTitle>
          <EmptyDescription>在问数页的回答下面点 👍 或 👎，👎 会连同原因和 SQL 一起记在这里。</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        共 {data.counts.up + data.counts.down} 条：<ThumbsUp className="inline size-3.5" /> {data.counts.up} ·{" "}
        <ThumbsDown className="inline size-3.5" /> {data.counts.down}
      </p>
      <ul className="divide-y rounded-lg border">
        {data.items.slice(0, 10).map((f, i) => (
          <li key={i} className="flex items-start gap-3 px-4 py-3 text-sm">
            {f.rating === "down" ? (
              <ThumbsDown className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : (
              <ThumbsUp className="mt-0.5 size-4 shrink-0 text-primary" />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="truncate">{f.question}</p>
              {f.reason && <p className="text-muted-foreground">{f.reason}</p>}
            </div>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {f.db_id}
              {f.replay ? " · 回放" : ""} · {f.ts.slice(5, 16)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
