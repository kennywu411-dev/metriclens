// 后端接口与 SSE 流式客户端。
// EventSource 只支持 GET，这里用 fetch + ReadableStream 自己解析 SSE，便于 POST 问题。

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";
// 静态站点模式（GitHub Pages 在线演示）：没有后端，GET 读 scripts/export_static_api.py 导出的 JSON，
// 问数在浏览器里重放 demo/replays.json。和本地回放模式是同一份录制、同一套界面。
export const STATIC = process.env.NEXT_PUBLIC_STATIC === "1";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const IDLE_TIMEOUT_MS = 60_000; // 后端每 15 秒发心跳，60 秒没任何数据视为断线

export type Column = {
  name: string;
  type: string;
  primary_key: boolean;
  description: string;
  value_description: string;
  restricted?: boolean; // 当前角色无权访问（行列级权限）
};
export type TableInfo = {
  table: string;
  columns: Column[];
  foreign_keys: { column: string; ref_table: string; ref_column: string }[];
  sample_rows: unknown[][];
};
export type ChartSpec = { type: "kpi" | "line" | "bar" | "pie" | "table"; x?: string; y?: string[] };
export type TableData = { columns: string[]; rows: unknown[][]; truncated: boolean; total_rows?: number };
export type Step = {
  name: string;
  label: string;
  sql?: string;
  issues?: string[];
  matched?: string[];
  // 归因流程的步骤详情
  metric?: string;
  base?: string[];
  current?: string[];
  dimensions?: string[];
  causes?: string[];
  queries?: number;
  stop_reason?: string;
  reason?: string;
  metric_id?: string;
  confirmed?: boolean; // 用户确认 / 修改过的计划
  filters?: { dimension: string; values: string[] }[];
};

/** 归因计划（日期都是闭区间 YYYY-MM-DD），和后端 AttributionPlan 一致。 */
export type AttributionPlan = {
  ok: true;
  metric: string;
  current_start: string;
  current_end: string;
  base_start: string;
  base_end: string;
  filters: { dimension: string; values: string[] }[];
};

// 指标异动归因（"为什么"类问题）
export type AttrCondition = { dimension: string; name: string; value: unknown; label: string };
export type AttrSegment = {
  value: unknown;
  label: string;
  base: number;
  current: number;
  change: number;
  contribution: number;
  expected: number;
  score: number;
  noise: number;
  evidence: string[];
  period: string;
};
export type AttrBreakdown = {
  dimension: string;
  name: string;
  kind: "dimension" | "entity" | "document";
  segments: AttrSegment[];
  evidence: string[];
  within: AttrCondition[];
  partial: boolean;
};
export type AttrCause = {
  conditions: AttrCondition[];
  label: string;
  kind: string;
  base: number;
  current: number;
  change: number;
  contribution: number;
  expected: number;
  score: number;
  noise: number;
  note: string;
  detail: Record<string, unknown>;
  evidence: string[];
};
export type AttrEvidence = { id: string; purpose: string; sql: string; columns: string[]; rows: unknown[][]; elapsed_s: number };
export type AttrFact = { label: string; value: number; display: string; formula: string; evidence: string[] };
export type Attribution = {
  scope: { metric: string; base: string[]; current: string[]; filters: { dimension: string; values: string[] }[] };
  metric: { id: string; name: string; unit: "money" | "count" | "percent"; description: string; currency: string; formula: { op: string; a: string; b: string } | null };
  total: { base: number; current: number; change: number; pct_change: number | null; evidence: string[] };
  breakdowns: AttrBreakdown[];
  drill: AttrBreakdown[];
  causes: AttrCause[];
  evidence: AttrEvidence[];
  facts: AttrFact[];
  rounds: { removed: string; base: number; current: number; change: number; evidence: string[] }[];
  stop_reason: string;
  skipped: string[];
  role_note: string;
};
export type NumberCheck = { total: number; matched: number; from_sql: number; derived: number; unmatched: string[] };
export type Done = {
  cached: boolean;
  latency_s: number;
  cost_usd: number;
  model: string;
  replay?: boolean; // 回放模式：重放录制的真实运行
  recorded_model?: string;
};
export type Health = {
  store: string;
  model: string;
  replay?: boolean;
  api_key?: boolean;
  rate_limit_per_min?: number;
  max_inflight?: number;
};

