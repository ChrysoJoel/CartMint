const { test, expect } = require("@playwright/test");
const path = require("node:path");
const file = (name) =>
  path.resolve(__dirname, "../../frontend/public/products/" + name + ".webp");
test("publish a nested collection and persist the gallery", async ({
  page,
}, info) => {
  const errors = [];
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });
  const shot = async (name) =>
    page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true });
  const label = (name) => page.getByLabel(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const save = async (type, text) => {
    await click("Save " + type);
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  };
  const suffix = process.env.CATALOG_RUN || Date.now();
  const parent = "Lighting " + suffix,
    child = "Reading lights " + suffix,
    title = "Orbit reading lamp " + suffix;
  await page.goto("/");
  if (!process.env.VERIFY_RESTART) {
    await page.getByRole("link", { name: "Sign in" }).click();
    await label("Email").fill("ci-admin@example.invalid");
    await label("Password").fill(process.env.CI_ADMIN_PASSWORD);
    await click("Sign in");
    await page.getByRole("link", { name: "Inventory" }).click();
    await click("Categories");
    await expect(page.locator("h1")).toHaveText("Categories");
    await label("Name").fill(parent);
    await label("featured").check();
    const transfer = await page.evaluateHandle(async () => {
      const drop = new DataTransfer();
      const blob = await (await fetch("/products/lamp.webp")).blob();
      drop.items.add(new File([blob], "cover.webp", { type: "image/webp" }));
      return drop;
    });
    await page
      .locator(".drop")
      .first()
      .dispatchEvent("drop", { dataTransfer: transfer });
    await expect(page.locator(".upload img")).toHaveCount(1);
    await save("category", "Category saved.");
    await label("Name").fill(child);
    await label("Parent category").selectOption({ label: parent });
    await click("Add attribute");
    await label("Attribute name").fill("Power");
    await page.getByRole("combobox", { name: "Type" }).selectOption("number");
    await label("Unit").fill("W");
    await label("required").check();
    await label("filterable").check();
    await shot("category");
    await save("category", "Category saved.");
    await click("Products");
    await expect(page.locator("h1")).toHaveText("Products");
    await label("Name").fill(title);
    await label("Category").selectOption({ label: parent + " / " + child });
    await label("Power (W)").fill("12");
    await label("Description").fill(
      "A warm, adjustable light for your reading corner.",
    );
    await label("Price (₹)").fill("1490");
    await label("Stock").fill("12");
    await label("Product images").setInputFiles(
      ["lamp", "collection", "tote"].map(file),
    );
    await expect(page.locator(".upload img")).toHaveCount(3);
    await button("Set primary").first().click();
    await button("Move earlier").nth(1).click();
    await save("product", "Inventory saved.");
    await page.locator(".inventoryRow").filter({ hasText: title }).click();
    await button("Set primary").first().click();
    await label("Replace image 2").setInputFiles(file("lamp"));
    await expect(page.locator("fieldset.manager")).toBeEnabled();
    await button("Remove").last().click();
    await expect(page.locator(".upload img")).toHaveCount(2);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
    await shot("inventory");
    await save("product", "Inventory saved.");
    await click("Sign out");
  }
  await page.getByLabel("Search products").fill(parent);
  await page.locator(".tiles a").filter({ hasText: parent }).click();
  await page.locator(".tiles a").filter({ hasText: child }).click();
  await label("Power").selectOption("12");
  await expect(page.locator("article h3")).toHaveText([title]);
  await expect(page.locator("article img")).toHaveJSProperty("complete", true);
  const primary = await page.locator("article img").getAttribute("src");
  expect(primary).toMatch(/^\/api\/media\//);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await shot("collection-" + width);
  }
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.getByRole("heading", { name: title }).click();
  await expect(page.locator(".detailImage")).toHaveAttribute("src", primary);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await expect
    .poll(() =>
      page
        .locator("img")
        .evaluateAll((images) => images.every((i) => i.naturalWidth > 0)),
    )
    .toBeTruthy();
  await shot("product");
  await click("Add to bag");
  await page.getByRole("link", { name: "Bag 1" }).click();
  await expect(page.locator(".cartline img")).toHaveAttribute("src", primary);
  await click("Continue to checkout");
  await click("Try demo");
  await click("Create order");
  await expect(page.locator(".orderrow img")).toHaveAttribute("src", primary);
  expect(errors).toEqual([]);
});
