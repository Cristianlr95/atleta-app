import { expect, Page, test, TestInfo } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

const publicPath = '**/api/v1/player-profiles/ath-h3/public';
const sample = {
  atletaUuid: 'ath-h3', alias: 'Ana Fernández', genero: 'FEMENINO', trustScore: 92,
  positions: [
    { id: 1, position: { id: 1, nombre: 'Delantero' }, prioridad: 1, xp: 120 },
    { id: 2, position: { id: 2, nombre: 'Mediocampo' }, prioridad: 2, xp: 0 },
    { id: 3, position: { id: 3, nombre: 'Defensa' }, prioridad: 3, xp: 0 },
  ],
  nombre: 'NOMBRE_PRIVADO_PRUEBA', email: 'privado@atleta.test', createdAt: '2025-01-01',
};

async function capture(page: Page, name: string, width: number, info: TestInfo, host: string) {
  const folder = process.env.DOT_INTELLIGENCE_CAPTURE_DIR ?? info.outputDir;
  mkdirSync(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(folder, name + '-' + width + '.png'), animations: 'disabled' });
  const dimensions = await page.locator(host + ' ion-content').evaluate(async (el: HTMLElement & { getScrollElement(): Promise<HTMLElement> }) => {
    const content = await el.getScrollElement();
    return { width: content.clientWidth, scrollWidth: content.scrollWidth, height: content.clientHeight, scrollHeight: content.scrollHeight };
  });
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  writeFileSync(join(folder, name + '-' + width + '.json'), JSON.stringify(dimensions));
}

for (const width of [320, 390, 768, 1440]) {
  test('Tactical Intelligence: indicadores, privacidad y responsive ' + width, async ({ page }, info) => {
    const runtimeErrors: string[] = [];
    page.on('pageerror', error => runtimeErrors.push(error.message));
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    await page.route(publicPath, route => route.fulfill({ json: sample }));
    await page.goto('/stats');
    await expect(page.getByRole('heading', { name: 'Tu rendimiento' })).toBeVisible();
    await expect(page.locator('.stats-role strong')).toHaveText([/79[.,]0/, /0[.,]0/]);
    await expect(page.locator('.metallic-stat__value')).toHaveText(['68.1', 'Ataque 79.0', '100%', '1']);
    const cards = page.getByRole('button', { name: /Ver descripción de/ });
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) {
      const dimensions = (await card.boundingBox())!;
      expect(dimensions.width).toBeGreaterThanOrEqual(48);
      expect(dimensions.height).toBeGreaterThanOrEqual(48);
    }
    await capture(page, 'stats-top', width, info, 'app-stats-page');
    const ovr = page.getByRole('button', { name: /Ver descripción de OVR actual/ });
    await ovr.focus();
    await expect(ovr).toBeFocused();
    expect(await ovr.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    const alert = page.getByRole('alertdialog');
    await expect(alert).toContainText('Promedio competitivo actual del jugador.');
    await page.getByRole('button', { name: 'Entendido' }).click();
    await expect(alert).toHaveCount(0);
    await page.locator('app-stats-page ion-content').evaluate(async (e: any) => {
      const content = await e.getScrollElement(); content.scrollTop = content.scrollHeight;
    });
    await capture(page, 'stats-bottom', width, info, 'app-stats-page');

    await page.goto('/players/ath-h3');
    await expect(page.getByRole('heading', { name: 'Ana Fernández', exact: true })).toBeVisible();
    await expect(page.locator('.detail-position')).toHaveCount(3);
    await expect(page.locator('.detail-position--primary')).toContainText('Prioridad 1');
    await expect(page.locator('.detail-facts__score')).toHaveText('92');
    const profile = page.locator('.detail-profile');
    await expect(profile).not.toContainText('privado@atleta.test');
    await expect(profile).not.toContainText('NOMBRE_PRIVADO_PRUEBA');
    await expect(profile).not.toContainText('120');
    await expect(profile).not.toContainText('2025-01-01');
    await capture(page, 'profile', width, info, 'app-public-player-detail-page');
    const profileWidth = await page.locator('.detail-sheet').evaluate(el => el.getBoundingClientRect().width);
    if (width >= 768) expect(profileWidth).toBeGreaterThanOrEqual(700);
    expect(runtimeErrors).toEqual([]);
  });
}

