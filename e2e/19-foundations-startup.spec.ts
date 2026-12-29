import { expect, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

const captureDir = process.env.LOT_CAPTURE_DIR;

for (const width of [320, 390, 768, 1440]) {
  test('keeps shared controls and match tabs usable at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/login');
    const email = page.getByRole('textbox', { name: 'Correo o nombre de usuario', exact: true });
    await expect(email).toBeVisible();
    for (const control of [email, page.getByLabel('Contraseña', { exact: true }),
      page.getByRole('button', { name: /mostrar contrasena/i }),
      page.getByRole('button', { name: 'Iniciar sesión' })]) {
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await expect(email).toHaveCSS('transition-duration', '0s');
    const boundaryContrast = await email.evaluate(element => {
      const style = getComputedStyle(element);
      const luminance = (color: string) => color.match(/\d+/g)!.slice(0, 3)
        .map(value => Number(value) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      return (luminance(style.borderTopColor) + 0.05) / (luminance(style.backgroundColor) + 0.05);
    });
    expect(boundaryContrast).toBeGreaterThanOrEqual(3);
    await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute('content', /user-scalable=no|maximum-scale/);

    await installH0H3Fixture(page, 'data');
    await page.goto('/matches');
    const tabs = page.getByRole('tablist', { name: 'Vista de partidos' });
    const upcoming = tabs.getByRole('tab', { name: 'Agenda' });
    const history = tabs.getByRole('tab', { name: 'Historial' });
    for (const tab of [upcoming, history]) {
      await expect(tab).toBeVisible();
      const box = (await tab.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await upcoming.focus();
    await page.keyboard.press('ArrowRight');
    await expect(history).toBeFocused();
    await expect(history).toHaveCSS('outline-style', 'solid');
    await expect(history).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => page.evaluate(async () => {
      const content = document.querySelector('app-matches-hub-page ion-content');
      const scroll = await (content as HTMLIonContentElement).getScrollElement();
      return scroll.scrollWidth - scroll.clientWidth;
    })).toBeLessThanOrEqual(0);

    if (captureDir && [390, 1440].includes(width)) {
      await upcoming.click();
      await upcoming.blur();
      await page.screenshot({ path: captureDir + '/partidos-' + width + '-despues.png' });
    }
  });
}

for (const width of [390, 1440]) {
  test('describes a slow server without simulated progress at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/athletes/ath-h3', async route => {
      await pending;
      await route.fulfill({ json: { atletaUuid: 'ath-h3', email: 'h3@atleta.test', nombre: 'Ana Torres' } });
    });
    await page.goto('/home');
    try {
      await expect(page.getByRole('status')).toContainText('conectándonos al servidor');
      await expect(page.getByRole('img', { name: 'Atleta' })).toBeVisible();
      if (captureDir) await page.screenshot({ path: captureDir + '/arranque-' + width + '-despues.png' });
    } finally {
      release();
    }
    await expect(page.getByRole('heading', { name: 'Inicio competitivo' })).toBeVisible();
  });
}

test('recovers from a stalled startup after retry', async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/app-config.json', async route => {
    attempts++;
    if (attempts === 1) {
      await pending;
      await route.abort().catch(() => undefined);
      return;
    }
    await route.fulfill({ json: {
      apiBaseUrl: 'http://127.0.0.1:8080/api/v1', storagePrefix: 'atleta.dev',
      environmentName: 'test',
    } });
  });
  await page.goto('/home');
  try {
    await expect.poll(() => attempts).toBe(1);
    await page.clock.fastForward(10_001);
    await expect(page.getByText('No pudimos abrir Atleta')).toBeVisible();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(page).toHaveURL(/\/login\?next=%2Fhome$/);
    expect(attempts).toBe(2);
  } finally {
    release();
  }
});


test('uses the existing profile recovery after a temporary API failure', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  let requests = 0;
  await page.route('**/api/v1/player-profiles/ath-h3', route => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { atletaUuid: 'ath-h3', alias: 'Ana' } });
  });
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'No pudimos validar tu perfil' })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio competitivo' })).toBeVisible();
  await expect(page).toHaveURL(/\/home$/);
});

test('does not start against a bundled backend when runtime configuration is unavailable', async ({ page }) => {
  let attempts = 0;
  let apiRequests = 0;
  await page.route('**/api/v1/**', route => {
    apiRequests++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.route('**/assets/app-config.json', route => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: {
          apiBaseUrl: 'http://127.0.0.1:8080/api/v1',
          storagePrefix: 'atleta.dev',
          environmentName: 'test',
        } });
  });
  await page.goto('/home');
  await expect(page.getByText('No pudimos abrir Atleta')).toBeVisible();
  expect(apiRequests).toBe(0);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  expect(attempts).toBe(2);
});
