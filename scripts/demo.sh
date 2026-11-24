#!/bin/bash
# 一键演示（回放模式，不需要 API key）：准备演示库 → 起后端和前端 → 打开浏览器。Ctrl-C 一起退出。
# 用法：bash scripts/demo.sh        （make demo 调用它）
#       MODE=live bash scripts/demo.sh   用 .env 里的 key 实时调用模型
set -euo pipefail
cd "$(dirname "$0")/.."

API_PORT=${API_PORT:-8000}
WEB_PORT=${WEB_PORT:-3000}
MODE=${MODE:-replay}

need() { command -v "$1" >/dev/null || { echo "缺少 $1：$2" >&2; exit 1; }; }
need uv "https://docs.astral.sh/uv/ 安装"
need npm "安装 Node.js 20+"

# 演示只用两个业务库：shop_ops（固定种子生成，几秒）和 retail_ops（下载 UCI 公开数据集，约 45 MB）
if [ ! -f data/dev_databases/shop_ops/shop_ops.sqlite ]; then
  echo "▸ 生成模拟电商库 shop_ops"
  uv run python scripts/gen_shop_ops.py
  uv run python scripts/add_database.py shop_ops data/source/shop_ops.sqlite
fi
if [ ! -f data/dev_databases/retail_ops/retail_ops.sqlite ]; then
  echo "▸ 下载并清洗 UCI Online Retail II（约 45 MB，首次需要几分钟）"
  uv run --with pandas --with openpyxl python scripts/build_retail_ops.py --download
  uv run python scripts/add_database.py retail_ops data/source/retail_ops.sqlite
fi

[ -d web/node_modules ] || npm --prefix web ci --no-audit --no-fund

if [ "$MODE" = "replay" ]; then
  export METRICLENS_MODEL=replay
  echo "▸ 回放模式：播放录制的真实运行，不调用模型"
fi
export METRICLENS_CORS_ORIGINS="http://localhost:$WEB_PORT,http://127.0.0.1:$WEB_PORT"

uv run uvicorn metriclens.api:app --port "$API_PORT" --log-level warning &
API_PID=$!
NEXT_PUBLIC_API_BASE="http://localhost:$API_PORT" npm --prefix web run dev -- -p "$WEB_PORT" >/dev/null &
WEB_PID=$!
trap 'kill $API_PID $WEB_PID 2>/dev/null; wait 2>/dev/null' EXIT INT TERM

for _ in $(seq 90); do
  if curl -sf -o /dev/null "http://localhost:$API_PORT/api/health" && curl -sf -o /dev/null "http://localhost:$WEB_PORT"; then
    echo "✓ 已就绪：http://localhost:$WEB_PORT   （Ctrl-C 退出）"
    command -v open >/dev/null && open "http://localhost:$WEB_PORT" || true
    wait
    exit 0
  fi
  sleep 1
done
echo "90 秒内没有就绪，检查上面的输出" >&2
exit 1
