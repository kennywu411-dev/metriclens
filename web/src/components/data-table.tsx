"use client";

import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TableData } from "@/lib/api";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
type Row = unknown[];

function fmt(v: unknown) {
  if (v === null || v === undefined) return <span className="text-muted-foreground/60">NULL</span>;
  if (v === "") return <span className="text-muted-foreground/60">(空)</span>;
  if (typeof v === "number" && !Number.isInteger(v)) return v.toLocaleString("zh-CN", { maximumFractionDigits: 4 });
  return String(v);
}

/** 结果导出成 CSV（带 BOM，Excel 直接打开不乱码）。 */
export function downloadCsv(data: TableData, name = "metriclens-result") {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [data.columns, ...data.rows].map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` });
  a.click();
  URL.revokeObjectURL(url);
}

/** 查询结果表：TanStack Table 负责排序和分页，shadcn Table 负责样式。 */
export function DataTable({ data }: { data: TableData }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const numeric = useMemo(
    () => data.columns.map((_, i) => data.rows.length > 0 && data.rows.every((r) => r[i] === null || typeof r[i] === "number")),
    [data],
  );
  const columns = useMemo<ColumnDef<Row>[]>(
    () =>
      data.columns.map((name, i) => ({
        id: `${i}`,
        header: name,
        accessorFn: (r) => r[i],
        sortUndefined: "last",
        sortingFn: numeric[i] ? "basic" : "text",
        cell: (c) => fmt(c.getValue()),
      })),
    [data.columns, numeric],
  );
  const table = useReactTable({
    data: data.rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: PAGE_SIZE } },
  });

  if (data.rows.length === 0) {
    return <p className="px-1 py-6 text-sm text-muted-foreground">查询成功，但没有返回任何行。</p>;
  }
  const total = data.total_rows ?? data.rows.length;
  const pages = table.getPageCount();

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-surface">
            {table.getHeaderGroups().map((g) => (
              <TableRow key={g.id} className="hover:bg-transparent">
                {g.headers.map((h, i) => {
                  const dir = h.column.getIsSorted();
                  return (
                    <TableHead key={h.id} className={cn(numeric[i] && "text-right")}>
                      <button
                        onClick={h.column.getToggleSortingHandler()}
                        className={cn("inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground", numeric[i] && "flex-row-reverse")}
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {dir === "asc" && <ArrowUp className="size-3" />}
                        {dir === "desc" && <ArrowDown className="size-3" />}
                      </button>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((r) => (
              <TableRow key={r.id}>
                {r.getVisibleCells().map((c, i) => (
                  <TableCell key={c.id} className={cn("max-w-[28rem] truncate", numeric[i] && "text-right font-mono tabular-nums")}>
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          共 {total} 行
          {data.truncated && "（结果较多，只显示前 500 行）"}
          {data.total_rows && data.total_rows > data.rows.length && `（回放只保留前 ${data.rows.length} 行）`}
        </span>
        <div className="flex items-center gap-1">
          {pages > 1 && (
            <>
              <Button variant="ghost" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
                上一页
              </Button>
              <span className="font-mono tabular-nums">
                {table.getState().pagination.pageIndex + 1} / {pages}
              </span>
              <Button variant="ghost" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
                下一页
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => downloadCsv(data)}>
            <Download />
            导出 CSV
          </Button>
        </div>
      </div>
    </div>
  );
}
