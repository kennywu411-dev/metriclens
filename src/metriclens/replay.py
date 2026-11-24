"""回放模式：不调模型，按录制时的节奏重放真实运行记录（demo/replays.json）。

没有 API key 也能完整演示：事件、SQL、结果、归因分解、数字核对、耗时和花费都是录制时问数服务的
原始输出（录制脚本 scripts/record_replays.py 直接调用 ChatService.ask），这里只负责按时间重放。
只能回答录制过的问题；别的问题返回提示，不会编造结果。

启动：METRICLENS_MODEL=replay uv run uvicorn metriclens.api:app --port 8000
      METRICLENS_REPLAY_SPEED（播放倍速，默认 1；测试里设大一点）
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from metriclens import config
from metriclens.service import MAX_INFLIGHT, normalize_question
from metriclens.store import Store

REPLAY_PATH = config.ROOT / "demo" / "replays.json"
UNKNOWN_MESSAGE = (
    "回放模式只能回答录制过的问题，请从下方示例里选一个；在 .env 里配置 API key 后可以自由提问。"
)


# 每个录制场景演示的能力，示例问题旁边显示（前端据此告诉看的人"这题看什么"）
TAGS = {
    "attr-real": "真实案例",
    "attr-inject": "注入已知原因",
    "attr-none": "没有突出原因时如实说",
    "ok": "问两次：第二次命中缓存",
    "metric": "按指标口径计算",
    "followup": "多轮追问",
    "fix-error": "SQL 报错后自动纠错",
    "fix-value": "取值不存在，核对后纠错",
    "rate": "比率口径",
    "rls-col": "列权限：毛利依赖成本价",
    "rls-row": "行权限：区域经理只看上海",
}


def tag_of(scenario: str) -> str:
    return TAGS.get(scenario) or TAGS.get(scenario.rsplit("-", 1)[0], "")


PLAN_MESSAGE = (
    "回放模式不能修改归因计划：改过的计划没有录制记录。配置 API key 后可以改计划重新下钻。"
)


@dataclass(frozen=True)
class Turn:
    scenario: str
    db_id: str
    role: str | None
    role_label: str | None
    question: str
    model: str
    index: int  # 在场景里的第几轮，追问用
    events: tuple[dict, ...]
    cached: bool  # 录制时是否命中缓存（同一问题换会话再问）


@cache
def load(path: Path = REPLAY_PATH) -> tuple[Turn, ...]:
    if not path.exists():
        return ()
    data = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for s in data["scenarios"]:
        for i, t in enumerate(s["turns"]):
            done = next((e for e in t["events"] if e["event"] == "done"), None)
            out.append(
                Turn(
                    scenario=s["id"],
                    db_id=s["db_id"],
                    role=s.get("role"),
                    role_label=s.get("role_label"),
                    question=t["question"],
                    model=s["model"],
                    index=i,
                    events=tuple(t["events"]),
                    cached=bool(done and done["data"].get("cached")),
                )
            )
    return tuple(out)


def examples(db_id: str, role: str | None, turns: tuple[Turn, ...] | None = None) -> list[str]:
    """示例问题：每个场景的第一轮（追问不单独列），按当前角色过滤，去掉重复的问题。"""
    turns = load() if turns is None else turns
    out: list[str] = []
    for t in turns:
        if t.db_id != db_id or t.index != 0 or t.cached:
            continue
        if t.role is not None and t.role != (role or "analyst"):
            continue
        if t.question not in out:
            out.append(t.question)
    return out


def tagged_examples(
    db_id: str, role: str | None, turns: tuple[Turn, ...] | None = None
) -> list[dict]:
    """示例问题 + 它演示的能力。"""
    turns = load() if turns is None else turns
    first = {}
    for t in turns:
        if t.db_id == db_id and t.index == 0 and t.question not in first:
            first[t.question] = tag_of(t.scenario)
    return [{"question": q, "tag": first.get(q, "")} for q in examples(db_id, role, turns)]


def databases(turns: tuple[Turn, ...] | None = None) -> set[str]:
    """有录制记录的库。"""
    return {t.db_id for t in (load() if turns is None else turns)}


def next_questions(turn: Turn, turns: tuple[Turn, ...]) -> list[str]:
    """同一场景里紧接着的那一轮问题（录制过的追问），答完后作为建议给前端。"""
    return [
        t.question
        for t in turns
        if t.scenario == turn.scenario and t.index == turn.index + 1 and not t.cached
    ]


def find(
    db_id: str, question: str, role: str | None, asked_before: bool, turns: tuple[Turn, ...]
) -> Turn | None:
    """按库 + 规范化问题匹配；有角色的场景要求角色一致。同一问题问第二次时优先播缓存命中那一轮。"""
    q = normalize_question(question)
    hits = [t for t in turns if t.db_id == db_id and normalize_question(t.question) == q]
    if not hits:
        return None
    if any(t.role is not None for t in hits):
        want = role or "analyst"
        hits = [t for t in hits if t.role == want] or []
        if not hits:
            return None
    if asked_before:
        cached = [t for t in hits if t.cached]
        if cached:
            return cached[0]
    return next((t for t in hits if not t.cached), hits[0])


class ReplayService:
    """和 ChatService 对外接口一致。

    api.py 只用到 ask、store、model、max_inflight、clear_cache。
    """

    def __init__(self, store: Store, speed: float = 1.0, turns: tuple[Turn, ...] | None = None):
        self.store = store
        self.model = "replay"
        self.max_inflight = MAX_INFLIGHT
        self.speed = max(speed, 0.01)
        self.turns = load() if turns is None else turns
        self._asked: set[tuple[str, str, str]] = set()

    async def ask(
        self,
        session_id: str,
        db_id: str,
        question: str,
        user_id: str = "anon",
        role: str | None = None,
        plan: object | None = None,
    ) -> AsyncIterator[dict]:
        if plan is not None:
            yield {"event": "error", "data": {"message": PLAN_MESSAGE}}
            yield {
                "event": "done",
                "data": {"cached": False, "latency_s": 0.0, "cost_usd": 0.0, "model": "replay"},
            }
            return
        key = (user_id, db_id, normalize_question(question))
        turn = find(db_id, question, role, key in self._asked, self.turns)
        if turn is None:
            yield {"event": "error", "data": {"message": UNKNOWN_MESSAGE}}
            yield {
                "event": "done",
                "data": {"cached": False, "latency_s": 0.0, "cost_usd": 0.0, "model": "replay"},
            }
            return
        self._asked.add(key)
        last = 0.0
        for e in turn.events:
            wait = (e["t"] - last) / self.speed
            if wait > 0:
                await asyncio.sleep(wait)
            last = e["t"]
            data = e["data"]
            if e["event"] == "done":
                follow = next_questions(turn, self.turns)
                if follow:
                    yield {"event": "suggestions", "data": {"questions": follow}}
                data = {**data, "replay": True, "recorded_model": turn.model}
            yield {"event": e["event"], "data": data}

    async def clear_cache(self, db_id: str) -> int:
        self._asked = {k for k in self._asked if k[1] != db_id}
        return 0
