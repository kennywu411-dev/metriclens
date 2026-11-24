"""反馈：写进 JSONL、按评价过滤、新的在前、不回传用户 id。"""

import httpx

from metriclens.api import create_app
from metriclens.llm import ScriptedLLM
from metriclens.service import ChatService
from metriclens.store import MemoryStore


async def test_feedback_roundtrip(tmp_path, monkeypatch, shop_db_dir):
    monkeypatch.setenv("METRICLENS_FEEDBACK_PATH", str(tmp_path / "fb.jsonl"))
    app = create_app(service=ChatService(MemoryStore(), llm_factory=lambda: ScriptedLLM([])))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        body = {"db_id": "shop", "question": "多少人", "rating": "down", "reason": "口径不对"}
        assert (await c.post("/api/feedback", json=body, headers={"x-user-id": "u1"})).json()["ok"]
        await c.post("/api/feedback", json={**body, "rating": "up", "question": "第二题"})
        got = (await c.get("/api/feedback")).json()
        assert got["counts"] == {"up": 1, "down": 1}
        assert got["items"][0]["question"] == "第二题"  # 新的在前
        assert "user" not in got["items"][0]
        down = (await c.get("/api/feedback?rating=down")).json()["items"]
        assert [d["reason"] for d in down] == ["口径不对"]
        assert (await c.post("/api/feedback", json={**body, "rating": "meh"})).status_code == 422


def _fb(question, rating="down", ts="2025-01-01 10:00:00", **kw):
    return {"db_id": "shop", "question": question, "rating": rating, "ts": ts, "role": None} | kw


def test_to_cases_merges_downvotes_and_keeps_human_edits():
    from metriclens import feedback

    rows = [
        _fb("多少女性用户？", reason="少算了", sql="SELECT 1"),
        _fb("多少女性用户", ts="2025-01-01 11:00:00", reason="口径不对", sql="SELECT 2"),
        _fb("多少女性用户？", rating="up"),
        _fb("回放里的题", replay=True),
    ]
    cases = feedback.to_cases(rows)
    assert len(cases) == 1  # 去尾标点后同一问题合并；👍 和回放反馈不收
    c = cases[0]
    assert c["status"] == feedback.PENDING and c["SQL"] == ""
    assert c["feedback"]["count"] == 2 and c["feedback"]["reasons"] == ["少算了", "口径不对"]
    assert c["feedback"]["model_sql"] == "SELECT 2"  # 最近一次的 SQL

    c["SQL"], c["note"] = "SELECT COUNT(*) FROM users WHERE gender = 'F'", "人工写的"
    again = feedback.to_cases(rows + [_fb("多少女性用户", ts="2025-01-02 09:00:00")], cases)
    assert again[0]["SQL"].startswith("SELECT COUNT") and again[0]["note"] == "人工写的"
    assert again[0]["feedback"]["count"] == 3  # 重复导出不重复计数，只加新的那条
    assert len(feedback.to_cases(rows, include_replay=True)) == 2


def test_check_case_triage(shop_db_dir):
    from metriclens import config, feedback

    gold = "SELECT COUNT(*) FROM users WHERE gender = 'F'"
    path = config.db_path("shop")

    def case(model_sql, sql=gold):
        return {"db_id": "shop", "role": None, "SQL": sql, "feedback": {"model_sql": model_sql}}

    assert feedback.check_case(case("SELECT COUNT(*) FROM users"), path)["verdict"] == "model_wrong"
    right = "SELECT COUNT(id) FROM users WHERE gender='F'"
    assert feedback.check_case(case(right), path)["verdict"] == "model_right"
    assert feedback.check_case(case(""), path)["verdict"] == "no_model_sql"
    assert feedback.check_case(case("", "SELECT nope FROM x"), path)["verdict"] == "gold_error"
    assert feedback.check_case(case("SELECT 1", ""), path)["verdict"] == feedback.PENDING
