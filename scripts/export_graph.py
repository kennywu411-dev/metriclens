"""导出问数固定流程的状态机图（LangGraph 自带的 Mermaid 导出），写进 docs/pipeline.mmd。

图由运行时真正编译的那张 LangGraph 生成，不是手画的：流程改了重跑一次就同步。
用法：uv run python scripts/export_graph.py
"""

from __future__ import annotations

from metriclens import config
from metriclens.pipeline import FixedPipeline, PipelineConfig

OUT = config.ROOT / "docs" / "pipeline.mmd"


def main() -> None:
    pipe = FixedPipeline(PipelineConfig(schema="enhanced", value_check=True, max_corrections=3))
    text = pipe.graph.get_graph().draw_mermaid()
    OUT.write_text(text, encoding="utf-8")
    print(text)
    print(f"已写入 {OUT.relative_to(config.ROOT)}")


if __name__ == "__main__":
    main()
