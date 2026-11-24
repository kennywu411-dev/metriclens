"""把回放模式下前端要读的 GET 接口导出成静态 JSON，给在线演示（GitHub Pages）用。

在线演示就是这个前端本身：用 NEXT_PUBLIC_STATIC=1 构建成静态站点，GET 请求读这里导出的
文件，问数在浏览器里按录制时的节奏重放 demo/replays.json，和本地回放模式是同一套界面、
同一份录制，不另外维护一个展示页。

用法：uv run python scripts/export_static_api.py      # 写到 web/public/static-api/
前提：data/ 里有 shop_ops 和 retail_ops 两个演示库（make demo 会自动准备）。
"""

from __future__ import annotations

import json
import os
import shutil

os.environ["METRICLENS_MODEL"] = "replay"
os.environ["METRICLENS_FEEDBACK_PATH"] = "/dev/null"

from fastapi.testclient import TestClient  # noqa: E402

from metriclens import config, replay  # noqa: E402
from metriclens.api import create_app  # noqa: E402

OUT = config.ROOT / "web" / "public" / "static-api"


def key(path: str, role: str | None) -> str:
    """和前端 lib/api.ts 的 staticPath 保持一致：/api/a/b + 角色 → a/b@role.json"""
    return path.removeprefix("/api/") + (f"@{role}" if role else "") + ".json"


def main() -> None:
    shutil.rmtree(OUT, ignore_errors=True)
    app = create_app()
    n = 0
    with TestClient(app) as c:

        def dump(path: str, role: str | None = None) -> None:
            nonlocal n
            r = c.get(path, headers={"x-role": role} if role else {})
            if r.status_code != 200:
                return
            data = r.json()
            if path.endswith("/schema"):  # 样例行界面上不显示，静态站点不带任何行级数据
                for t in data["tables"]:
                    t["sample_rows"] = []
            f = OUT / key(path, role)
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            n += 1

        dump("/api/health")
        dump("/api/databases")
        for db in sorted(replay.databases()):
            base = f"/api/databases/{db}"
            for p in ("roles", "quality", "attribution_options"):
                dump(f"{base}/{p}")
            roles = [None] + [r["role"] for r in c.get(f"{base}/roles").json()]
            for role in roles:
                for p in ("schema", "examples", "example_tags", "metrics"):
                    dump(f"{base}/{p}", role)
    # 问数的回放数据：浏览器端按事件时间重放
    shutil.copy(config.ROOT / "demo" / "replays.json", OUT / "replays.json")
    print(f"导出 {n} 个接口 + replays.json → {OUT.relative_to(config.ROOT)}")


if __name__ == "__main__":
    main()
