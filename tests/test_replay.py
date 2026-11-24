"""回放模式：用一份构造的录制文件测匹配、角色、缓存命中那一轮、追问建议和未知问题。"""

import json

import httpx

from metriclens import replay
from metriclens.api import create_app
from metriclens.store import MemoryStore


def parse_sse(text: str) -> list[dict]:
    events = []
    for block in text.strip().split("\r\n\r\n"):
        fields = dict(
            line.split(": ", 1)
            for line in block.splitlines()
            if ": " in line and not line.startswith(":")
        )
        if "event" in fields:
            events.append({"event": fields["event"], "data": json.loads(fields["data"])})
    return events


def _events(answer: str, cached: bool = False) -> list[dict]:
    return [
        {"t": 0.01, "event": "step", "data": {"name": "generate", "label": "生成 SQL"}},
        {"t": 0.02, "event": "sql", "data": {"sql": "SELECT 1"}},
        {"t": 0.03, "event": "answer", "data": {"text": answer}},
        {
            "t": 0.04,
            "event": "done",
            "data": {"cached": cached, "latency_s": 0.04, "cost_usd": 0.001, "model": "sonnet"},
        },
    ]


def _write(tmp_path):
    data = {
        "schemas": {},
        "scenarios": [
            {
                "id": "followup",
                "model": "sonnet",
                "db_id": "shop",
                "role": None,
                "turns": [
                    {"question": "每月销售额是多少？", "session": "a", "events": _events("月度")},
                    {"question": "只看数码呢？", "session": "a", "events": _events("数码")},
                ],
            },
            {
                "id": "ok",
                "model": "sonnet",
                "db_id": "shop",
                "role": None,
                "turns": [
                    {"question": "多少人？", "session": "a", "events": _events("3 人")},
                    {"question": "多少人？", "session": "b", "events": _events("3 人", True)},
                ],
            },
            {
                "id": "rls-ops",
                "model": "sonnet",
                "db_id": "shop",
                "role": "ops",
                "turns": [
                    {"question": "毛利最高的品牌？", "session": "a", "events": _events("无权")}
                ],
            },
        ],
    }
    path = tmp_path / "replays.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return replay.load.__wrapped__(path)


def test_examples_filters_followups_cached_and_role(tmp_path):
    turns = _write(tmp_path)
    assert replay.examples("shop", None, turns) == ["每月销售额是多少？", "多少人？"]
    assert "毛利最高的品牌？" in replay.examples("shop", "ops", turns)
    assert replay.examples("other", None, turns) == []


def test_find_normalizes_and_checks_role(tmp_path):
    turns = _write(tmp_path)
    assert replay.find("shop", " 每月销售额是多少 ", None, False, turns).index == 0
    assert replay.find("shop", "毛利最高的品牌", "ops", False, turns) is not None
    assert replay.find("shop", "毛利最高的品牌", None, False, turns) is None
    assert replay.find("shop", "多少人", None, False, turns).cached is False
    assert replay.find("shop", "多少人", None, True, turns).cached is True
    assert replay.find("shop", "随便问问", None, False, turns) is None


async def test_ask_replays_events_with_suggestions(tmp_path):
    svc = replay.ReplayService(MemoryStore(), speed=100, turns=_write(tmp_path))
    events = [e async for e in svc.ask("s", "shop", "每月销售额是多少？")]
    kinds = [e["event"] for e in events]
    assert kinds == ["step", "sql", "answer", "suggestions", "done"]
    assert events[3]["data"]["questions"] == ["只看数码呢？"]
    assert events[-1]["data"]["replay"] is True


async def test_unknown_question_returns_error(tmp_path):
    svc = replay.ReplayService(MemoryStore(), speed=100, turns=_write(tmp_path))
    events = [e async for e in svc.ask("s", "shop", "今天天气怎么样")]
    assert [e["event"] for e in events] == ["error", "done"]
    assert "回放模式" in events[0]["data"]["message"]


async def test_api_in_replay_mode(tmp_path, shop_db_dir):
    svc = replay.ReplayService(MemoryStore(), speed=100, turns=_write(tmp_path))
    app = create_app(service=svc)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        assert (await c.get("/api/health")).json()["replay"] is True
        assert (await c.get("/api/databases")).json() == [{"db_id": "shop", "tables": 3}]
        tags = (await c.get("/api/databases/shop/example_tags")).json()
        assert tags["每月销售额是多少？"] == "多轮追问"
        r = await c.post(
            "/api/ask", json={"session_id": "s", "db_id": "shop", "question": "多少人"}
        )
        assert [e["event"] for e in parse_sse(r.text)][-1] == "done"


def test_tags_and_databases(tmp_path):
    turns = _write(tmp_path)
    assert replay.databases(turns) == {"shop"}
    tags = {i["question"]: i["tag"] for i in replay.tagged_examples("shop", "ops", turns)}
    assert tags["多少人？"] == "问两次：第二次命中缓存"
    assert replay.tag_of("rls-col-sh_manager") == "列权限：毛利依赖成本价"


def test_bundled_recordings_load():
    """仓库自带的录制文件能读、每轮都以 done 结束。"""
    turns = replay.load()
    assert len(turns) >= 15
    assert all(t.events[-1]["event"] == "done" for t in turns)
    assert replay.examples("retail_ops", None)
