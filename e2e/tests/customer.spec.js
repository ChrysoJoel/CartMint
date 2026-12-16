const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { notebook, price, count, categories } = require('../catalog');

// Login payloads, cookies and CSRF tokens must not enter uploaded traces.
test.use({ trace: 'off' });

test.beforeEach(async ({ context, page, baseURL }) => {
  if (!process.env.CI_ADMIN_PASSWORD || baseURL !== 'http://127.0.0.1:8080') {
    throw new Error('Run authenticated tests through ci/stack.sh test');
  }
  await context.route('**/*', route => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    const adminEdit = req.method() === 'PUT' && /^\/api\/admin\/products\/\d+$/.test(pathname);
    const write = req.method() === 'POST' &&
      /^\/api\/(register|login|logout|demo|orders|orders\/\d+\/payments|admin\/products)$/.test(pathname);
    return origin === baseURL && (req.method() === 'GET' || write || adminEdit)
      ? route.continue() : route.abort();
  });
  await page.goto('/');
  await expect(page.locator('article')).toHaveCount(count);
});

async function accountForm(page, email, password, signup = false) {
  await page.getByRole('link', { name: 'Sign in' }).click();
  if (signup) await page.getByRole('button', { name: /New here/ }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: signup ? 'Create account' : 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

test('register, log out and sign back in', async ({ page }) => {
  const email = randomUUID() + '@example.invalid';
  const password = randomUUID();
  await accountForm(page, email, password, true);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await accountForm(page, email, password);
  await page.getByRole('link', { name: 'Orders' }).click();
  await expect(page.getByText(/No orders yet/)).toBeVisible();
});

for (const retry of [false, true]) {
  test(retry ? 'simulated failure and retry' : 'checkout and paid order history', async ({ page }) => {
    await page.locator('article').filter({ hasText: notebook }).getByRole('button').click();
    await page.getByRole('link', { name: 'Bag 1' }).click();
    await page.getByRole('button', { name: 'Continue to checkout' }).click();
    await page.getByRole('button', { name: 'Try demo' }).click();
    await page.getByRole('button', { name: 'Create order' }).click();
    await expect(page.getByText('Awaiting payment')).toBeVisible();
    const total = page.locator('.orderrow').filter({ has: page.getByText('Total', { exact: true }) });
    await expect(total.locator('strong')).toHaveText(['Total', `₹${price}`]);
    const order = await page.getByRole('heading', { name: /^Order #/ }).innerText();
    if (retry) {
      await page.getByRole('button', { name: 'Simulate failure' }).click();
      await expect(page.getByText('Payment failed', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: /Retry payment/ }).click();
    } else {
      await page.getByRole('button', { name: /^Pay ₹/ }).click();
    }
    await expect(page.locator('.state')).toHaveText('Paid');
    await page.getByRole('link', { name: /Order history/ }).click();
    const row = page.getByRole('link').filter({ hasText: order });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Paid');
    await row.click();
    await expect(page.locator('.state')).toHaveText('Paid');
    await expect(page.getByRole('heading', { name: 'Simulated payment' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Bag 0' })).toBeVisible();
  });
}

test('customer cannot open inventory or submit admin operations', async ({ page }) => {
  await page.getByRole('button', { name: 'Try demo' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Inventory' })).toHaveCount(0);
  await page.goto('/#/admin');
  await expect(page.getByText('Administrator access required.')).toBeVisible();
  const status = await page.evaluate(async () => {
    const { csrf } = await (await fetch('/api/session')).json();
    return (await fetch('/api/admin/products', {
      method: 'POST', headers: { 'X-CSRF-TOKEN': csrf, 'Content-Type': 'application/json' },
      body: '{}',
    })).status;
  });
  expect(status).toBe(403);
});

test('administrator can edit isolated inventory', async ({ page, isMobile }) => {
  await accountForm(page, 'ci-admin@example.invalid', process.env.CI_ADMIN_PASSWORD);
  await page.getByRole('link', { name: 'Inventory' }).click();
  await expect(page.locator('.inventoryRow')).toHaveCount(count);
  // Use different products per worker so neither conflicts with simulated orders.
  const product = categories.Workspace[isMobile ? 1 : 0];
  const row = page.locator('.inventoryRow').filter({ hasText: product });
  await row.click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(product);
  const stock = page.getByLabel('Stock', { exact: true });
  const next = Number(await stock.inputValue()) + 1;
  await stock.fill(String(next));
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.getByText('Inventory saved.')).toBeVisible();
  await expect(row).toContainText(next + ' in stock');
});
