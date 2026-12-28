import { expect, Page, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installSquad } from './helpers/team-squad-fixture';

async function capture(page: Page, state: string, width: number) {
  const directory = join(process.cwd(), 'docs/profile-visible-radar-2026-11-16/team-states');
  mkdirSync(directory, { recursive: true });
  const name = `${state}-${width}`;
  if (await page.getByRole('dialog').count() === 0) await expect(page.getByRole('navigation', { name: 'Navegación inferior' })).toHaveCount(1);
  await page.screenshot({ path: join(directory, `${name}.png`), animations: 'disabled' });
  writeFileSync(join(directory, `${name}.json`), JSON.stringify({
    route: new URL(page.url()).pathname, viewport: page.viewportSize(), state,
    environment: 'local, API simulada, sesión de prueba, sin demo',
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceChanges: execFileSync('git', ['diff', 'HEAD', '--name-only', '--', 'src'], { encoding: 'utf8' }).trim(),
  }, null, 2));
}

for (const width of [390, 1440]) {
  test(`fichas del plantel, datos reales y teclado a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installSquad(page);
    const runtimeErrors: string[] = [];
    page.on('pageerror', error => runtimeErrors.push(error.message));
    await page.goto('/home');
    await page.getByRole('button', { name: 'Ver integrantes de Atleta Prueba FC' }).click();
    await expect(page).toHaveURL(/\/teams\/10$/);
    await expect(page.locator('.team-member')).toHaveCount(3);
    await expect(page.getByText('Ver promedios por posición', { exact: true })).toHaveCount(0);
    const ana = page.locator('.team-member').filter({ hasText: 'Ana' });
    const leo = page.locator('.team-member').filter({ hasText: 'Leo' });
    const camila = page.locator('.team-member').filter({ hasText: 'Camila' });
    await expect(page.locator('.team-overall')).toContainText('34.1');
    await expect(page.locator('.team-overall')).toContainText('2 de 3 jugadores valorados');
    await expect(leo.locator('.team-member__ovr')).toHaveText('0');
    await expect(camila.locator('.team-member__ovr')).toHaveText('S/V');
    await expect(camila.locator('.team-member__ovr')).toHaveAttribute('aria-label', 'OVR sin valoración');
    await expect(camila).toContainText('Sin posición');
    await expect(ana).toContainText('Sin datos');
    await capture(page, 'plantel-list', width);
    const scrollRegion = page.getByRole('region', { name: 'Lista de jugadores' });
    if (width === 390) {
      await expect.poll(() => scrollRegion.evaluate(el =>
        el.scrollWidth <= el.clientWidth + 1
      )).toBe(true);
      await expect.poll(() => ana.evaluate(el =>
        getComputedStyle(el).display
      )).toBe('grid');
      await expect(ana.locator('.team-member__ovr')).toBeVisible();
      await expect(ana.locator('[data-label="PJ equipo"]')).toBeHidden();
      await expect(ana.locator('[data-label="Asistencias totales"]')).toBeHidden();
    }
    const trigger = ana.getByRole('button', { name: 'Ver ficha de Ana' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Ficha del jugador' })).toBeVisible();
    const dialog = page.locator('ion-modal.player-modal');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /^Ana(?:$| )/ })).toBeVisible();
    await expect(dialog.locator('.player-dialog__ovr')).toHaveText('OVR68.1');
    await expect(dialog.locator('.player-dialog__details')).toContainText('PJ con el equipo');
    await expect(dialog.locator('.player-dialog__details')).toContainText('Asistencias totales');
    await expect(dialog.locator('.player-dialog__ratings')).toContainText('Mediocampo0');
    await expect(dialog.locator('.player-dialog__ratings')).toContainText('DefensaSin valoración');
    const valuesBox = await dialog.locator('.player-dialog__ratings').boundingBox();
    expect(valuesBox!.width).toBeLessThanOrEqual(1);
    expect(valuesBox!.height).toBeLessThanOrEqual(1);
    await expect(page).toHaveURL(/\/teams\/10$/);
    const ovrBox = await dialog.locator('.player-dialog__ovr').boundingBox();
    const chart = dialog.getByRole('img', { name: 'Rendimiento de Ana' });
    const chartBox = await chart.boundingBox();
    expect(ovrBox!.x + ovrBox!.width).toBeLessThanOrEqual(chartBox!.x + 2);
    expect(Math.abs((ovrBox!.y + ovrBox!.height / 2) - (chartBox!.y + chartBox!.height / 2))).toBeLessThan(100);
    const fontSize = await dialog.locator('.metallic-role-hexagon__label').first().evaluate(el => {
      const svg = el.closest('svg')!;
      return parseFloat(getComputedStyle(el).fontSize) * svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    });
    expect(fontSize).toBeGreaterThanOrEqual(11);
    const close = dialog.getByRole('button', { name: 'Cerrar ficha' });
    await close.focus();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await capture(page, 'player-modal', width);
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(/\/teams\/10$/);
    await leo.getByRole('button', { name: 'Ver ficha de Leo' }).click();
    await expect(dialog.locator('.player-dialog__ovr')).toHaveText('OVR0');
    await dialog.getByRole('button', { name: 'Cerrar ficha' }).click();
    await expect(dialog).not.toBeVisible();
    await camila.getByRole('button', { name: 'Ver ficha de Camila' }).click();
    await expect(dialog.locator('.player-dialog__ovr')).toHaveText('OVRSin valoración');
    await expect(dialog.getByRole('img')).toHaveCount(0);
    await capture(page, 'unrated-modal', width);
    await dialog.getByRole('button', { name: 'Cerrar ficha' }).click();
    await expect(dialog).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(runtimeErrors).toEqual([]);
  });

  test(`plantel carga, vacío y 500 con reintento a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installSquad(page);
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/teams/10/members/active', async route => { await waiting; await route.fulfill({ json: [] }); });
    await page.goto('/teams/10');
    await expect(page.getByRole('status').filter({ hasText: 'Cargando equipo...' })).toBeVisible();
    await capture(page, 'plantel-loading', width);
    release();
    await expect(page.getByText('No hay integrantes activos.', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Atleta Prueba FC', exact: true })).toBeVisible();
    await capture(page, 'plantel-empty', width);
    const endpoint = '**/api/v1/teams/10';
    await page.route(endpoint, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/teams/10');
    await expect(page.getByRole('alert')).toContainText('No pudimos cargar el equipo.');
    await capture(page, 'plantel-error', width);
    await page.unroute(endpoint);
    // Restore just the team response; member loading is already released.
    await page.route(endpoint, route => route.fulfill({ json: { id: 10, nombre: 'Atleta Prueba FC' } }));
    await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('No hay integrantes activos.', { exact: true })).toBeVisible();
    await capture(page, 'plantel-recovered', width);
  });

  test(`valoración fallida conserva el jugador y permite reintentar a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installSquad(page);
    const endpoint = '**/api/v1/ratings/player/ath-h3/overall';
    await page.route(endpoint, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/teams/10');
    const ana = page.locator('.team-member').filter({ hasText: 'Ana' });
    await expect(ana.getByRole('alert')).toContainText('No pudimos cargar las valoraciones.');
    await expect(ana.locator('.team-member__ovr')).toContainText('N/D');
    await expect(ana.locator('.team-member__ovr')).toHaveAttribute('aria-label', 'OVR no disponible');
    await expect(page.locator('.team-member')).toHaveCount(3);
    await capture(page, 'rating-error', width);
    await page.unroute(endpoint);
    await ana.getByRole('button', { name: 'Reintentar valoraciones de Ana' }).click();
    await expect(ana.getByRole('alert')).toHaveCount(0);
    await expect(ana.locator('.team-member__ovr')).toHaveText('68.1');
    await capture(page, 'rating-recovered', width);
  });
}

test('DS-04C plantel compacto conserva detalle a 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installSquad(page);
  await page.goto('/teams/10');
  const rows = page.locator('.team-member');
  await expect(rows).toHaveCount(3);
  const ana = rows.filter({ hasText: 'Ana' });
  await expect(ana.locator('.team-player-summary')).toBeVisible();
  await expect(ana.locator('[data-label="PJ equipo"]')).toBeHidden();
  const leo = rows.filter({ hasText: 'Leo' });
  await expect(leo.locator('.team-member__ovr')).toHaveText('0');
  expect((await leo.boundingBox())!.height).toBeLessThanOrEqual(100);
  await ana.getByRole('button', { name: 'Ver ficha de Ana' }).click();
  await expect(page.getByRole('dialog', { name: 'Ficha del jugador' })).toBeVisible();
  const dialog = page.locator('ion-modal.player-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /^Ana(?:$| )/ })).toBeVisible();
  await expect(dialog.locator('.player-dialog__details').getByText('Goles con el equipo', { exact: true })).toBeVisible();
  await expect(dialog.locator('.player-dialog__details').getByText('Asistencias totales', { exact: true })).toBeVisible();
});

test('DS-04D Tactical Hub filters roster without altering collective values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installSquad(page);
  await page.goto('/teams/10');
  const rows = page.locator('.team-member');
  await expect(rows).toHaveCount(3);
  const toggle = page.locator('.team-performance-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#team-performance-detail')).toBeHidden();
  await expect(page.locator('.team-radar-preview svg')).toBeVisible();
  await expect(toggle).toContainText('34.1');
  await toggle.click();
  await expect(page.locator('#team-performance-detail')).toBeVisible();
  await expect(page.locator('.team-performance-values')).toContainText('Sin valoración');
  await expect(page.locator('.team-radar-preview')).toHaveCount(0);
  await expect(page.locator('#team-performance-detail svg')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#team-performance-detail')).toBeHidden();
  await expect(page.locator('.team-radar-preview svg')).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Buscar integrante' });
  await search.fill('ÁNA');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ana');
  await expect(toggle).toContainText('34.1');
  await search.fill('');
  const position = page.getByRole('combobox', { name: 'Posición', exact: true });
  await expect(position).toBeVisible();
  await position.selectOption('Mediocampo');
  await expect(position).toHaveValue('Mediocampo');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Leo');
  await search.fill('no existe');
  await expect(page.getByText('No se encontraron integrantes.')).toBeVisible();
  await expect(toggle).toContainText('2 de 3 jugadores valorados');
  await page.getByRole('button', { name: 'Opciones del equipo' }).click();
  await expect(page.getByRole('button', { name: 'Editar nombre' })).toBeVisible();
  await page.getByRole('button', { name: 'Opciones del equipo' }).click();
  await expect(page.getByRole('button', { name: 'Editar nombre' })).toBeHidden();
});
