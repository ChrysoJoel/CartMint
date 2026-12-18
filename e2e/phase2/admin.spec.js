const { test, expect } = require("@playwright/test");
const { randomUUID } = require("node:crypto");
const file = (x) =>
  require("node:path").resolve(
    __dirname,
    "../../frontend/public/products/" + x + ".webp",
  );
test("operate a variant store from draft to delivery", async ({
  page,
}, info) => {
  const suffix = randomUUID().slice(0, 5),
    name = "Arc Light " + suffix,
    brand = "Mintworks " + suffix,
    category = "Lighting " + suffix,
    child = "Task lights " + suffix,
    sku = "ARC-" + suffix.toUpperCase(),
    email = "buyer-" + suffix + "@example.test";
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });
  page.on("dialog", (d) => d.accept());
  const label = (name) => page.getByLabel(name, { exact: true }),
    button = (name) => page.getByRole("button", { name, exact: true }),
    click = (name) => button(name).click(),
    link = (name) => page.getByRole("link", { name, exact: true }).click(),
    fill = (k, v) => label(k).fill(v),
    seen = (t) =>
      expect(page.getByText(t, { exact: true }).first()).toBeVisible();
  const shot = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath(name + ".png"),
      fullPage: true,
    });
  };
  const login = async () => {
    await page.goto("/#/account");
    await fill("Email", "ci-admin@example.invalid");
    await fill("Password", process.env.CI_ADMIN_PASSWORD);
    await click("Sign in");
    await link("Inventory");
  };
  await login();
  await click("Brands");
  await fill("Brand name", brand);
  await click("Save brand");
  await seen("Brand saved");
  await click("Categories");
  await expect(page.locator("h1")).toHaveText("Categories");
  await fill("Name", category);
  await click("Save category");
  await seen("Category saved.");
  await fill("Name", child);
  await label("Parent category").selectOption({ label: category });
  await click("Add attribute");
  await fill("Attribute name", "Power");
  await page.getByRole("combobox", { name: "Type" }).selectOption("number");
  await fill("Unit", "W");
  await label("required").check();
  await click("Save category");
  await seen("Category saved.");
  await click("Products");
  await expect(page.locator("h1")).toHaveText("Products");
  await fill("Name", name);
  await fill("SKU", sku);
  await label("Category").selectOption({ label: category + " / " + child });
  await page
    .getByRole("combobox", { name: "Brand" })
    .selectOption({ label: brand });
  await fill("Power (W)", "12");
  await fill("Description", "Adjustable brass lamp");
  await fill("Price (₹)", "1200");
  await fill("Internal cost", "450");
  await label("Product images").setInputFiles([
    file("lamp"),
    file("collection"),
  ]);
  await expect(page.locator(".upload img")).toHaveCount(2);
  await page.getByPlaceholder(/Size: S/).fill("Finish: Moss, Sand");
  await click("Generate variants");
  await label("Variant stock").first().fill("4");
  await label("Variant stock").last().fill("3");
  await label("Variant price").last().fill("1450");
  await page
    .getByRole("combobox", { name: "Variant image" })
    .last()
    .selectOption({ index: 1 });
  await page
    .getByRole("combobox", { name: "Publication" })
    .selectOption("DRAFT");
  await click("Preview product");
  await shot("editor");
  await click("Save product");
  await seen("Inventory saved.");
  const publicRows = async () =>
    page.evaluate(async () => await (await fetch("/api/products")).json());
  expect((await publicRows()).some((x) => x.name === name)).toBeFalsy();
  await page.locator(".inventoryRow").filter({ hasText: name }).click();
  await page
    .getByRole("combobox", { name: "Publication" })
    .selectOption("PUBLISHED");
  await click("Save product");
  await seen("Inventory saved.");
  const items = (await publicRows()).filter((x) => x.name === name);
  expect(items.length).toBe(3);
  expect(items.some((x) => "cost" in x)).toBe(false);
  await click("Inventory");
  await label("Adjust " + sku + "-2").check();
  await fill("Change per SKU", "2");
  await fill("Reason", "Receiving " + suffix);
  await click("Adjust 1 selected");
  await seen("Stock adjusted");
  await seen("Receiving " + suffix);
  await click("Settings");
  await fill("Support information", "Support desk " + suffix);
  await click("Save settings");
  await seen("Settings saved");
  await click("Media Library");
  await page.locator("input[multiple]").setInputFiles(file("cup"));
  await seen("Library updated");
  await click("List view");
  await click("Sign out");
  await link("Sign in");
  await page.getByRole("button", { name: /New here/ }).click();
  await fill("Email", email);
  await fill("Password", randomUUID());
  await click("Create account");
  await page
    .locator("article")
    .filter({ hasText: name })
    .getByText("Choose options")
    .click();
  await page
    .getByRole("combobox", { name: "Variant" })
    .selectOption({ index: 1 });
  await seen("₹1,450");
  await expect(page.getByRole("combobox")).toContainText("5 available");
  await click("Add to bag");
  await link("Bag 1");
  await expect(page.locator(".cartline")).toContainText("Finish: Sand");
  await click("Create order");
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await seen("Paid");
  const order = await page.locator("h1").innerText();
  await link("← Order history");
  await page.getByText(order, { exact: true }).click();
  await expect(page.locator(".orderrow").first()).toContainText("Finish: Sand");
  await page.goto("/#/admin");
  await seen("Administrator access required.");
  await page.goto("/#/");
  await click("Sign out");
  await link("Sign in");
  await login();
  await click("Orders");
  await page
    .getByRole("button", { name: order.replace("Order ", ""), exact: true })
    .click();
  for (const state of ["processing", "shipped", "delivered"]) {
    await click("Mark " + state);
    await expect(page.locator(".tag").last()).toHaveText(state);
  }
  await shot("fulfillment");
  await click("Customers");
  await click(email);
  await seen("₹1,450");
  await click("Analytics");
  await expect(page.locator(".kpis")).toContainText("₹");
  const download = page.waitForEvent("download");
  await button("Export CSV").first().click();
  expect((await download).suggestedFilename()).toBe("sales.csv");
  await click("Activity Logs");
  await seen("Receiving " + suffix);
  expect(errors).toEqual([]);
});
test("CSV validation, archive, restore, guarded deletion and media reuse", async ({
  page,
}) => {
  const id = randomUUID().slice(0, 6),
    title = "Import " + id;
  const label = (name) => page.getByLabel(name, { exact: true }),
    click = (name) => page.getByRole("button", { name, exact: true }).click();
  page.on("dialog", (d) => d.accept());
  await page.goto("/#/account");
  await label("Email").fill("ci-admin@example.invalid");
  await label("Password").fill(process.env.CI_ADMIN_PASSWORD);
  await click("Sign in");
  await page.getByRole("link", { name: "Inventory" }).click();
  await page.getByText("Import or export CSV").click();
  const category = await page.evaluate(
    async () => (await (await fetch("/api/products")).json())[0].categoryId,
  );
  const content =
    "name,sku,description,categoryId,price,stock,imageKey\n" +
    title +
    ",SKU-" +
    id +
    ",sample," +
    category +
    ",120,2,cup\nbad,invalid,sample,1,-12,2,cup";
  await page
    .locator('input[accept=".csv"]')
    .setInputFiles({
      name: "sample.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content),
    });
  await expect(page.getByText(/1 imported.*Row 3/)).toBeVisible();
  const row = page.locator(".inventoryRow").filter({ hasText: title });
  await expect(row).toContainText("DRAFT");
  await row.click();
  await page.getByText("Choose from media library").click();
  const reuse = page.locator("form details button:enabled").first();
  await reuse.click();
  await expect(page.locator(".upload img")).toHaveCount(2);
  await click("Save product");
  await expect(page.getByText("Inventory saved.")).toBeVisible();
  for (const action of ["ARCHIVED", "DRAFT", "ARCHIVED", "DELETE"]) {
    await label("Select " + title).check();
    await label("Bulk action").selectOption(action);
    await click("Apply selected");
    if (action === "DELETE") await expect(row).toHaveCount(0);
    else await expect(row).toContainText(action);
  }
  const download = page.waitForEvent("download");
  await click("Export products");
  expect((await download).suggestedFilename()).toBe("products.csv");
});
