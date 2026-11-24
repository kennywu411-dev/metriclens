"use client";

import { CodeBlock, CodeBlockActions, CodeBlockCopyButton, CodeBlockHeader, CodeBlockTitle } from "@/components/ai-elements/code-block";

/** 把一行 SQL 在主要子句前断行，便于阅读 */
function pretty(sql: string) {
  return sql
    .replace(/\s+/g, " ")
    .replace(/\s+(FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|UNION|(?:LEFT |INNER |RIGHT )?JOIN)\s+/gi, "\n$1 ")
    .trim();
}

/** 只读 SQL 展示：语法高亮（Shiki）+ 复制。title 用来标注这条 SQL 的用途。 */
export function SqlBlock({ sql, title }: { sql: string; title?: string }) {
  return (
    <CodeBlock code={pretty(sql)} language="sql" className="bg-code text-[13px]">
      <CodeBlockHeader className="bg-transparent py-1.5">
        <CodeBlockTitle className="min-w-0 truncate">{title ?? "SQL"}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton aria-label="复制 SQL" className="size-7" />
        </CodeBlockActions>
      </CodeBlockHeader>
    </CodeBlock>
  );
}
