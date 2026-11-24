"use client";

// 全站共享的"当前库 + 当前角色 + 后端状态"。问数、指标目录、数据质量三页看的是同一个库，
// 切页不跳上下文；选择记在 localStorage，刷新后保留。

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, type Health } from "@/lib/api";

type Workspace = {
  dbs: { db_id: string; tables: number }[];
  db: string;
  setDb: (db: string) => void;
  roles: { role: string; label: string }[];
  role: string;
  setRole: (role: string) => void;
  health: Health | null;
  backendDown: boolean;
  /** 换库或换角色时递增，问数页据此开新会话 */
  epoch: number;
};

const Ctx = createContext<Workspace | null>(null);
const KEY = "ml-workspace";
const PREFERRED = ["retail_ops", "shop_ops", "superhero"];

function read(): { db?: string; role?: string } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}
function write(v: { db: string; role: string }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {}
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [dbs, setDbs] = useState<Workspace["dbs"]>([]);
  const [db, setDbState] = useState("");
  const [roles, setRoles] = useState<Workspace["roles"]>([]);
  const [role, setRoleState] = useState("");
  const [health, setHealth] = useState<Health | null>(null);
  const [backendDown, setBackendDown] = useState(false);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    Promise.all([api.databases(), api.health()])
      .then(([d, h]) => {
        setDbs(d);
        setHealth(h);
        const saved = read().db;
        const ids = d.map((x) => x.db_id);
        const pick = (saved && ids.includes(saved) ? saved : PREFERRED.find((p) => ids.includes(p))) ?? ids[0] ?? "";
        setDbState((cur) => cur || pick);
      })
      .catch(() => setBackendDown(true));
  }, []);

  useEffect(() => {
    if (!db) return;
    let stale = false;
    api
      .roles(db)
      .then((r) => {
        if (stale) return;
        setRoles(r);
        const saved = read().role;
        setRoleState(r.some((x) => x.role === saved) ? (saved as string) : (r[0]?.role ?? ""));
      })
      .catch(() => {
        if (stale) return;
        setRoles([]);
        setRoleState("");
      });
    return () => {
      stale = true;
    };
  }, [db]);

  useEffect(() => {
    if (db) write({ db, role });
  }, [db, role]);

  const setDb = useCallback((d: string) => {
    setDbState(d);
    setEpoch((e) => e + 1);
  }, []);
  const setRole = useCallback((r: string) => {
    setRoleState(r);
    setEpoch((e) => e + 1);
  }, []);

  const value = useMemo(
    () => ({ dbs, db, setDb, roles, role, setRole, health, backendDown, epoch }),
    [dbs, db, setDb, roles, role, setRole, health, backendDown, epoch],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace 必须在 WorkspaceProvider 里使用");
  return v;
}
