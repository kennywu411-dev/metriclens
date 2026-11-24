import { defineConfig, devices } from "@playwright/test";

// 端到端测试：回放模式（不调模型、不花钱），20 倍速播放录制的真实运行，把演示流程从头点到尾。
// 本机用已装的 Chrome（channel: "chrome"），不用另外下载浏览器；CI 上用 playwright install 装的 Chromium。
const channel = process.env.CI ? undefined : "chrome";
const API = 8011;
const WEB = 3011;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${WEB}`, channel, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"], channel }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: `cd .. && uv run uvicorn metriclens.api:app --port ${API} --log-level warning`,
      env: {
        METRICLENS_MODEL: "replay",
        METRICLENS_REPLAY_SPEED: "20",
        METRICLENS_CORS_ORIGINS: `http://localhost:${WEB}`,
        METRICLENS_FEEDBACK_PATH: "/tmp/metriclens-e2e-feedback.jsonl",
        REDIS_URL: "redis://127.0.0.1:1/0",
      },
      url: `http://localhost:${API}/api/health`,
      reuseExistingServer: false,
    },
    {
      command: `npm run dev -- -p ${WEB}`,
      env: { NEXT_PUBLIC_API_BASE: `http://localhost:${API}` },
      url: `http://localhost:${WEB}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
