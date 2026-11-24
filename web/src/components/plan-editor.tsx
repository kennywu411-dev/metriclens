"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type AttributionPlan, type Step } from "@/lib/api";

const dayBefore = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="block h-8 w-full rounded-md border bg-background px-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
      />
    </label>
  );
}

/**
 * 人在回路：模型把问题映射成"指标 + 本期 + 基期"之后，用户可以改了再算。
 * 改过的计划交给后端时跳过模型映射，分解、排序、下钻和数字核对照常由代码完成。
 */
export function PlanEditor({ db, step, onSubmit, onCancel }: { db: string; step: Step; onSubmit: (p: AttributionPlan) => void; onCancel: () => void }) {
  const [metrics, setMetrics] = useState<{ id: string; name: string }[]>([]);
  const [metric, setMetric] = useState(step.metric_id ?? "");
  const [cur, setCur] = useState<[string, string]>([step.current?.[0] ?? "", step.current ? dayBefore(step.current[1]) : ""]);
  const [base, setBase] = useState<[string, string]>([step.base?.[0] ?? "", step.base ? dayBefore(step.base[1]) : ""]);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .attributionOptions(db)
      .then((o) => {
        setMetrics(o.metrics);
        // 回放记录里只有指标名：按名字找回 id
        setMetric((m) => m || o.metrics.find((x) => x.name === step.metric)?.id || "");
      })
      .catch(() => setError("读取可选指标失败"));
  }, [db, step.metric]);

  const valid = metric && cur[0] && cur[1] && base[0] && base[1] && cur[0] <= cur[1] && base[0] <= base[1];
  const overlap = valid && !(base[1] < cur[0] || cur[1] < base[0]);

  return (
    <form
      className="space-y-3 rounded-lg border bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || overlap) return;
        onSubmit({
          ok: true,
          metric,
          current_start: cur[0],
          current_end: cur[1],
          base_start: base[0],
          base_end: base[1],
          filters: step.filters ?? [],
        });
      }}
    >
      <label className="block space-y-1">
        <span className="text-xs text-muted-foreground">指标</span>
        <Select items={metrics.map((m) => ({ value: m.id, label: m.name }))} value={metric} onValueChange={(v) => v && setMetric(String(v))}>
          <SelectTrigger size="sm" className="w-full bg-background" aria-label="指标">
            <SelectValue placeholder="选择指标" />
          </SelectTrigger>
          <SelectContent>
            {metrics.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <DateField label="本期开始" value={cur[0]} onChange={(v) => setCur([v, cur[1]])} />
        <DateField label="本期结束（含）" value={cur[1]} onChange={(v) => setCur([cur[0], v])} />
        <DateField label="基期开始" value={base[0]} onChange={(v) => setBase([v, base[1]])} />
        <DateField label="基期结束（含）" value={base[1]} onChange={(v) => setBase([base[0], v])} />
      </div>
      {(error || overlap) && <p className="text-xs text-destructive">{error || "本期和基期不能重叠"}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
        <Button type="submit" size="sm" disabled={!valid || !!overlap}>
          按这个计划重新下钻
        </Button>
      </div>
    </form>
  );
}
