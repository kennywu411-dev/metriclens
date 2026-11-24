"use client";

import { Copy, FileDown, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { MessageAction, MessageActions } from "@/components/ai-elements/message";
import type { Turn } from "@/components/turn-view";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** 归因结果导出成 Markdown 报告：结论、数字核对、原因、两期数值、每条 SQL。可以直接贴进周报。 */
function toMarkdown(turn: Turn, db: string): string {
  const a = turn.attribution;
  const lines = [`# ${turn.question}`, "", `数据库：${db}　生成时间：${new Date().toLocaleString("zh-CN")}`, ""];
  if (turn.answer) lines.push("## 结论", "", turn.answer, "");
  if (turn.numberCheck) {
    const c = turn.numberCheck;
    lines.push(`> 数字核对：回答里 ${c.total} 个数字，${c.unmatched.length === 0 ? "全部对上 SQL 结果" : `${c.unmatched.length} 个没对上`}。`, "");
  }
  if (a) {
    lines.push("## 原因（按重要性）", "");
    a.causes.forEach((c, i) => lines.push(`${i + 1}. ${c.label}：占总变化 ${(c.contribution * 100).toFixed(1)}%${c.note ? `；${c.note}` : ""}`));
    if (a.causes.length === 0) lines.push("没有找到突出的原因。");
    if (a.stop_reason) lines.push("", `停止下钻：${a.stop_reason}`);
    lines.push("", `## 执行的 SQL（${a.evidence.length} 条，只读）`, "");
    a.evidence.forEach((e) => lines.push(`### ${e.id} ${e.purpose}`, "", "```sql", e.sql, "```", ""));
  } else if (turn.sql) {
    lines.push("## SQL", "", "```sql", turn.sql, "```", "");
  }
  return lines.join("\n");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

export function TurnActions({ turn, db, role }: { turn: Turn; db: string; role: string }) {
  const [rated, setRated] = useState<"up" | "down" | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");

  const send = async (rating: "up" | "down", why = "") => {
    try {
      await api.feedback(
        {
          db_id: db,
          question: turn.question,
          rating,
          reason: why,
          sql: turn.sql ?? "",
          answer: turn.answer ?? "",
          model: turn.done?.recorded_model ?? turn.done?.model ?? "",
          replay: !!turn.done?.replay,
        },
        role || undefined,
      );
      setRated(rating);
      setAsking(false);
      toast.success(rating === "down" ? "已记入 bad case，评测页可以看到" : "感谢反馈");
    } catch {
      toast.error("反馈没有发出去，请稍后再试");
    }
  };

  return (
    <div className="space-y-2">
      <MessageActions className="-ml-2">
        <MessageAction tooltip="有用" label="有用" onClick={() => send("up")} disabled={!!rated} className={rated === "up" ? "text-primary" : ""}>
          <ThumbsUp className="size-4" />
        </MessageAction>
        <MessageAction tooltip="不对" label="不对" onClick={() => setAsking(true)} disabled={!!rated} className={rated === "down" ? "text-destructive" : ""}>
          <ThumbsDown className="size-4" />
        </MessageAction>
        {turn.answer && (
          <MessageAction
            tooltip="复制回答"
            label="复制回答"
            onClick={() => navigator.clipboard.writeText(turn.answer!).then(() => toast.success("已复制"))}
          >
            <Copy className="size-4" />
          </MessageAction>
        )}
        <MessageAction
          tooltip="导出报告（Markdown）"
          label="导出报告"
          onClick={() => download(`metriclens-${new Date().toISOString().slice(0, 10)}.md`, toMarkdown(turn, db))}
        >
          <FileDown className="size-4" />
        </MessageAction>
      </MessageActions>
      {asking && (
        <form
          className="flex max-w-xl items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send("down", reason.trim());
          }}
        >
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="哪里不对？比如：口径应该排除已退款订单"
            maxLength={500}
            className="h-8 flex-1 rounded-md border bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <Button type="submit" size="sm">
            记为 bad case
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
            取消
          </Button>
        </form>
      )}
    </div>
  );
}
