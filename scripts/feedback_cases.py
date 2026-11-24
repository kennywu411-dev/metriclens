"""👎 反馈 → 待审评测用例：线上反馈回到评测里的那一步。

  uv run python scripts/feedback_cases.py export   # 把 data/feedback.jsonl 里的 👎 并进待审用例
  uv run python scripts/feedback_cases.py check    # 执行人工写好的标准答案，和模型当时的 SQL 比对

用例文件默认 data/feedback_cases.json（data/ 不进仓库：里面是用户的原话）。流程：
1. export：同一问题的多次 👎 合并，按次数排序；SQL 留空，模型当时的 SQL 只作参考
2. 人工在文件里写 evidence（口径）和 SQL（标准答案），可写 note
3. check：给每条写了答案的用例一个结论（model_wrong / model_right / gold_error，含义见
   metriclens.feedback.check_case），model_wrong 的手工并入对应评测集，作为回归用例
评测集本身不由脚本改动：哪些题进评测集、进哪一套，由人决定。
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

from metriclens import config, feedback

DEFAULT_OUT = config.ROOT / "data" / "feedback_cases.json"


def load(p: Path) -> list[dict]:
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else []


def save(p: Path, cases: list[dict]) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("cmd", choices=["export", "check"])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="用例文件")
    ap.add_argument("--include-replay", action="store_true", help="也收回放模式下的反馈")
    args = ap.parse_args()

    cases = load(args.out)
    if args.cmd == "export":
        before = len(cases)
        cases = feedback.to_cases(feedback.read_all(), cases, args.include_replay)
        save(args.out, cases)
        pending = sum(c["status"] == feedback.PENDING for c in cases)
        added = len(cases) - before
        print(f"{len(cases)} 条用例（新增 {added}，待写标准答案 {pending}）→ {args.out}")
        return 0

    verdicts = Counter()
    for c in cases:
        if not c.get("SQL", "").strip():
            continue
        r = feedback.check_case(c, config.db_path(c["db_id"]))
        c |= {"status": feedback.FILLED, "verdict": r["verdict"]}
        c["verdict_detail"] = r.get("detail", "")
        verdicts[r["verdict"]] += 1
        print(f"{c['id']}  {r['verdict']:<13} {c['question'][:40]}")
    save(args.out, cases)
    print(dict(verdicts) or "还没有写了标准答案的用例")
    return 1 if verdicts["gold_error"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
