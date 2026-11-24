"use client";

import {
  BookMarked,
  ChartBar,
  ChartLine,
  ChartPie,
  CircleAlert,
  Clock,
  Database,
  FileCheck2,
  GitBranch,
  ListOrdered,
  Play,
  RotateCw,
  ScanSearch,
  ShieldCheck,
  Sigma,
  Sparkles,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
} from "@/components/ai-elements/chain-of-thought";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { AttributionView, NumberCheckBadge } from "@/components/attribution-view";
import { ChartView } from "@/components/chart-view";
import { DataTable } from "@/components/data-table";
import { MetricDetail, MetricTypeBadge } from "@/components/metric-card";
import { PlanEditor } from "@/components/plan-editor";
import { SqlBlock } from "@/components/sql-block";
import { TurnActions } from "@/components/turn-actions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Attribution, AttributionPlan, ChartSpec, Done, MetricDef, NumberCheck, Step, TableData } from "@/lib/api";
import { cn } from "@/lib/utils";

export type Turn = {
  id: string;
  question: string;
  status: "running" | "done" | "error" | "disconnected";
  steps: Step[];
  metrics?: MetricDef[];
  sql?: string;
  table?: TableData;
  chart?: ChartSpec;
  attribution?: Attribution;
  answer?: string;
  numberCheck?: NumberCheck;
  answerSource?: string;
  suggestions?: string[];
  error?: string;
  done?: Done;
  /** 这一轮用的是用户改过的计划 */
  planned?: boolean;
};

/** 修改归因计划的入口：回放模式下为空（改过的计划没有录制记录）。 */
export type PlanEdit = { db: string; onRun: (question: string, plan: AttributionPlan) => void } | null;
export type Ctx = { db: string; role: string };

const STEP_ICON: Record<string, LucideIcon> = {
  queue: Clock,
  semantic: BookMarked,
  plan: GitBranch,
  generate: Sparkles,
  execute: Play,
  check: ShieldCheck,
  correct: Wrench,
  attr_plan: ScanSearch,
  attr_total: Sigma,
  attr_decompose: GitBranch,
  attr_rank: ListOrdered,
  attr_answer: FileCheck2,
  attr_fallback: GitBranch,
};

/** 一步的补充说明：匹配到的口径、检查发现的问题、归因每一步算了什么。 */
function stepDescription(s: Step): React.ReactNode {
  if (s.matched) return s.matched.length > 0 ? `匹配到：${s.matched.join("、")}` : "没有匹配到指标字典里的口径";
  if (s.issues) return s.issues.length === 0 ? "没有发现问题" : null;
  if (s.name === "attr_plan" && s.current && s.base) return `${s.metric}：本期 ${s.current[0]} 起，对比基期 ${s.base[0]} 起`;
  if (s.name === "attr_decompose" && s.dimensions) return `${s.dimensions.length} 个维度（${s.dimensions.join("、")}），${s.queries} 条 SQL`;
  if (s.name === "attr_rank" && s.causes) return s.causes.length > 0 ? `${s.causes.join("；")}。${s.stop_reason ?? ""}` : "没有突出的原因";
  if (s.name === "attr_fallback") return s.reason;
  return null;
}