// 指标语义层（指标目录、问数回答里"用到的指标"）
export type MetricDef = {
  id: string;
  kind: "metric" | "term";
  type: "simple" | "derived" | "term";
  name: string;
  description: string;
  synonyms: string[];
  base?: string;
  expr?: string;
  sql?: string;
  filters?: { id: string; name: string; sql: string }[];
  reference_sql: string;
  example_sql?: string;
  time_column?: string;
  dimensions?: string[];
  dimension_names?: string[];
  lineage: string[];
  tables: string[];
  restricted: string[];
  matched_by?: "synonym" | "fuzzy";
  matched_text?: string;
};
export type Dimension = {
  id: string;
  name: string;
  expr: string;
  synonyms: string[];
  description: string;
  values: Record<string, string>;
};
export type Catalog = {
  db_id: string;
  conventions: string[];
  metrics: MetricDef[];
  terms: MetricDef[];
  dimensions: Dimension[];
  joins: { left: string; right: string; on: string }[];
};
export type QualityCheck = {
  id: string;
  category: string;
  table: string;
  description: string;
  severity: "fail" | "warn";
  status: "pass" | "warn" | "fail";
  failed: number;
  total: number;
  sample_keys: unknown[];
  detail: string;
};
export type QualityReport = {
  db_id: string;
  as_of: string;
  summary: { pass: number; warn: number; fail: number; total: number };
  checks: QualityCheck[];
};

export type AskEvent =
  | { event: "step"; data: Step }
  | { event: "metrics"; data: { items: MetricDef[] } }
  | { event: "sql"; data: { sql: string } }
  | { event: "table"; data: TableData }
  | { event: "chart"; data: ChartSpec }
  | { event: "attribution"; data: Attribution }
  | { event: "answer"; data: { text: string; number_check?: NumberCheck; source?: string } }
  | { event: "suggestions"; data: { questions: string[] } }
  | { event: "error"; data: { message: string; sql?: string } }
  | { event: "done"; data: Done };

export type FeedbackBody = {
  db_id: string;
  question: string;
  rating: "up" | "down";
  reason?: string;
  sql?: string;
  answer?: string;
  model?: string;
  replay?: boolean;
};

/** 和 scripts/export_static_api.py 的 key() 一致：/api/a/b + 角色 → a/b@role.json（忽略查询参数） */
const staticPath = (path: string, role?: string) =>
  `${BASE_PATH}/static-api/${path.split("?")[0].replace(/^\/api\//, "")}${role ? `@${role}` : ""}.json`;

