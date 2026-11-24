"use client";

import { ChevronRight as CaretRight, Key, Link2 as LinkSimple, Lock } from "lucide-react";
import { useEffect, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, type TableInfo } from "@/lib/api";
import { cn } from "@/lib/utils";

function TableItem({ t }: { t: TableInfo }) {
  const [open, setOpen] = useState(false);
  const fks = new Map(t.foreign_keys.map((f) => [f.column, `${f.ref_table}.${f.ref_column}`]));
  return (
    <li>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm hover:bg-sidebar-accent"
        aria-expanded={open}
      >
        <CaretRight size={11} className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="truncate">{t.table}</span>
        <span className="ml-auto font-mono text-xs text-muted-foreground">{t.columns.length}</span>
      </button>
      {open && (
        <ul className="mb-1 ml-5 border-l pl-2">
          {t.columns.map((c) => {
            if (c.restricted)
              return (
                <li key={c.name} className="flex items-center gap-1.5 py-0.5 text-xs text-muted-foreground/60">
                  <span className="truncate line-through">{c.name}</span>
                  <Lock size={11} className="shrink-0" />
                  <span className="ml-auto shrink-0 text-[11px]">无权限</span>
                </li>
              );
            const desc = [c.description, c.value_description].filter(Boolean).join("\n");
            const row = (
              <li className="flex items-center gap-1.5 py-0.5 text-xs">
                <span className="truncate text-foreground/85">{c.name}</span>
                {c.primary_key && <Key size={11} className="shrink-0 text-primary" />}
                {fks.has(c.name) && <LinkSimple size={11} className="shrink-0 text-muted-foreground" />}
                <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">{(c.type || "").toLowerCase()}</span>
              </li>
            );
            return desc || fks.has(c.name) ? (
              <Tooltip key={c.name}>
                <TooltipTrigger render={row} />
                <TooltipContent side="right" className="max-w-xs whitespace-pre-line">
                  {fks.has(c.name) ? `外键 → ${fks.get(c.name)}\n` : ""}
                  {desc}
                </TooltipContent>
              </Tooltip>
            ) : (
              <li key={c.name} className="flex items-center gap-1.5 py-0.5 text-xs">
                {row.props.children}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** 当前库的表结构（按角色裁剪，受限列标"无权限"）。 */
export function SchemaTree({ db, role }: { db: string; role: string }) {
  const [tables, setTables] = useState<TableInfo[] | null>(null);
  useEffect(() => {
    if (!db) return;
    let stale = false;
    setTables(null);
    api
      .schema(db, role || undefined)
      .then((s) => !stale && setTables(s.tables))
      .catch(() => !stale && setTables([]));
    return () => {
      stale = true;
    };
  }, [db, role]);
  if (tables === null)
    return (
      <div className="space-y-2 px-2 py-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-5 w-full" />
        ))}
      </div>
    );
  return (
    <ul>
      {tables.map((t) => (
        <TableItem key={t.table} t={t} />
      ))}
    </ul>
  );
}
