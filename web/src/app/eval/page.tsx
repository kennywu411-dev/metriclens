"use client";

import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";

import { FeedbackPanel } from "@/components/feedback-panel";
import { PageShell } from "@/components/page-shell";
import { SqlBlock } from "@/components/sql-block";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import data from "@/data/eval.json";
import { cn } from "@/lib/utils";

type Stats = {
  n: number;
  ex: number;
  ci: number[];
  cost_per_q: number;
  p50: number;
  p95: number;
  by_difficulty: Record<string, number>;
  p_vs_prev?: number;
  p_vs_e4?: number;
};

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const pval = (p?: number) => (p === undefined ? "" : p < 0.001 ? "p<0.001" : `p=${p.toFixed(3)}`);

/** 两组柱状图（shadcn Charts / Recharts）。Y 轴贴近数据范围，差几个点也看得出来。 */
function PairBars({ rows, a, b, domain }: { rows: Record<string, string | number>[]; a: string; b: string; domain: [number, number] }) {
  const config = {
    [a]: { label: a, color: "var(--chart-1)" },
    [b]: { label: b, color: "var(--chart-2)" },
  } satisfies ChartConfig;
  return (
    <ChartContainer config={config} className="h-64 w-full">
      <BarChart data={rows} margin={{ top: 20, left: -12, right: 4 }} barGap={4}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={domain} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} width={48} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        {[a, b].map((k) => (
          <Bar key={k} dataKey={k} fill={`var(--color-${k})`} radius={3} maxBarSize={28}>
            <LabelList dataKey={k} position="top" className="fill-muted-foreground" fontSize={10} />
          </Bar>
        ))}
      </BarChart>
    </ChartContainer>
  );
}

function Stat({ value, label, sub }: { value: string; label: string; sub: string }) {
  return (
    <div className="space-y-1">
      <div className="font-mono text-2xl font-medium whitespace-nowrap tabular-nums tracking-tight">{value}</div>
      <div className="text-sm">{label}</div>
      <div className="text-xs leading-relaxed text-muted-foreground">{sub}</div>
    </div>
  );
}