async function getJSON<T>(path: string, role?: string): Promise<T> {
  if (STATIC) {
    if (path.startsWith("/api/feedback")) return staticFeedbackList() as T;
    const r = await fetch(staticPath(path, role));
    if (!r.ok) throw new Error(`${r.status} 在线演示没有这份数据`);
    return r.json();
  }
  const r = await fetch(`${API_BASE}${path}`, role ? { headers: { "x-role": role } } : undefined);
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
let fallbackUser = "";

/** 浏览器级匿名用户 id，后端按它限流和隔离会话。没有登录系统，只用于区分浏览器，不是身份认证。 */
function userId(): string {
  try {
    let id = localStorage.getItem("dp-user");
    if (!id) {
      id = newId();
      localStorage.setItem("dp-user", id);
    }
    return id;
  } catch {
    // 隐私模式等读不了 localStorage：本页内保持同一个 id
    fallbackUser ||= newId();
    return fallbackUser;
  }
}

export const api = {
  health: () => getJSON<Health>("/api/health"),
  databases: () => getJSON<{ db_id: string; tables: number }[]>("/api/databases"),
  schema: (db: string, role?: string) =>
    getJSON<{ db_id: string; tables: TableInfo[] }>(`/api/databases/${db}/schema`, role),
  roles: (db: string) => getJSON<{ role: string; label: string }[]>(`/api/databases/${db}/roles`),
  examples: (db: string, role?: string) => getJSON<string[]>(`/api/databases/${db}/examples`, role),
  attributionOptions: (db: string) =>
    getJSON<{ metrics: { id: string; name: string }[]; dimensions: { id: string; name: string }[] }>(
      `/api/databases/${db}/attribution_options`,
    ),
  feedback: (body: FeedbackBody, role?: string) =>
    STATIC
      ? Promise.resolve(staticFeedbackAdd(body))
      : fetch(`${API_BASE}/api/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-user-id": userId(), ...(role ? { "x-role": role } : {}) },
      body: JSON.stringify(body),
    }).then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
    }),
  feedbackList: (rating?: "up" | "down") =>
    getJSON<{ counts: { up: number; down: number }; items: (FeedbackBody & { ts: string; role: string | null })[] }>(
      `/api/feedback${rating ? `?rating=${rating}` : ""}`,
    ),
  exampleTags: (db: string, role?: string) => getJSON<Record<string, string>>(`/api/databases/${db}/example_tags`, role),
  metrics: (db: string, role?: string) => getJSON<Catalog>(`/api/databases/${db}/metrics`, role),
  quality: (db: string, asOf?: string) =>
    getJSON<QualityReport>(`/api/databases/${db}/quality${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ""}`),
};

// ---------- 静态站点：浏览器端回放 ----------

type ReplayTurn = { question: string; session: string; events: { t: number; event: string; data: unknown }[] };
type ReplayScenario = { id: string; model: string; db_id: string; role: string | null; turns: ReplayTurn[] };
let replays: Promise<ReplayScenario[]> | null = null;
const asked = new Set<string>();

/** 和后端 service.normalize_question 一致：全角转半角、引号外小写、去尾标点、合并空白。 */
function normalize(q: string): string {
  const parts = q.normalize("NFKC").trim().split(/('[^']*'|"[^"]*")/);
  const s = parts.map((p, i) => (i % 2 ? p : p.toLowerCase())).join("");
  return s.replace(/[\s?？。.!！,，;；:：]+$/, "").replace(/\s+/g, " ");
}

async function staticAsk(
  body: { db_id: string; question: string; role?: string; plan?: AttributionPlan },
  onEvent: (e: AskEvent) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  const fail = (message: string) => {
    onEvent({ event: "error", data: { message } });
    onEvent({ event: "done", data: { cached: false, latency_s: 0, cost_usd: 0, model: "replay" } });
    return true;
  };
  if (body.plan) return fail("在线演示不能修改归因计划：改过的计划没有录制记录。本地配置 API key 后可以改计划重新下钻。");
  replays ??= fetch(`${BASE_PATH}/static-api/replays.json`)
    .then((r) => r.json())
    .then((d: { scenarios: ReplayScenario[] }) => d.scenarios);
  const scenarios = await replays;
  const q = normalize(body.question);
  const want = body.role || "analyst";
  const hits = scenarios.flatMap((s, si) =>
    s.db_id === body.db_id && (s.role === null || s.role === want)
      ? s.turns.map((t, ti) => ({ s, si, t, ti })).filter((h) => normalize(h.t.question) === q)
      : [],
  );
  if (hits.length === 0) return fail("在线演示只能回答录制过的问题，请从示例里选一个；本地配置 API key 后可以自由提问。");
  const key = `${body.db_id}|${want}|${q}`;
  const isCached = (h: (typeof hits)[number]) => (h.t.events.at(-1)?.data as Done | undefined)?.cached === true;
  const pick = (asked.has(key) && hits.find(isCached)) || hits.find((h) => !isCached(h)) || hits[0];
  asked.add(key);
  let last = 0;
  for (const e of pick.t.events) {
    if (signal?.aborted) return false;
    const wait = e.t - last;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000));
    last = e.t;
    if (e.event === "done") {
      const next = pick.s.turns[pick.ti + 1];
      if (next && next.session === pick.t.session) onEvent({ event: "suggestions", data: { questions: [next.question] } });
      onEvent({ event: "done", data: { ...(e.data as Done), replay: true, recorded_model: pick.s.model } });
    } else {
      onEvent({ event: e.event, data: e.data } as AskEvent);
    }
  }
  return true;
}

const FB_KEY = "ml-feedback";
type StoredFeedback = FeedbackBody & { ts: string; role: string | null };
function readFeedback(): StoredFeedback[] {
  try {
    return JSON.parse(localStorage.getItem(FB_KEY) ?? "[]");
  } catch {
    return [];
  }
}
/** 在线演示没有后端：反馈只存在这个浏览器里。 */
function staticFeedbackAdd(body: FeedbackBody) {
  const rows = [...readFeedback(), { ...body, ts: new Date().toISOString().replace("T", " ").slice(0, 19), role: null }];
  try {
    localStorage.setItem(FB_KEY, JSON.stringify(rows.slice(-200)));
  } catch {}
}
function staticFeedbackList() {
  const rows = readFeedback();
  return {
    counts: { up: rows.filter((r) => r.rating === "up").length, down: rows.filter((r) => r.rating === "down").length },
    items: [...rows].reverse().slice(0, 50),
  };
}

/** 发起一次问数，逐个回调事件。返回 true 表示收到 done，false 表示中途断线。 */
export async function ask(
  body: { session_id: string; db_id: string; question: string; role?: string; plan?: AttributionPlan },
  onEvent: (e: AskEvent) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  if (STATIC) return staticAsk(body, onEvent, signal);
  const r = await fetch(`${API_BASE}/api/ask`, {
    method: "POST",
    // 角色是演示用的客户端自报：项目没有登录系统，生产环境必须由网关按登录身份填写
    headers: {
      "content-type": "application/json",
      "x-user-id": userId(),
      ...(body.role ? { "x-role": body.role } : {}),
    },
    body: JSON.stringify({ session_id: body.session_id, db_id: body.db_id, question: body.question, plan: body.plan }),
    signal,
  });
  if (!r.ok || !r.body) {
    // 429 限流、400 等带中文 detail，直接展示给用户
    const detail = await r
      .json()
      .then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""))
      .catch(() => "");
    if (detail) throw Object.assign(new Error(detail), { name: "HttpError" });
    throw new Error(`请求失败：${r.status}`);
  }

  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotDone = false;

  while (true) {
    // 每次读之前挂一个空闲计时器，读到数据就清掉；否则每个数据块都会留下一个 60 秒后
    // 无人处理的 reject（控制台 Uncaught in promise），计时器也会堆积
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"idle">((resolve) => {
      timer = setTimeout(() => resolve("idle"), IDLE_TIMEOUT_MS);
    });
    const chunk = await Promise.race([reader.read(), timeout]);
    clearTimeout(timer);
    if (chunk === "idle") {
      reader.cancel().catch(() => {});
      return false;
    }
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    // SSE 以空行分隔事件；sse-starlette 用 \r\n
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      let event = "";
      const data: string[] = [];
      for (const line of part.split(/\r?\n/)) {
        if (line.startsWith(":")) continue; // 心跳注释行
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (!event) continue;
      let payload: unknown;
      try {
        payload = JSON.parse(data.join("\n"));
      } catch {
        // 单条事件格式异常时如实报告，而不是让整个请求被当成"无法连接后端"
        onEvent({ event: "error", data: { message: `收到无法解析的 ${event} 事件` } });
        continue;
      }
      const parsed = { event, data: payload } as AskEvent;
      if (parsed.event === "done") gotDone = true;
      onEvent(parsed);
    }
  }
  return gotDone;
}
