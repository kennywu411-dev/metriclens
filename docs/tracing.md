# 运行追踪（Langfuse，可选）

每次问数在 Langfuse 里是一条 `agent` 类型的 trace：输入是问题和（如果有）用户确认过的归因计划，输出是最终 SQL、回答、数字核对结果、纠错次数、是否命中缓存、耗时和花费；里面每次模型调用是一个子 `generation`，带模型名、输入、输出、token 用量和花费。

默认关闭，不改变任何行为，评测也不经过它。代码在 `src/metriclens/tracing.py`。

## 打开

1. 自部署 Langfuse（MIT 许可，官方 docker compose，约需 4 GB 内存）：

   ```bash
   git clone https://github.com/langfuse/langfuse.git && cd langfuse
   docker compose up -d        # 打开 http://localhost:3000 注册、建项目、拿到两把 key
   ```

   也可以用 Langfuse Cloud 的免费额度。

2. 安装可选依赖，在 `.env` 里填 key：

   ```bash
   uv sync --extra tracing
   ```

   ```
   LANGFUSE_PUBLIC_KEY=pk-lf-...
   LANGFUSE_SECRET_KEY=sk-lf-...
   LANGFUSE_HOST=http://localhost:3000
   ```

3. 用实时模式启动（`make live`，Langfuse 占了 3000 端口时用 `WEB_PORT=3001 make live`）。回放模式不调用模型，不产生追踪。

## 能看到什么

![Langfuse 里的一次归因问答](images/langfuse-trace.png)

上图是本机自部署 Langfuse 4.84 + Python SDK 5.2 的实测：问"2011 年 1 月退货率为什么比上个月高这么多？"，一条 `ask` trace 下面两次模型调用，`llm:AttributionPlan` 把问题映射成指标和两个时间段（1.94 s，$0.0014），`llm:answer` 写结论（4.09 s，$0.0062）；分解、排序、下钻是 SQL 和代码，不产生模型调用。整条 6.2 s、$0.008、约 4k token。


- 一次自动纠错：`llm:SQLAnswer`（第一次生成）→ `llm:SQLAnswer`（带着报错重写）→ `llm:answer`，trace 输出里 `corrections: 1`。
- 一次归因：`llm:AttributionPlan`（问题 → 指标 + 两个时间段）→ `llm:answer`（写结论）；分解、排序、下钻是代码，不出现模型调用。用户改过计划时没有 `AttributionPlan` 这一步。
- 命中缓存：只有 trace，没有 generation，`cached: true`。

## 为什么只在应用层埋点

问数流程是 LangGraph 状态机，但模型调用走的是 Anthropic / OpenAI 兼容 SDK，不经过 LangChain 的模型封装，用 LangChain 回调只能看到节点、看不到 token 和花费。所以在模型接口外面包一层，花费直接用项目自己按价目表算出来的数（和评测报告同一个口径）。