/** Agent 执行过程：每一步做了什么；出现纠错时把出错的 SQL、报错和修正后的 SQL 都摊开。 */
function AgentTrace({ turn, planEdit }: { turn: Turn; planEdit: PlanEdit }) {
  const [editing, setEditing] = useState(false);
  const running = turn.status === "running";
  const steps = turn.steps.filter((s) => s.name !== "queue");
  const corrections = steps.filter((s) => s.name === "correct").length;
  const showSql = corrections > 0;

  if (!running && turn.done?.cached) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Zap className="size-4 text-primary" />
        命中缓存，直接返回上次结果，没有调用模型
      </p>
    );
  }
  if (steps.length === 0 && !running) return null;

  const title = running ? (
    <Shimmer>{`${turn.steps.at(-1)?.label ?? "理解问题"}…`}</Shimmer>
  ) : (
    <span>
      执行过程 · {steps.length} 步
      {corrections > 0 && <span className="text-amber-600 dark:text-amber-400"> · 自动纠错 {corrections} 次</span>}
    </span>
  );

  return (
    <ChainOfThought defaultOpen className="space-y-3">
      <ChainOfThoughtHeader>{title}</ChainOfThoughtHeader>
      <ChainOfThoughtContent className="space-y-3">
        {steps.map((s, i) => {
          const failed = s.name === "check" && (s.issues?.length ?? 0) > 0;
          const isLast = i === steps.length - 1;
          return (
            <ChainOfThoughtStep
              key={i}
              icon={failed ? CircleAlert : (STEP_ICON[s.name] ?? Database)}
              status={running && isLast ? "active" : "complete"}
              label={<span className={cn(s.name === "correct" && "text-amber-600 dark:text-amber-400", failed && "text-destructive")}>{s.label}</span>}
              description={stepDescription(s)}
            >
              {failed && (
                <ul className="space-y-0.5 font-mono text-xs text-destructive/90">
                  {s.issues!.map((iss, k) => (
                    <li key={k} className="break-words">
                      {iss}
                    </li>
                  ))}
                </ul>
              )}
              {showSql && s.sql && <SqlBlock sql={s.sql} title={s.name === "correct" ? "修正后的 SQL" : "第一次生成的 SQL"} />}
              {s.name === "attr_plan" && s.confirmed && <p className="text-xs text-primary">按你确认的计划执行，跳过了模型映射</p>}
              {s.name === "attr_plan" && !running && planEdit && !editing && (
                <Button variant="outline" size="xs" onClick={() => setEditing(true)}>
                  计划不对？改一下再算
                </Button>
              )}
              {s.name === "attr_plan" && editing && planEdit && (
                <PlanEditor
                  db={planEdit.db}
                  step={s}
                  onCancel={() => setEditing(false)}
                  onSubmit={(p) => {
                    setEditing(false);
                    planEdit.onRun(turn.question, p);
                  }}
                />
              )}
            </ChainOfThoughtStep>
          );
        })}
      </ChainOfThoughtContent>
    </ChainOfThought>
  );
}

function Kpi({ table }: { table: TableData }) {
  const v = table.rows[0]?.[0];
  return (
    <div className="py-4">
      <div className="text-xs text-muted-foreground">{table.columns[0]}</div>
      <div className="mt-1 font-mono text-4xl font-medium tabular-nums tracking-tight">
        {typeof v === "number" ? v.toLocaleString("zh-CN", { maximumFractionDigits: 4 }) : String(v ?? "NULL")}
      </div>
    </div>
  );
}

type View = "chart" | "table" | "sql";
const CHART_TYPES: { type: ChartSpec["type"]; label: string; icon: LucideIcon }[] = [
  { type: "bar", label: "柱状图", icon: ChartBar },
  { type: "line", label: "折线图", icon: ChartLine },
  { type: "pie", label: "饼图", icon: ChartPie },
];