function Table({ head, rows, align, wrap }: { head: string[]; rows: (string | number)[][]; align?: ("l" | "r")[]; wrap?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-surface text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cn("whitespace-nowrap px-3 py-2 font-medium", align?.[i] === "r" ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td
                  key={ci}
                  className={cn(
                    "px-3 py-2 align-top",
                    wrap ? "min-w-[9rem] leading-relaxed" : "whitespace-nowrap",
                    align?.[ci] === "r" && "text-right font-mono tabular-nums",
                  )}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Ladder() {
  const ladder = data.ladder as unknown as { key: string; label: string; run_id: string; sonnet: Stats; haiku: Stats }[];
  const rows = ladder.map((l) => ({ name: l.key, Sonnet: +(l.sonnet.ex * 100).toFixed(1), Haiku: +(l.haiku.ex * 100).toFixed(1) }));
  return (
    <>
      <PairBars rows={rows} a="Sonnet" b="Haiku" domain={[55, 80]} />
      <Table
        head={["实验", "说明", "Sonnet EX", "相对上一步", "Haiku EX", "相对上一步", "Sonnet 单题成本", "Sonnet P50"]}
        align={["l", "l", "r", "r", "r", "r", "r", "r"]}
        rows={ladder.map((l) => [
          l.key,
          l.label,
          pct(l.sonnet.ex),
          l.key === "Agent" ? `vs E4 ${pval(l.sonnet.p_vs_e4)}` : pval(l.sonnet.p_vs_prev),
          pct(l.haiku.ex),
          l.key === "Agent" ? `vs E4 ${pval(l.haiku.p_vs_e4)}` : pval(l.haiku.p_vs_prev),
          `$${l.sonnet.cost_per_q.toFixed(4)}`,
          `${l.sonnet.p50}s`,
        ])}
      />
    </>
  );
}

function Models() {
  const f = data.final as unknown as Record<string, Stats & { mean?: number; std?: number; runs: number[] | null; p_vs_haiku?: number; haiku_paired_ex?: number }>;
  const s100 = data.same100 as unknown as Record<string, Stats>;
  const cn = (data as unknown as { cn_models: (Stats & { name: string; p_vs_haiku: number; p_vs_sonnet: number; haiku_paired_ex: number; sonnet_paired_ex: number })[] }).cn_models;
  return (
    <div className="grid gap-8">
      <div className="space-y-2">
        <h3 className="text-sm text-muted-foreground">最终配置 E4，500 题</h3>
        <Table
          head={["模型", "EX", "simple", "moderate", "challenging", "单题成本"]}
          align={["l", "r", "r", "r", "r", "r"]}
          rows={(["haiku", "sonnet", "opus", "qwen"] as const).map((m) => [
            m === "opus" ? "Opus（疑似污染）" : m === "qwen" ? "qwen2.5-coder:7b（本地）" : m[0].toUpperCase() + m.slice(1),
            f[m].mean !== undefined ? `${pct(f[m].mean!)} ± ${(f[m].std! * 100).toFixed(2)}` : pct(f[m].ex),
            pct(f[m].by_difficulty.simple, 0),
            pct(f[m].by_difficulty.moderate, 0),
            pct(f[m].by_difficulty.challenging, 0),
            m === "qwen" ? "本地" : `$${f[m].cost_per_q.toFixed(4)}`,
          ])}
        />
        <p className="text-xs text-muted-foreground">
          Haiku、Sonnet 为 3 次运行均值 ± 标准差（百分点）；本地模型跑 1 次，与 Haiku 首次运行逐题配对：{pct(f.qwen.haiku_paired_ex!)} vs {pct(f.qwen.ex)}，{pval(f.qwen.p_vs_haiku!)}。
        </p>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm text-muted-foreground">国产 API 模型，最终配置 E4，500 题</h3>
        <Table
          head={["模型", "EX", "95% CI", "simple", "moderate", "challenging", "单题成本", "P95 延迟", "vs Haiku", "vs Sonnet"]}
          align={["l", "r", "r", "r", "r", "r", "r", "r", "r", "r"]}
          rows={cn.map((m) => [
            m.name,
            pct(m.ex),
            `${pct(m.ci[0], 0)} - ${pct(m.ci[1], 0)}`,
            pct(m.by_difficulty.simple, 0),
            pct(m.by_difficulty.moderate, 0),
            pct(m.by_difficulty.challenging, 0),
            `$${m.cost_per_q.toFixed(4)}`,
            `${m.p95}s`,
            `${pct(m.haiku_paired_ex)} · ${pval(m.p_vs_haiku)}`,
            `${pct(m.sonnet_paired_ex)} · ${pval(m.p_vs_sonnet)}`,
          ])}
        />
        <p className="text-xs text-muted-foreground">
          经 OpenAI 兼容接口接入，JSON 模式、temperature 0，各跑 1 次；配对对象是 Haiku、Sonnet 的 E4 首次运行（括号前为对方在同题上的 EX）。逐字复现标准答案的题数低于 Claude，没有污染迹象。
        </p>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm text-muted-foreground">同 100 题（分层抽样），含本地开源模型</h3>
        <Table
          head={["模型", "EX", "95% CI", "P50 延迟", "单题成本"]}
          align={["l", "r", "r", "r", "r"]}
          rows={Object.entries(s100).map(([m, s]) => [
            m,
            pct(s.ex, 0),
            `${pct(s.ci[0], 0)} - ${pct(s.ci[1], 0)}`,
            `${s.p50}s`,
            m.startsWith("qwen") ? "本地" : `$${s.cost_per_q.toFixed(4)}`,
          ])}
        />
        <p className="text-xs text-muted-foreground">qwen2.5-coder:7b 经 Ollama 运行于 M4 16GB；与 Haiku 的差距在 100 题上不显著。</p>
      </div>
    </div>
  );
}

function Routing() {
  type R = { ex_mean: number; ex_std?: number; escalated_mean?: number; cost_mean: number };
  const r = (data as unknown as { route: { haiku: R; sonnet: R; oracle: R; rules: Record<string, R>; live: { ex: number; escalated: number; cost: number } } }).route;
  const names: Record<string, string> = { r1_any_fix: "r1：触发纠错就升级", r2_unresolved: "r2：纠错后仍有问题才升级", r3_fix_or_complex: "r3：r1 或关联 ≥ 3 张表" };
  const ratio = (c: number) => `${Math.round((c / r.sonnet.cost_mean) * 100)}%`;
  return (
    <>
      <Table
        head={["方案", "EX", "升级题数", "500 题成本", "成本 / 全 Sonnet"]}
        align={["l", "r", "r", "r", "r"]}
        rows={[
          ["全用 Haiku", pct(r.haiku.ex_mean), "0", `$${r.haiku.cost_mean.toFixed(3)}`, ratio(r.haiku.cost_mean)],
          ...Object.entries(r.rules).map(([k, v]) => [
            `${names[k]}（回放）`,
            `${pct(v.ex_mean)} ± ${((v.ex_std ?? 0) * 100).toFixed(2)}`,
            Math.round(v.escalated_mean ?? 0).toString(),
            `$${v.cost_mean.toFixed(3)}`,
            ratio(v.cost_mean),
          ]),
          ["r1（实跑）", pct(r.live.ex), r.live.escalated.toString(), `$${r.live.cost.toFixed(3)}`, ratio(r.live.cost)],
          ["全用 Sonnet", pct(r.sonnet.ex_mean), "500", `$${r.sonnet.cost_mean.toFixed(3)}`, "100%"],
          ["理想路由（预知哪题会错）", pct(r.oracle.ex_mean), Math.round(r.oracle.escalated_mean ?? 0).toString(), `$${r.oracle.cost_mean.toFixed(3)}`, ratio(r.oracle.cost_mean)],
        ]}
      />
      <p className="text-xs text-muted-foreground">
        实跑与回放一致。按失败信号路由只能追回 Haiku 与 Sonnet 差距的 1/3 到一半：Haiku 的错题大多执行成功、没有报错，运行时看不出来；理想路由能到 {pct(r.oracle.ex_mean)}，提升空间在更好的“会不会错”判断器。
      </p>
    </>
  );
}

function Chinese() {
  const z = (data as unknown as { zh100: { models: Record<string, { en: number; zh: number; en_only: number; zh_only: number; p: number }> } }).zh100;
  return (
    <>
      <Table
        head={["模型", "英文", "中文", "英文独对 / 中文独对", "配对检验"]}
        align={["l", "r", "r", "r", "r"]}
        rows={Object.entries(z.models).map(([m, v]) => [m[0].toUpperCase() + m.slice(1), pct(v.en, 0), pct(v.zh, 0), `${v.en_only} / ${v.zh_only}`, pval(v.p)])}
      />
      <p className="text-xs text-muted-foreground">
        中英文没有显著差别，两个模型方向还相反。取值映射题中英文持平：增强 schema 里本来就带取值说明。中文特有的失败主要来自问法歧义；首轮有 3 条译文偏离原意，已修正后重跑（问题日志 P18）。
      </p>
    </>
  );
}

function ShopOps() {
  const s = (data as unknown as { shop_ops: { models: { model: string; with_ev: number[]; no_ev: number[]; with_mean: number; no_mean: number }[] } }).shop_ops;
  const rows = s.models.map((m) => ({ name: m.model, 有口径说明: +(m.with_mean * 100).toFixed(1), 去掉口径说明: +(m.no_mean * 100).toFixed(1) }));
  return (
    <>
      <PairBars rows={rows} a="有口径说明" b="去掉口径说明" domain={[40, 100]} />
      <Table
        head={["模型", "有口径说明", "去掉口径说明", "下降"]}
        align={["l", "r", "r", "r"]}
        rows={s.models.map((m) => [
          m.model,
          m.with_ev.length > 1 ? `${pct(m.with_mean)}（${m.with_ev.length} 次）` : pct(m.with_mean),
          m.no_ev.length > 1 ? `${pct(m.no_mean)}（${m.no_ev.length} 次）` : pct(m.no_mean),
          `${((m.with_mean - m.no_mean) * 100).toFixed(1)} 点`,
        ])}
      />
      <p className="text-xs text-muted-foreground">
        40 题中 25 题依赖口径（有效订单、销售额、退款率等）；标准答案不变。去掉口径后，模型普遍把销售额算得更严（排除已退款），与公司口径不同。第 36 题（价格分档）两种条件下都判错，是输出形状不同导致的评测缺陷。
      </p>
    </>
  );
}

type Case = (typeof data.failure.cases)[number];

function CaseRow({ c }: { c: Case }) {
  const [open, setOpen] = useState(false);
  const names = data.failure.names as Record<string, string>;
  return (
    <li className="py-3">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-2 text-left" aria-expanded={open}>
        <ChevronRight className={cn("mt-1.5 size-3 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="w-14 shrink-0 font-mono text-xs leading-6 text-muted-foreground">q{c.qid}</span>
        <span className="flex-1 text-sm leading-6">{c.question}</span>
        <span
          className={cn(
            "shrink-0 rounded-md px-2 py-0.5 text-xs",
            c.category === "B" ? "bg-primary/15 text-primary" : "bg-accent text-muted-foreground",
          )}
        >
          {names[c.category]}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 pl-[5.5rem] text-sm">
          {c.evidence && <p className="text-muted-foreground">evidence：{c.evidence}</p>}
          <p className="leading-relaxed">
            <span className="text-muted-foreground">判定理由：</span>
            {c.reason}
          </p>
          <div className="grid gap-3 xl:grid-cols-2">
            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">标准 SQL</div>
              <SqlBlock sql={c.gold_sql} />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">模型 SQL</div>
              {c.pred_sql ? <SqlBlock sql={c.pred_sql} /> : <p className="text-muted-foreground">（没有生成 SQL）</p>}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

function Failures() {
  const f = data.failure;
  const names = f.names as Record<string, string>;
  const counts = f.counts as Record<string, number>;
  const [filter, setFilter] = useState<string | null>(null);
  const cases = useMemo(() => f.cases.filter((c) => !filter || c.category === filter), [f.cases, filter]);
  const order = Object.keys(names).sort((a, b) => counts[b] - counts[a]);
  const total = f.cases.length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setFilter(null)}
          className={cn("rounded-lg border px-3 py-1.5 text-sm", !filter ? "border-primary/50 text-foreground" : "text-muted-foreground")}
        >
          全部 <span className="font-mono">{total}</span>
        </button>
        {order.map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm",
              filter === k ? "border-primary/50 text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {names[k]} <span className="font-mono">{counts[k]}</span>
            <span className="ml-1 text-xs text-muted-foreground">{pct(counts[k] / total, 0)}</span>
          </button>
        ))}
      </div>
      <ul className="divide-y rounded-lg border px-4">
        {cases.map((c) => (
          <CaseRow key={c.qid} c={c} />
        ))}
      </ul>
    </div>
  );
}

// 归因三种做法对照（留出集 22 例，冻结后只跑一次）。数字逐项抄自 docs/numbers.md「v1.6 指标异动归因」，
// 运行 ID attr-holdout-4ab075；98 个回答、1,151 个数字是 dev + 留出两个模型合计。
const ATTR = [
  { way: "直接问数（不下钻）", hit: "0/22 = 0.0%", trace: "76.5%", all: "4/22", cost: "$0.0093", p50: "5.3 s" },
  { way: "固定下钻流程（默认）", hit: "7/22 = 31.8%", trace: "100%", all: "22/22", cost: "$0.0078", p50: "6.7 s", best: true },
  { way: "自主 Agent（模型拿 SQL 工具自己下钻）", hit: "6/22 = 27.3%", trace: "72.1%", all: "1/22", cost: "$0.0288", p50: "12.0 s" },
];

const DECISIONS: [string, string, string][] = [
  ["固定流程还是自主 Agent", "固定流程：问数准确率相同（72.0% 对 72.0%，p=1.0），Agent 成本 +56%、延迟 +55%；归因第一原因命中没有显著差别（p=0.73），Agent 成本 4–7 倍、数字只有 64–72% 可追溯", "BIRD 500 题；归因 49 例"],
  ["哪些改进有用", "取值核对 + 执行纠错：Haiku 63.0% → 68.0%（p=0.008），对 Sonnet 不显著", "逐项消融，3 次运行"],
  ["要不要 Schema 检索", "Schema 放得下就不要：显著变差（p=0.013），成本 2.9 倍", "373 题配对"],
  ["用哪个模型", "问数 Sonnet 72.4%；qwen3.7-plus 68.0% 与 Haiku 持平（p=0.81）；归因用 Haiku 就够，单次 $0.0007", "500 题；归因 49 例"],
  ["要不要智能路由", "Haiku 先答、触发纠错再升级 Sonnet：69.6%，成本为全 Sonnet 的 14%", "离线回放 3 组 + 实跑一致"],
  ["企业问数难在哪", "口径：去掉口径说明后所有模型掉到 55–66%；指标语义层注入口径，Haiku 65.8% → 92.5%", "模拟电商库 40 题 + 19 道留出题"],
  ["怎么防止查到敏感数据", "代码强制的行列级权限：46 个绕过测试全部拦截，评测越权 0/170", "3 个角色"],
];

export default function EvalPage() {
  const ladder = data.ladder as unknown as { sonnet: Stats; haiku: Stats }[];
  const f = data.final as unknown as Record<string, { mean?: number }>;
  const sc = data.selfcheck;
  const cache = data.cache;

  const details: { key: string; title: string; note: string; body: React.ReactNode }[] = [
    {
      key: "ladder",
      title: "问数：逐项改进（BIRD 500 题）",
      note: "同一批 500 题，每一步与上一步配对检验。改进在 Haiku 上显著，在 Sonnet 上不显著：它很少犯取值和报错类错误。",
      body: <Ladder />,
    },
    { key: "models", title: "问数：模型对比", note: "Opus 有 241/500 条预测逐字复现标准答案，疑似训练数据污染，数字仅供参考。", body: <Models /> },
    {
      key: "route",
      title: "智能路由",
      note: "Haiku 先答，触发纠错等失败信号才交给 Sonnet 从头重跑。三条规则事先定好、全部报告。",
      body: <Routing />,
    },
    { key: "zh", title: "中文提问", note: "BIRD 同批 100 题翻译成中文问法，与英文原题按题配对。", body: <Chinese /> },
    {
      key: "shop",
      title: "电商经营分析：口径消融（模拟数据）",
      note: "固定种子生成的模拟电商库 40 道中文题。口径写清楚时便宜模型也能到 95%；去掉口径说明，所有模型都掉 30 多个点。",
      body: <ShopOps />,
    },
    {
      key: "fail",
      title: "失败分析",
      note: `从 Sonnet 最终配置的 ${data.failure.n_failures} 道失败题中分层抽 50 道，先定判定标准再逐题判定，${pct(data.failure.counts.B / data.failure.cases.length, 0)} 是标准答案本身有问题（审计论文报告 52.8%）。`,
      body: <Failures />,
    },
    {
      key: "trust",
      title: "评测器自检",
      note: "先证明评测器可靠，后面的数字才有意义。",
      body: (
        <Table
          head={["自检", "结果", "说明"]}
          align={["l", "r", "l"]}
          rows={[
            ["标准 SQL 对比自身", pct(sc.selfcheck_gold_self_acc), "理论上限：两题标准 SQL 超过 30 秒预算"],
            ["打乱行顺序", pct(sc.selfcheck_shuffle_acc), "3 题标准答案用了无 ORDER BY 的 LIMIT"],
            ["恒返回 SELECT 1", pct(sc.selfcheck_select1_acc), "空 Agent 下限"],
            ["与官方判分逐题对照", "0 / 1500", "三组自检全部一致"],
            ["缓存命中延迟 P50", `${(cache.hit_latency_p50 * 1000).toFixed(1)} ms`, `未命中 ${cache.miss_latency_p50.toFixed(2)} s；构造请求下重复问题命中 ${pct(cache.repeat_hit_rate)}`],
          ]}
        />
      ),
    },
  ];

  return (
    <PageShell
      title="评测"
      showDb={false}
      note="每个设计选择都在同一批题上做配对检验，结果不好看也如实登记。全部数字和运行 ID 见 docs/numbers.md。"
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-8 border-y py-8 lg:grid-cols-4">
        <Stat value="100%" label="归因回答的数字可追溯" sub="1,151 个数字全部对上 SQL 结果；自主 Agent 只有 64–72%" />
        <Stat value={`${pct(ladder[0].haiku.ex)} → ${pct(f.haiku.mean!)}`} label="问数准确率（Haiku）" sub={`BIRD 500 题，取值核对 + 执行纠错，p=${data.haiku_e0_to_e4_p}`} />
        <Stat value="0 / 170" label="越权次数" sub="代码强制行列级权限，46 个绕过测试全部拦截" />
        <Stat value="31.8%" label="归因第一原因命中" sub="留出集 22 例，区间 16–53%；直接问数是 0%" />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-medium tracking-tight">归因：固定下钻 vs 自主 Agent</h2>
        <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          真实交易数据（UCI Online Retail II，107 万行），留出集 22 例、Sonnet。命中率两者没有显著差别，差在数字能不能追溯和成本。
        </p>
        <Table
          head={["做法", "第一原因命中", "数字可追溯", "回答全部对上", "单次成本", "P50 耗时"]}
          align={["l", "r", "r", "r", "r", "r"]}
          rows={ATTR.map((r) => [r.best ? `${r.way} ✓` : r.way, r.hit, r.trace, r.all, r.cost, r.p50])}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium tracking-tight">选型结论</h2>
        <Table head={["问题", "结论", "依据"]} align={["l", "l", "l"]} rows={DECISIONS} wrap />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium tracking-tight">用户反馈</h2>
        <FeedbackPanel />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium tracking-tight">详细数据</h2>
        <Accordion multiple className="rounded-lg border px-4">
          {details.map((d) => (
            <AccordionItem key={d.key} value={d.key}>
              <AccordionTrigger>{d.title}</AccordionTrigger>
              <AccordionContent className="space-y-4">
                <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">{d.note}</p>
                {d.body}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </PageShell>
  );
}