test('Tactical Intelligence: vacío, error, reintento y movimiento reducido', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const fixture = await installH0H3Fixture(page, 'loading');
  await page.goto('/stats');
  await expect(page.getByRole('status')).toContainText('Actualizando rendimiento...');
  expect(await page.locator('.stats-state__line').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  await capture(page, 'stats-loading', 390, info, 'app-stats-page');
  fixture.release();
  await expect(page.locator('.stats-role strong')).toHaveCount(2);

  fixture.setScenario('empty');
  await page.goto('/stats');
  await expect(page.getByText('Aún no hay ratings por rol para mostrar.')).toBeVisible();
  await expect(page.locator('.metallic-stat__value')).toHaveText(['--', '--', '--', '--']);
  await capture(page, 'stats-empty', 390, info, 'app-stats-page');

  fixture.setScenario('error');
  await page.goto('/stats');
  const alert = page.getByRole('alert').filter({ hasText: 'No se pudieron cargar las estadísticas.' });
  await expect(alert).toBeVisible();
  await expect(page.locator('.metallic-stat')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await retry.focus();
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await capture(page, 'stats-error', 390, info, 'app-stats-page');
  fixture.setScenario('data');
  await page.keyboard.press('Enter');
  await expect(page.locator('.stats-role strong')).toHaveCount(2);
  await expect(alert).toHaveCount(0);
});

test('Tactical Intelligence: perfil público vacío, no encontrado, fallo y recuperación', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installH0H3Fixture(page, 'data');
  let status = 404;
  let data: object = {};
  await page.route(publicPath, route => route.fulfill({ status, json: data }));
  await page.goto('/players/ath-h3');
  await expect(page.getByRole('alert')).toContainText('Jugador no encontrado');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  await capture(page, 'profile-not-found', 390, info, 'app-public-player-detail-page');
  status = 500;
  await page.goto('/players/ath-h3');
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar');
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible();
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await capture(page, 'profile-error', 390, info, 'app-public-player-detail-page');

  status = 200;
  data = { atletaUuid: 'ath-h3', alias: 'Sin datos', pictureUrl: '/test-image-404.png' };
  await page.route('**/test-image-404.png', route => route.fulfill({ status: 404, body: '' }));
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sin datos', exact: true })).toBeVisible();
  await expect(page.getByText('Sin posiciones publicadas.')).toBeVisible();
  await expect(page.locator('.detail-facts__score')).toHaveText('--');
  await expect(page.locator('.detail-avatar')).toHaveText('S');
  await expect(page.locator('.detail-avatar--photo')).toHaveCount(0);
  await capture(page, 'profile-empty', 390, info, 'app-public-player-detail-page');

  data = { atletaUuid: 'ath-h3', alias: 'Confianza cero', trustScore: 0 };
  await page.goto('/players/ath-h3');
  await expect(page.locator('.detail-facts__score')).toHaveText('0');
  await expect(page.getByText('Confianza sin datos publicados.')).toHaveCount(0);
});

test('Tactical Intelligence: texto ampliado 200% y alias extenso sin desborde', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await installH0H3Fixture(page, 'data');
  const alias = 'Alejandra Fernández Sepúlveda';
  await page.route(publicPath, route => route.fulfill({ json: { ...sample, alias } }));
  await page.goto('/players/ath-h3');
  await expect(page.getByRole('heading', { name: alias, exact: true })).toBeVisible();
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'));
  await expect(page.locator('.detail-position')).toHaveCount(3);
  expect(await page.locator('html').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(30);
  await capture(page, 'profile-text-200', 320, info, 'app-public-player-detail-page');
  expect(await page.locator('.detail-hero').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);

  await page.goto('/stats');
  await expect(page.locator('.metallic-stat__value')).toHaveText(['68.1', 'Ataque 79.0', '100%', '1']);
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'));
  const grid = page.locator('.metallic-stats');
  await expect.poll(() => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
  expect(await grid.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await capture(page, 'stats-text-200', 320, info, 'app-stats-page');
});
