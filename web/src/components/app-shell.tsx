"use client";

import { BookOpen, ChartColumn, ChevronRight, MessageSquareText, Moon, ShieldCheck, Sun, Table2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SchemaTree } from "@/components/schema-tree";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { toggleTheme, useIsDark } from "@/lib/theme";
import { useWorkspace } from "@/lib/workspace";

const NAV = [
  { href: "/", label: "问数", icon: MessageSquareText },
  { href: "/metrics", label: "指标目录", icon: BookOpen },
  { href: "/quality", label: "数据质量", icon: ShieldCheck },
  { href: "/eval", label: "评测", icon: ChartColumn },
];

/** 模式徽标：回放 / 实时（带模型名）/ 后端未连接。演示时一眼看出现在是不是在调模型。 */
export function ModeBadge() {
  const { health, backendDown } = useWorkspace();
  if (backendDown) return <Badge variant="destructive">后端未连接</Badge>;
  if (!health) return null;
  if (health.replay)
    return (
      <Badge variant="outline" className="border-primary/40 text-primary">
        回放
      </Badge>
    );
  return (
    <Badge variant="outline" className="font-mono">
      {health.model}
    </Badge>
  );
}

function Picker({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
}) {
  return (
    <label className="block space-y-1.5 px-2">
      <span className="text-xs text-sidebar-foreground/70">{label}</span>
      <Select items={items} value={value} onValueChange={(v) => v && onChange(String(v))}>
        <SelectTrigger size="sm" className="w-full bg-background" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function AppSidebar() {
  const path = usePathname();
  const dark = useIsDark();
  const { dbs, db, setDb, roles, role, setRole } = useWorkspace();
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="h-14 flex-row items-center gap-2 px-4">
        <span className="font-medium tracking-tight">MetricLens</span>
        <ModeBadge />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((n) => (
                <SidebarMenuItem key={n.href}>
                  <SidebarMenuButton isActive={path === n.href} render={<Link href={n.href} onClick={() => setOpenMobile(false)} />}>
                    <n.icon />
                    <span>{n.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="space-y-3">
          <SidebarGroupLabel>数据范围</SidebarGroupLabel>
          <Picker label="数据库" value={db} onChange={setDb} items={dbs.map((d) => ({ value: d.db_id, label: d.db_id }))} />
          {roles.length > 0 && (
            <Picker label="以谁的身份查" value={role} onChange={setRole} items={roles.map((r) => ({ value: r.role, label: r.label }))} />
          )}
        </SidebarGroup>

        <Collapsible className="group/schema">
          <SidebarGroup>
            <SidebarGroupLabel render={<CollapsibleTrigger />} className="cursor-pointer gap-1.5 hover:text-sidebar-foreground">
              <Table2 />
              表结构
              <ChevronRight className="ml-auto transition-transform group-data-[open]/schema:rotate-90" />
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent>{db && <SchemaTree db={db} role={role} />}</SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>
      </SidebarContent>
      <SidebarFooter className="flex-row items-center justify-end px-3">
        <button
          onClick={toggleTheme}
          aria-label="切换深浅色"
          className="rounded-md p-2 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** 全站外壳：左侧导航 + 数据范围（手机上自动收成抽屉），右侧是页面内容。 */
export function AppShell({
  title,
  actions,
  children,
  scroll = true,
}: {
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** false：页面自己管理滚动（问数页的对话区） */
  scroll?: boolean;
}) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className={scroll ? "" : "h-[100dvh] overflow-hidden"}>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur md:px-6">
          <SidebarTrigger aria-label="展开或收起侧栏" />
          <Separator orientation="vertical" className="mx-1 h-4" />
          <div className="min-w-0 flex-1 truncate text-sm">{title}</div>
          {actions}
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
