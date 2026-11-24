"""可选的 Langfuse 追踪：每次问数一条 trace，里面是每次模型调用（输入、输出、token、花费、耗时）。

默认关闭，不影响任何行为和评测；设置了 LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY / LANGFUSE_HOST
并安装可选依赖（uv sync --extra tracing）后自动打开。自部署 Langfuse 见 docs/tracing.md。

做法（Langfuse Python SDK v5 的 start_observation）：问数入口开一个 agent 类型的 observation，
记问题、库、角色、最终 SQL、是否命中缓存；模型调用包一层，作为它的子 generation 上报。
父 observation 放在 contextvar 里：问数是一个异步生成器，在同一个任务里被逐个消费，
contextvar 在 yield 之间保持不变。
"""

from __future__ import annotations

import contextvars
import logging
import os
from functools import cache
from typing import Any

log = logging.getLogger(__name__)

_parent: contextvars.ContextVar[Any] = contextvars.ContextVar("metriclens_trace", default=None)


@cache
def client() -> Any | None:
    """配置了密钥且装了 langfuse 才返回客户端；否则 None（追踪关闭）。"""
    if not (os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY")):
        return None
    try:
        from langfuse import get_client
    except ImportError:
        log.warning("设置了 LANGFUSE_* 但没装 langfuse：uv sync --extra tracing")
        return None
    return get_client()


def enabled() -> bool:
    return client() is not None


class Trace:
    """一次问数的 span。关闭时所有方法都是空操作。"""

    def __init__(self, name: str, input: dict, metadata: dict):
        lf = client()
        self.span = (
            lf.start_observation(name=name, as_type="agent", input=input, metadata=metadata)
            if lf
            else None
        )
        self.token = _parent.set(self.span) if self.span else None
        self.output: dict = {}

    def observe(self, event: dict) -> None:
        """从事件流里记下要放进 trace 输出的东西。"""
        if not self.span:
            return
        name, data = event["event"], event["data"]
        if name == "sql":
            self.output["sql"] = data.get("sql")
        elif name == "answer":
            self.output["answer"] = data.get("text")
            if data.get("number_check"):
                self.output["number_check"] = data["number_check"]
        elif name == "error":
            self.output["error"] = data.get("message")
        elif name == "done":
            self.output.update(
                cached=data.get("cached"),
                latency_s=data.get("latency_s"),
                cost_usd=data.get("cost_usd"),
            )
        elif name == "step" and data.get("name") == "correct":
            self.output["corrections"] = self.output.get("corrections", 0) + 1

    def end(self) -> None:
        if not self.span:
            return
        level = "ERROR" if "error" in self.output else None
        self.span.update(output=self.output, **({"level": level} if level else {}))
        self.span.end()
        if self.token is not None:
            try:
                _parent.reset(self.token)
            except ValueError:  # 生成器在别的上下文里收尾
                _parent.set(None)


class TracedLLM:
    """包一层模型：每次 complete 作为当前 trace 的子 generation 上报。"""

    def __init__(self, inner):
        self.inner = inner
        self.model = inner.model

    async def complete(self, system, messages, tools, output_format=None):
        parent = _parent.get()
        lf = client()
        last = messages[-1]["content"] if messages else ""
        kind = output_format.__name__ if output_format is not None else "answer"
        gen = None
        if lf is not None:
            kwargs = dict(
                name=f"llm:{kind}",
                as_type="generation",
                model=self.model,
                input=last if isinstance(last, str) else str(last)[:4000],
            )
            gen = (parent or lf).start_observation(**kwargs)
        try:
            res = await self.inner.complete(system, messages, tools, output_format)
        except Exception as e:
            if gen:
                gen.update(level="ERROR", status_message=str(e)[:500])
                gen.end()
            raise
        if gen:
            usage = res.usage or {}
            gen.update(
                output=res.parsed.model_dump() if getattr(res, "parsed", None) else res.text,
                usage_details={
                    "input": usage.get("input_tokens", 0),
                    "output": usage.get("output_tokens", 0),
                    "cache_read_input_tokens": usage.get("cache_read_input_tokens", 0),
                },
                cost_details={"total": res.cost_usd},
            )
            gen.end()
        return res


def wrap(llm):
    return TracedLLM(llm) if enabled() else llm
