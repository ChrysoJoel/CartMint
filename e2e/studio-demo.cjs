// Explicit loopback-only fixture for the disposable acceptance stack.
const { chromium, expect } = require("@playwright/test");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      baseURL: "http://127.0.0.1:8091",
      viewport: { width: 1440, height: 940 },
    });
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 250));
    });
    await page.goto("/#/account");
    await page
      .getByLabel("Email", { exact: true })
      .fill("ci-admin@example.invalid");
    await page
      .getByLabel("Password", { exact: true })
      .fill(process.env.CI_ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Inventory", { exact: true }).waitFor();
    const api = page.request;
    const session = await (await api.get("/api/session")).json();
    const headers = { "X-CSRF-TOKEN": session.csrf };
    const rows = await (await api.get("/api/products")).json();
    let item = rows.find((x) => x.sku === "STUDIO-DEMO-01");
    if (!item) {
      await page.goto("/#/admin/media");
      await page.getByText("3D model library").click();
      const uploaded = page.waitForResponse(
        (r) =>
          r.url().endsWith("/admin/models") && r.request().method() === "POST",
      );
      await page
        .locator('input[accept=".glb,.gltf"]')
        .setInputFiles(path.resolve(__dirname, "../frontend/demo/Studio.glb"));
      const result = await uploaded;
      if (!result.ok()) throw Error((await result.text()).slice(0, 300));
      const { id: modelId } = await result.json();
      await page.locator("canvas").waitFor();
      await page.waitForTimeout(1800);
      await page.locator(".viewer").evaluate((x) => {
        x.style.width = "800px";
        x.closest(".stage").style.height = "700px";
        x.closest(".stage").style.width = "800px";
        x.querySelector(".viewtools").style.display = "none";
      });
      await page.waitForTimeout(1200);
      const buffer = await page.locator(".viewer").screenshot();
      const photo = await api.post("/api/admin/media", {
        headers,
        multipart: {
          file: { name: "studio.png", mimeType: "image/png", buffer },
        },
      });
      expect(photo.ok()).toBeTruthy();
      const imageKey = (await photo.json()).id;
      const cats = await (await api.get("/api/categories")).json();
      let category = cats.find((c) => c.name === "Headphones");
      if (!category) {
        const createdCategory = await api.post("/api/admin/categories", {
          headers,
          data: { name: "Headphones", enabled: true, definitions: [] },
        });
        expect(createdCategory.ok()).toBeTruthy();
        category = await createdCategory.json();
      }
      const data = {
        categoryId: category.id,
        sku: "STUDIO-DEMO-01",
        name: "Studio H1",
        description:
          "Over-ear headphones with a graphite finish and cushioned ear cups.",
        price: 12990,
        stock: 8,
        featured: true,
        gallery: [imageKey],
        imageKey,
        specs: {},
        modelId,
        studio: {
          hero: true,
          eyebrow: "The audio edit",
          headline: "Sound in focus",
          live: true,
          tint: true,
          angle: 0,
          zoom: 100,
        },
      };
      const created = await api.post("/api/admin/products", { headers, data });
      if (!created.ok()) throw Error((await created.text()).slice(0, 300));
      item = await created.json();
    }
    console.log("Demo product", item.id);
    await page.goto("/#/product/" + item.id + "?view=3d");
    await page.reload();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(1300);
    await page.getByRole("button", { name: "Reset camera" }).click();
    await page.waitForTimeout(1000);
    if (process.env.OUT)
      await page.screenshot({ path: process.env.OUT + "/viewer.png" });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
