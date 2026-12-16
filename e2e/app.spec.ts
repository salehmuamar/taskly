import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'Demo123!';

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(DEMO_EMAIL);
  await page.locator('input[type="password"]').fill(DEMO_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
}

test.describe('Authentication', () => {
  test('redirects unauthenticated users to login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('login page has a usable form', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('empty login does not sign in', async ({ page }) => {
    await page.goto('/login');
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('seeded demo account reaches the dashboard', async ({ page }) => {
    await login(page);
    await expect(page.locator('nav, [role="navigation"]').first()).toBeVisible();
  });
});

test.describe('Task flows (API-level E2E)', () => {
  test('creates a task, moves it, then removes it', async ({ page, request }) => {
    await login(page);
    const ctx: APIRequestContext = request;

    const projects = await ctx.get('/api/projects');
    expect(projects.ok()).toBeTruthy();
    const { data } = await projects.json();
    expect(Array.isArray(data)).toBeTruthy();
    expect(data.length).toBeGreaterThan(0);
    const projectId = data[0].id;

    const title = `E2E task ${Date.now()}`;
    const createdRes = await ctx.post('/api/tasks', {
      data: { projectId, title, priority: 'MEDIUM' },
    });
    expect(createdRes.status()).toBe(201);
    const created = (await createdRes.json()).data;
    expect(created.title).toBe(title);
    expect(created.status).toBe('TODO');

    const movedRes = await ctx.patch(`/api/tasks/${created.id}`, {
      data: { status: 'IN_PROGRESS' },
    });
    expect(movedRes.ok()).toBeTruthy();
    expect((await movedRes.json()).data.status).toBe('IN_PROGRESS');

    // The moved task is visible through the project view.
    const projectRes = await ctx.get(`/api/projects/${projectId}`);
    expect(projectRes.ok()).toBeTruthy();
    const project = (await projectRes.json()).data;
    expect(project.tasks.some((t: { id: string }) => t.id === created.id)).toBeTruthy();

    const deletedRes = await ctx.delete(`/api/tasks/${created.id}`);
    expect(deletedRes.ok()).toBeTruthy();
  });

  test('task creation rejects an empty title', async ({ page, request }) => {
    await login(page);
    const { data } = await (await request.get('/api/projects')).json();
    const res = await request.post('/api/tasks', {
      data: { projectId: data[0].id, title: '' },
    });
    expect(res.status()).toBe(422);
  });
});

test.describe('Attachment scoping', () => {
  test('requires authentication', async ({ request }) => {
    const res = await request.get('/api/attachments');
    expect(res.status()).toBe(401);
  });

  test('requires an explicit project or task scope', async ({ page, request }) => {
    await login(page);
    const res = await request.get('/api/attachments');
    expect(res.status()).toBe(400);
  });
});

test.describe('Health', () => {
  test('health endpoint returns OK', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.ok()).toBeTruthy();
  });
});
