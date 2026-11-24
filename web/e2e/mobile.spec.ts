import { expect, test } from "@playwright/test";

test("手机：没有横向滚动，侧栏收成抽屉", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /问“是多少”/ })).toBeInViewport();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "展开或收起侧栏" }).click();
  await expect(page.getByRole("combobox", { name: "数据库" })).toBeVisible();
  await page.getByRole("link", { name: "评测" }).click();
  await expect(page).toHaveURL(/\/eval/);
  await expect(page.getByText("0 / 170")).toBeVisible();
});
