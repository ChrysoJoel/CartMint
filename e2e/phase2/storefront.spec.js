const { test, expect } = require("@playwright/test");
test("discovery, wish persistence, themes and guest drawer", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const first = page.locator("article h3").first();
  const name = await first.innerText();
  await page.getByLabel("Find items").click();
  await page.getByLabel("Find a product").fill(name);
  await expect(page.locator(".fly")).toContainText(name);
  await page.keyboard.press("Escape");
  await page.locator(".cardtools .favorite").first().click();
  await page.getByLabel("Wishlist").click();
  await page.getByLabel("Toggle theme").click();
  await page.reload();
  await expect(page.locator(".boutique.day article h3")).toHaveText([name]);
  await page.getByLabel("min price").fill("999999999999");
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByText("Clear filters").click();
  await expect(first).toHaveText(name);
  await page.goto("/#/collections");
  await page.locator("article button.add:enabled").first().click();
  await page.getByText("Preview bag").click();
  await expect(page.locator("dialog")).toContainText("Subtotal");
  await page.locator('dialog [aria-label^="Remove "]').click();
  await expect(page.locator("dialog")).toContainText("Your bag is empty.");
  expect(errors).toEqual([]);
});
test("reduced motion and unavailable WebGL preserve images without model traffic", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const files = [];
  page.on("request", (r) => {
    if (r.url().includes("/media/models/")) files.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("article").first()).toBeVisible();
  expect(files).toEqual([]);
  const rows = await (await page.request.get("/api/products")).json();
  const p = rows.find((x) => x.modelId && !x.parentId);
  if (p) {
    await page.addInitScript(() =>
      Object.defineProperty(window, "WebGL2RenderingContext", {
        value: undefined,
      }),
    );
    await page.goto("/#/product/" + p.id + "?view=3d");
    await page.reload();
    await expect(page.locator(".stage img")).toHaveJSProperty("complete", true);
    await expect(page.locator("canvas")).toHaveCount(0);
    expect(files).toEqual([]);
  }
});
