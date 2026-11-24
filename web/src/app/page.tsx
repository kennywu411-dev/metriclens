"use client";

import { ArrowUp, SquarePen } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { AppShell } from "@/components/app-shell";
import { type Turn, TurnView } from "@/components/turn-view";
import { Button } from "@/components/ui/button";
import { api, ask, type AttributionPlan } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()));
const WHY = /为什么|为啥|原因|导致|怎么回事/;

function Examples({ examples, tags, onAsk }: { examples: string[]; tags: Record<string, string>; onAsk: (q: string) => void }) {
  const groups = [
    { title: "为什么变了", items: examples.filter((q) => WHY.test(q)) },
    { title: "是多少", items: examples.filter((q) => !WHY.test(q)) },
  ].filter((g) => g.items.length > 0);
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.title} className="space-y-2">
          <h2 className="text-xs text-muted-foreground">{g.title}</h2>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {g.items.map((q) => (
              <li key={q}>
                <button
                  onClick={() => onAsk(q)}
                  className="flex h-full w-full flex-col gap-1 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 active:scale-[0.99]"
                >
                  <span className="text-sm leading-snug text-foreground/90">{q}</span>
                  {tags[q] && <span className="text-xs text-primary/90">{tags[q]}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const { db, role, health, backendDown, epoch } = useWorkspace();
  const [examples, setExamples] = useState<string[]>([]);
  const [tags, setTags] = useState<Record<string, string>>({});
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [session, setSession] = useState(newId);
  const running = turns.some((t) => t.status === "running");
  const replay = !!health?.replay;

  useEffect(() => {
    if (!db) return;
    let stale = false;
    api
      .examples(db, role || undefined)
      .then((e) => !stale && setExamples(e))
      .catch(() => !stale && setExamples([]));
    api
      .exampleTags(db, role || undefined)
      .then((t) => !stale && setTags(t))
      .catch(() => !stale && setTags({}));
    return () => {
      stale = true;
    };
  }, [db, role]);

  // 换库或换角色：开新会话（追问上下文不跨库、不跨角色）
  useEffect(() => {
    setTurns([]);
    setSession(newId());
  }, [epoch]);

  const patch = (id: string, f: (t: Turn) => Turn) => setTurns((ts) => ts.map((t) => (t.id === id ? f(t) : t)));

  const run = useCallback(
    async (question: string, existingId?: string, plan?: AttributionPlan) => {
      const id = existingId ?? newId();
      const fresh: Turn = { id, question, status: "running", steps: [], planned: !!plan };
      setTurns((ts) => (existingId ? ts.map((t) => (t.id === id ? fresh : t)) : [...ts.map((t) => ({ ...t, suggestions: undefined })), fresh]));
      try {
        const complete = await ask({ session_id: session, db_id: db, question, role: role || undefined, plan }, (e) => {
          patch(id, (t) => {
            switch (e.event) {
              case "step":
                return { ...t, steps: [...t.steps, e.data] };
              case "metrics":
                return { ...t, metrics: e.data.items };
              case "sql":
                return { ...t, sql: e.data.sql };
              case "table":
                return { ...t, table: e.data };
              case "chart":
                return { ...t, chart: e.data };
              case "attribution":
                return { ...t, attribution: e.data };
              case "answer":
                return { ...t, answer: e.data.text, numberCheck: e.data.number_check, answerSource: e.data.source };
              case "suggestions":
                return { ...t, suggestions: e.data.questions };
              case "error":
                return { ...t, status: "error", error: e.data.message, sql: e.data.sql ?? t.sql };
              case "done":
                return { ...t, done: e.data, status: t.status === "error" ? "error" : "done" };
            }
          });
        });
        if (!complete) patch(id, (t) => ({ ...t, status: "disconnected" }));
      } catch (err) {
        // 后端明确拒绝（限流等）时原样展示，其余才是连不上
        const e = err as Error;
        const message = e.name === "HttpError" ? e.message : `无法连接后端：${e.message}`;
        patch(id, (t) => ({ ...t, status: "error", error: message }));
      }
    },
    [db, session, role],
  );

  const submit = () => {
    const q = input.trim();
    if (!q || running || !db) return;
    setInput("");
    run(q);
  };

  const reset = () => {
    setTurns([]);
    setSession(newId());
  };

  return (
    <AppShell
      scroll={false}
      title={
        <span className="text-muted-foreground">
          <span className="text-foreground">问数</span>
          {db && <span className="ml-2 font-mono text-xs">{db}</span>}
        </span>
      }
      actions={
        <Button variant="ghost" size="sm" onClick={reset} disabled={running || turns.length === 0}>
          <SquarePen />
          新对话
        </Button>
      }
    >
      {turns.length === 0 ? (
        // 空状态不放进 Conversation：它会自动滚到底，手机上标题会被滚出视野
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8 md:px-8">
            {backendDown && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
                连不上后端。运行 <code className="font-mono">make demo</code>（回放模式，不需要 API key），或{" "}
                <code className="font-mono">uv run uvicorn metriclens.api:app --port 8000</code>，再刷新页面。
              </p>
            )}

            {turns.length === 0 && !backendDown && (
              <section className="space-y-8 md:pt-[8vh]">
                <div className="space-y-2">
                  <h1 className="text-2xl font-medium tracking-tight text-balance">问“是多少”，也问“为什么变了”</h1>
                  <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
                    归因的分解、排序、下钻全部由 SQL 和代码完成，回答里的每个数字都和 SQL 结果逐个核对。
                  </p>
                  {replay && (
                    <p className="text-xs text-muted-foreground">
                      回放模式：播放录制的真实运行（含当时的耗时和花费），不调用模型，只能问下面这些问题。
                    </p>
                  )}
                  {health && !replay && health.api_key === false && (
                    <p className="text-xs text-destructive">
                      没有配置 API key，提问会失败。可以用 <code className="font-mono">make demo</code> 启动回放模式体验。
                    </p>
                  )}
                </div>
                {examples.length > 0 && <Examples examples={examples} tags={tags} onAsk={run} />}
              </section>
            )}

          </div>
        </div>
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mx-auto w-full max-w-3xl gap-10 px-4 py-8 md:px-8">
            {turns.map((t) => (
              <TurnView
                key={t.id}
                turn={t}
                onRetry={() => run(t.question, t.id)}
                onAsk={(q) => !running && run(q)}
                planEdit={replay ? null : { db, onRun: (q, p) => !running && run(q, undefined, p) }}
                ctx={{ db, role }}
              />
            ))}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      )}

      <div className="shrink-0 px-4 pb-5 md:px-8">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border bg-surface px-3 py-2 shadow-[0_1px_2px_oklch(0_0_0/0.06),0_8px_24px_-12px_oklch(0_0_0/0.25)] focus-within:border-primary/40"
        >
          <label htmlFor="q" className="sr-only">
            问题
          </label>
          <textarea
            id="q"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={turns.length ? "接着追问" : "问一个数，或者问某个指标为什么变了"}
            className="max-h-40 min-h-[2.25rem] flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground/80"
          />
          <Button type="submit" size="icon" disabled={!input.trim() || running || !db} aria-label="发送" className="mb-0.5 size-8">
            <ArrowUp />
          </Button>
        </form>
      </div>
    </AppShell>
  );
}
