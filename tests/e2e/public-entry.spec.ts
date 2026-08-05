import { expect, test } from "@playwright/test";

test("home remains usable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /강의의 언어 장벽/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /운영자 시작하기/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(
    true,
  );
});
