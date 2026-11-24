"""追踪：没配置时完全不介入；配置后每次问数一条 agent observation，模型调用是它的子 generation。"""

from metriclens import tracing
from metriclens.baseline import SQLAnswer
from metriclens.llm import ScriptedLLM
from metriclens.service import ChatService
from metriclens.store import MemoryStore


class FakeObs:
    def __init__(self, log, name, **kw):
        self.log, self.name, self.kw, self.updates = log, name, kw, []
        log.append(self)

    def start_observation(self, name, **kw):
        child = FakeObs(self.log, name, parent=self.name, **kw)
        return child

    def update(self, **kw):
        self.updates.append(kw)

    def end(self):
        self.kw["ended"] = True


class FakeClient:
    def __init__(self):
        self.log = []

    def start_observation(self, name, **kw):
        return FakeObs(self.log, name, **kw)


def test_disabled_by_default(monkeypatch):
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    tracing.client.cache_clear()
    llm = ScriptedLLM([])
    assert tracing.wrap(llm) is llm


async def test_ask_creates_agent_trace_with_llm_children(monkeypatch, shop_db_dir):
    fake = FakeClient()
    monkeypatch.setattr(tracing, "client", lambda: fake)
    llm = ScriptedLLM([SQLAnswer(sql="SELECT count(*) AS n FROM users"), "共 3 人。"])
    svc = ChatService(MemoryStore(), llm_factory=lambda: llm)
    events = [e async for e in svc.ask("s", "shop", "多少人")]
    assert events[-1]["event"] == "done"
    root = fake.log[0]
    assert root.name == "ask" and root.kw["as_type"] == "agent" and root.kw["ended"]
    out = root.updates[-1]["output"]
    assert out["sql"].startswith("SELECT") and out["answer"] == "共 3 人。"
    gens = [o for o in fake.log if o.kw.get("as_type") == "generation"]
    assert len(gens) == 2 and all(g.kw["parent"] == "ask" for g in gens)
    assert "cost_details" in gens[0].updates[-1]
