# 常用命令。make help 查看全部。
.PHONY: help demo live test gate feedback-cases feedback-check lint web-build e2e docker-demo

help:
	@grep -E '^[a-z0-9-]+:.*?## ' $(MAKEFILE_LIST) | awk -F':.*?## ' '{printf "  make %-12s %s\n", $$1, $$2}'

demo: ## 一键演示：回放模式，不需要 API key，自动打开浏览器
	@bash scripts/demo.sh

live: ## 实时模式：用 .env 里的 API key 调用模型
	@MODE=live bash scripts/demo.sh

test: ## 后端测试
	uv run pytest -q

gate: ## 离线评测门禁：标准答案跑全管线必须 100%（不花钱，需先下载 BIRD 数据）
	uv run python evals/gate.py --offline

feedback-cases: ## 👎 反馈 → 待审评测用例（data/feedback_cases.json），写好标准答案后 make feedback-check 比对
	uv run python scripts/feedback_cases.py export

feedback-check: ## 执行用例里人工写的标准答案，和模型当时的 SQL 比对
	uv run python scripts/feedback_cases.py check

lint: ## 后端 ruff + 前端类型检查和 eslint
	uv run ruff check . && uv run ruff format --check .
	cd web && npx tsc --noEmit && npx eslint src

web-build: ## 前端生产构建
	npm --prefix web run build

e2e: ## 端到端测试：回放模式下把演示流程从头点到尾（Playwright）
	npm --prefix web run e2e

docker-demo: ## Docker 版回放演示（需要先有 data/ 里的两个演示库）
	METRICLENS_MODEL=replay docker compose up --build
