const { test, expect } = require('@playwright/test');

const { categories, notebook, price, count } = require('../catalog');

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.route('**/*', route => {
    const req = route.request();
    if (new URL(req.url()).origin !== baseURL || req.method() !== 'GET') {
      return route.abort();
    }
    return route.continue();
  });
  const response = await page.goto('/');
  expect(response.status()).toBe(200);
  await expect(page.locator('article')).toHaveCount(count);
});

test('homepage, seeded products and images', async ({ page }) => {
  await expect(page).toHaveTitle(/CartMint/);
  await expect(page.locator('h1')).toContainText('Everyday');
  for (const name of Object.values(categories).flat()) {
    const card = page.getByRole('article').filter({ hasText: name });
    await expect(card.locator('strong')).toHaveText(/^₹[\d,]+$/);
    await expect(card.getByRole('img', { name, exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: /Add to bag/ })).toBeEnabled();
  }
  await expect.poll(() => page.locator('img').evaluateAll(images =>
    images.filter(i => i.complete && i.naturalWidth > 0).length)).toBe(count + 1);
});

test('search and categories combine and reset', async ({ page }) => {
  const titles = page.locator('article h3');
  const search = page.getByLabel('Search products');
  for (const [category, names] of Object.entries(categories)) {
    await page.getByRole('button', { name: category, exact: true }).click();
    await expect(titles).toHaveText(names);
  }
  await search.fill('  TOTE ');
  await expect(titles).toHaveText(['Studio Carry Tote']);
  await search.fill('lamp');
  await expect(page.getByText('No products match your search.')).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(titles).toHaveText(['Arc Desk Lamp']);
  await search.clear();
  await expect(titles).toHaveCount(count);
});

test('account, shop and empty bag navigation', async ({ page }) => {
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/#\/account$/);
  await expect(page.getByText('Welcome back')).toBeVisible();
  await page.getByRole('link', { name: 'Shop', exact: true }).click();
  await expect(page.getByLabel('Search products')).toBeVisible();
  await page.getByRole('link', { name: 'Bag 0' }).click();
  await expect(page).toHaveURL(/#\/cart$/);
  await page.getByRole('link', { name: /Explore the collection/ }).click();
  await expect(page.locator('article')).toHaveCount(count);
});

test('guest bag persists, recalculates and empties', async ({ page }) => {
  await page.locator('article').filter({ hasText: notebook }).getByRole('button').click();
  await page.getByRole('link', { name: 'Bag 1' }).click();
  await expect(page.getByText(`Subtotal ₹${price}`)).toBeVisible();
  await page.getByLabel(`Increase ${notebook}`).click();
  await page.reload();
  await expect(page.getByText(`Subtotal ₹${price * 2}`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bag 2' })).toBeVisible();
  const minus = page.getByLabel(`Decrease ${notebook}`);
  await minus.click();
  await expect(page.getByText(`Subtotal ₹${price}`)).toBeVisible();
  await minus.click();
  await expect(page.getByText('Your bag is empty.')).toBeVisible();
});

test('grid reflows without horizontal overflow', async ({ page, isMobile }) => {
  for (const width of isMobile ? [390, 361, 320] : [1440, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      columns: new Set([...document.querySelectorAll('article')].map(a => a.offsetLeft)).size,
    }));
    expect(layout).toEqual({ width, columns: isMobile ? 2 : 3 });
    await expect(page.getByLabel('Search products')).toBeVisible();
  }
});
