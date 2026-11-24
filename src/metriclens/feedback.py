"""用户反馈：回答下面的 👍 / 👎 和一句原因，追加写进 JSONL（默认 data/feedback.jsonl，不进仓库）。

👎 的记录就是 bad case 的来源：评测页列出最近的反馈；scripts/feedback_cases.py 把它们整理成
待审的评测用例（to_cases），人工写好标准答案后用 check_case 执行核对，确认后再手工并入评测集。
只存问题、SQL、回答和原因，不存结果表里的数据行。
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from metriclens import config

_LOCK = threading.Lock()


class Feedback(BaseModel):
    db_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=1000)
    rating: Literal["up", "down"]
    reason: str = Field("", max_length=500)
    sql: str = Field("", max_length=20_000)
    answer: str = Field("", max_length=5_000)
    model: str = Field("", max_length=64)
    replay: bool = False


def path() -> Path:
    return Path(os.environ.get("METRICLENS_FEEDBACK_PATH", config.ROOT / "data" / "feedback.jsonl"))


def add(fb: Feedback, user_id: str, role: str | None) -> dict:
    rec = {
        "ts": time.strftime("%Y-%m-%d %H:%M:%S"),
        "user": user_id,
        "role": role,
    } | fb.model_dump()
    p = path()
    p.parent.mkdir(parents=True, exist_ok=True)
    with _LOCK, p.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def recent(limit: int = 50, rating: str | None = None) -> dict:
    """最近的反馈（新的在前）和计数。"""
    p = path()
    rows = []
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    counts = {
        "up": sum(r["rating"] == "up" for r in rows),
        "down": sum(r["rating"] == "down" for r in rows),
    }
    if rating:
        rows = [r for r in rows if r["rating"] == rating]
    items = [{k: v for k, v in r.items() if k != "user"} for r in reversed(rows)][:limit]
    return {"counts": counts, "items": items}


# ---------------- 👎 反馈 → 待审评测用例 ----------------

PENDING = "待审"  # 还没写标准答案
FILLED = "已写答案"  # 写了标准答案，check 后得出 verdict


def read_all() -> list[dict]:
    p = path()
    if not p.exists():
        return []
    rows = []
    for line in p.read_text(encoding="utf-8").splitlines():
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return rows


def case_id(db_id: str, question: str, role: str | None) -> str:
    """同一个库、同一角色下问法相同（按缓存的规范化口径）的反馈并成一个用例。"""
    from metriclens.service import normalize_question

    key = f"{db_id}\n{role or ''}\n{normalize_question(question)}"
    return "fb-" + hashlib.sha1(key.encode()).hexdigest()[:8]


def to_cases(
    rows: list[dict], existing: list[dict] | None = None, include_replay: bool = False
) -> list[dict]:
    """把 👎 反馈整理成评测用例（字段和评测集一致：db_id / question / evidence / SQL）。

    - 回放模式下的反馈默认跳过：那是对录制结果的评价，不代表当前模型
    - 已有用例（人工写过的 evidence、SQL、备注）原样保留，只更新反馈次数和原因
    - SQL 留空待人工写标准答案；模型当时的 SQL 放在 feedback.model_sql 里，只作参考
    """
    cases = {c["id"]: c for c in existing or []}
    for r in rows:
        if r.get("rating") != "down" or (r.get("replay") and not include_replay):
            continue
        cid = case_id(r["db_id"], r["question"], r.get("role"))
        c = cases.setdefault(
            cid,
            {
                "id": cid,
                "db_id": r["db_id"],
                "role": r.get("role"),
                "question": r["question"],
                "evidence": "",
                "SQL": "",
                "status": PENDING,
                "note": "",
                "feedback": {"count": 0, "reasons": [], "first_ts": r.get("ts", "")},
            },
        )
        fb = c["feedback"]
        if r.get("ts", "") <= fb.get("last_ts", ""):
            continue  # 已经并进来过（重复运行导出）
        fb["count"] += 1
        if r.get("reason") and r["reason"] not in fb["reasons"]:
            fb["reasons"].append(r["reason"])
        fb |= {
            "last_ts": r.get("ts", ""),
            "model": r.get("model", ""),
            "model_sql": r.get("sql", ""),
            "answer": r.get("answer", ""),
        }
    return sorted(cases.values(), key=lambda c: (-c["feedback"]["count"], c["id"]))


def check_case(case: dict, db_path: Path) -> dict:
    """执行人工写的标准答案，再拿模型当时的 SQL 按 EX 口径比对，给出分诊结论：

    - gold_error：标准答案执行出错，先改答案
    - model_wrong：模型确实答错 → 并入评测集，作为回归用例
    - model_right：模型结果和标准答案一致 → 多半是口径或表述问题，改回答文案或指标定义，
      不一定要进评测集（docs/badcases.md 的 q115 就是这种：判错不等于模型错）
    - no_model_sql：反馈时没有 SQL（比如报错或拒答），只核对标准答案能跑
    """
    from metriclens import rls
    from metriclens.ex import evaluate_one

    gold = case.get("SQL", "").strip()
    if not gold:
        return {"verdict": PENDING}
    policy = rls.policy_for(case["db_id"], case.get("role"))
    model_sql = case.get("feedback", {}).get("model_sql", "").strip()
    out = evaluate_one(db_path, model_sql or gold, gold, policy=policy)
    # 没有模型 SQL 时拿标准答案自比：判错只可能是标准答案本身跑不通
    if out.status == "gold_error" or (not model_sql and not out.correct):
        return {"verdict": "gold_error", "detail": out.detail}
    if not model_sql:
        return {"verdict": "no_model_sql"}
    return {"verdict": "model_right" if out.correct else "model_wrong", "detail": out.detail}