function Result({ turn }: { turn: Turn }) {
  const hasChart = !!turn.chart && turn.chart.type !== "table";
  // 不在首次渲染时定死：table 事件先于 chart 到达，那时还不知道有没有图
  const [picked, setView] = useState<View | null>(null);
  const view: View = picked ?? (hasChart ? "chart" : "table");
  const [chartType, setChartType] = useState<ChartSpec["type"] | null>(null);
  if (!turn.table || !turn.sql) return null;
  const chart = turn.chart && chartType ? { ...turn.chart, type: chartType } : turn.chart;
  const canSwitch = turn.chart && ["bar", "line", "pie"].includes(turn.chart.type);
  const tabs: { key: View; label: string; show: boolean }[] = [
    { key: "chart", label: turn.chart?.type === "kpi" ? "数值" : "图表", show: hasChart },
    { key: "table", label: "表格", show: true },
    { key: "sql", label: "SQL", show: true },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[view]}
          onValueChange={(v: string[]) => v[0] && setView(v[0] as View)}
          aria-label="结果视图"
        >
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <ToggleGroupItem key={t.key} value={t.key} className="px-3">
                {t.label}
              </ToggleGroupItem>
            ))}
        </ToggleGroup>
        {view === "chart" && canSwitch && (
          <ToggleGroup size="sm" value={chart?.type ? [chart.type] : []} onValueChange={(v: string[]) => v[0] && setChartType(v[0] as ChartSpec["type"])} aria-label="图表类型">
            {CHART_TYPES.map((c) => (
              <ToggleGroupItem key={c.type} value={c.type} aria-label={c.label} title={c.label}>
                <c.icon />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </div>
      {view === "chart" && chart && (chart.type === "kpi" ? <Kpi table={turn.table} /> : <ChartView spec={chart} data={turn.table} />)}
      {view === "table" && <DataTable data={turn.table} />}
      {view === "sql" && <SqlBlock sql={turn.sql} title="最终执行的 SQL（只读）" />}
    </div>
  );
}

/** 本题用到的指标口径：点开看定义，知道数字是按哪个口径算的。 */
function UsedMetrics({ metrics }: { metrics: MetricDef[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const current = metrics.find((m) => m.id === open || m.name === open);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground">按这些口径计算</span>
        {metrics.map((m) => {
          const key = m.id ?? m.name;
          return (
            <button
              key={key}
              onClick={() => setOpen(open === key ? null : key)}
              aria-expanded={open === key}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                open === key ? "border-primary/50 bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m.name}
            </button>
          );
        })}
      </div>
      {current && (
        <div className="rounded-lg border px-4 py-3">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="font-medium">{current.name}</span>
            {current.type && <MetricTypeBadge m={current} />}
          </div>
          {current.lineage ? <MetricDetail m={current} /> : <p className="text-muted-foreground">{current.description}</p>}
        </div>
      )}
    </div>
  );
}

function Meta({ turn }: { turn: Turn }) {
  const d = turn.done;
  if (!d || turn.status !== "done") return null;
  const rows = turn.attribution ? `${turn.attribution.evidence.length} 条 SQL` : `${turn.table?.total_rows ?? turn.table?.rows.length ?? 0} 行`;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted-foreground tabular-nums">
      {d.cached && (
        <span className="inline-flex items-center gap-1 text-primary">
          <Zap className="size-3" />
          命中缓存
        </span>
      )}
      <span>{d.latency_s.toFixed(1)} s</span>
      <span>${d.cost_usd.toFixed(4)}</span>
      <span>{rows}</span>
      {d.replay && <span>回放 · 录制时模型 {d.recorded_model ?? d.model}</span>}
    </p>
  );
}

/** 回答：第一段是结论，加重；后面的解释段落降一级。 */
function Answer({ text }: { text: string }) {
  const [lead, ...rest] = text.split(/\n\s*\n/);
  return (
    <div className="max-w-[68ch] space-y-3 text-[15px] leading-relaxed">
      <p className="font-medium text-foreground">{lead}</p>
      {rest.map((p, i) => (
        <p key={i} className="text-foreground/80">
          {p}
        </p>
      ))}
    </div>
  );
}

export function TurnView({
  turn,
  onRetry,
  onAsk,
  planEdit = null,
  ctx,
}: {
  turn: Turn;
  onRetry: () => void;
  onAsk: (q: string) => void;
  planEdit?: PlanEdit;
  ctx: Ctx;
}) {
  const running = turn.status === "running";
  return (
    <div className="space-y-6">
      <Message from="user">
        <MessageContent>
          {turn.question}
          {turn.planned && <span className="text-xs text-muted-foreground">（按修改后的计划）</span>}
        </MessageContent>
      </Message>

      <Message from="assistant" className="max-w-full">
        <MessageContent className="w-full gap-5 overflow-visible">
          <AgentTrace turn={turn} planEdit={planEdit} />

          {running && !turn.table && !turn.attribution && (
            <div className="space-y-2" aria-hidden>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-48 w-full" />
            </div>
          )}

          {turn.answer && <Answer text={turn.answer} />}
          {turn.numberCheck && <NumberCheckBadge check={turn.numberCheck} source={turn.answerSource} />}
          {turn.metrics && turn.metrics.length > 0 && <UsedMetrics metrics={turn.metrics} />}
          {turn.attribution ? <AttributionView data={turn.attribution} /> : <Result turn={turn} />}

          {(turn.status === "error" || turn.status === "disconnected") && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div className="flex-1 space-y-2">
                <p>{turn.status === "disconnected" ? "连接中断，没有收到完整结果。" : turn.error}</p>
                {turn.sql && turn.status === "error" && <SqlBlock sql={turn.sql} />}
              </div>
              <Button variant="ghost" size="sm" onClick={onRetry}>
                <RotateCw />
                重试
              </Button>
            </div>
          )}

          <Meta turn={turn} />
          {turn.status === "done" && <TurnActions turn={turn} db={ctx.db} role={ctx.role} />}
          {turn.suggestions && turn.suggestions.length > 0 && (
            <Suggestions>
              {turn.suggestions.map((q) => (
                <Suggestion key={q} suggestion={q} onClick={onAsk} />
              ))}
            </Suggestions>
          )}
        </MessageContent>
      </Message>
    </div>
  );
}
