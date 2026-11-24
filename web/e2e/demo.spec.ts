import { expect, type Page, test } from "@playwright/test";

// 演示流程：归因 → 切库 → 自动纠错 → 多轮追问 → 行列级权限 → 反馈 → 评测页。
// 回放模式下事件都是录制时的真实输出，这里只断言界面把它们正确展示出来。

async function pickDb(page: Page, db: string) {
  await page.getByRole("combobox", { name: "数据库" }).click();
  await page.getByRole("option", { name: db }).click();
}

async function pickRole(page: Page, role: string) {
  await page.getByRole("combobox", { name: "以谁的身份查" }).click();
  await page.getByRole("option", { name: role }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await expect(page.getByText("回放", { exact: true }).first()).toBeVisible();
});

test("归因：执行过程、数字核对、分层折叠", async ({ page }) => {
  await pickDb(page, "retail_ops");
  await page.getByRole("button", { name: /2011 年 1 月退货率为什么/ }).click();
  await expect(page.getByText("执行过程 · 5 步")).toBeVisible();
  await expect(page.getByText(/数字核对：回答里 17 个数字全部对上/)).toBeVisible();
  await expect(page.getByText("单据=C541433").first()).toBeVisible();
  await page.getByRole("button", { name: /执行的全部 SQL（21 条/ }).click();
  await expect(page.getByText(/S1 ·/).first()).toBeVisible();
  // 回放模式不能改计划（没有录制记录），不显示入口
  await expect(page.getByRole("button", { name: "计划不对？改一下再算" })).toHaveCount(0);
});

test("自动纠错：报错的 SQL、报错信息、修正后的 SQL 都摊开", async ({ page }) => {
  await pickDb(page, "shop_ops");
  await expect(page.getByText("SQL 报错后自动纠错")).toBeVisible();
  await page.getByRole("button", { name: /标价的标准差/ }).click();
  await expect(page.getByText("自动纠错 1 次")).toBeVisible();
  await expect(page.getByText("error: no such function: STDEV")).toBeVisible();
  await expect(page.getByText("修正后的 SQL")).toBeVisible();
  await page.getByRole("radio", { name: "表格" }).or(page.getByRole("button", { name: "表格" })).first().click();
  await expect(page.getByRole("button", { name: "导出 CSV" })).toBeVisible();
});

test("多轮追问：答完给出录制过的追问建议", async ({ page }) => {
  await pickDb(page, "shop_ops");
  await page.getByRole("button", { name: /2025 年每个月的销售额是多少/ }).click();
  const follow = page.getByRole("button", { name: "只看数码品类呢？" });
  await expect(follow).toBeVisible();
  await follow.click();
  await expect(page.getByRole("button", { name: "换成订单数" })).toBeVisible();
});

test("行列级权限：运营看不到成本价，如实告知", async ({ page }) => {
  await pickDb(page, "shop_ops");
  await pickRole(page, "运营");
  await page.getByRole("button", { name: /毛利最高的品牌/ }).click();
  await expect(page.getByText(/无权|权限/).first()).toBeVisible();
});

test("反馈：点“不对”写原因，评测页能看到", async ({ page }) => {
  await pickDb(page, "shop_ops");
  await page.getByRole("button", { name: /2025 年各品类的销售额/ }).click();
  await page.getByRole("button", { name: "不对" }).click();
  await page.getByPlaceholder(/哪里不对/).fill("e2e：口径检查");
  await page.getByRole("button", { name: "记为 bad case" }).click();
  await expect(page.getByText(/已记入 bad case/)).toBeVisible();
  await page.getByRole("link", { name: "评测" }).click();
  await expect(page.getByText("e2e：口径检查").first()).toBeVisible();
});

test("评测页：核心数字和归因对照在首屏", async ({ page }) => {
  await page.goto("/eval");
  await expect(page.getByText("1,151 个数字全部对上 SQL 结果", { exact: false })).toBeVisible();
  await expect(page.getByText("63.0% → 68.0%", { exact: true })).toBeVisible();
  await expect(page.getByText("0 / 170")).toBeVisible();
  await expect(page.getByRole("cell", { name: /固定下钻流程/ })).toBeVisible();
});

test("指标目录和数据质量跟随当前库", async ({ page }) => {
  await pickDb(page, "shop_ops");
  await page.getByRole("link", { name: "指标目录" }).click();
  await expect(page.getByText("有效订单数").first()).toBeVisible();
  await page.getByRole("link", { name: "数据质量" }).click();
  await expect(page.getByText("检查项", { exact: false })).toBeVisible();
});
