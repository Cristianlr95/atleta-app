import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { installSquad } from './helpers/team-squad-fixture';

for (const width of [390, 1440]) {
  test(`plantel distingue goles del equipo, totales, cero y ausencia a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installSquad(page);
    await page.route('**/api/v1/teams/10/members/active', route => route.fulfill({ json: [
      { playerUuid: 'ath-h3', alias: 'Ana', rol: 'CAPITAN', primaryPositionName: 'Delantero', teamMatches: 1, teamGoals: 2, totalGoals: 12, teamAssists: 0, totalAssists: 5 },
      { playerUuid: 'leo', alias: 'Leo', rol: 'JUGADOR', primaryPositionName: 'Mediocampo', teamGoals: 0, totalGoals: 0 },
      { playerUuid: 'new', alias: 'Camila', rol: 'JUGADOR', primaryPositionName: null },
    ] }));
    await page.route('**/api/v1/teams/10/external-record', route => route.fulfill({
      json: { teamId: 10, matchesPlayed: 4, wins: 2, draws: 1, losses: 1, points: 7 },
    }));
    await page.goto('/teams/10');
    await expect(page.locator('.team-stats dd')).toHaveText(['4', '2', '1', '1', '7']);
    const ana = page.locator('.team-member').filter({ hasText: 'Ana' });
    const leo = page.locator('.team-member').filter({ hasText: 'Leo' });
    const camila = page.locator('.team-member').filter({ hasText: 'Camila' });
    await expect(ana.locator('td').nth(3)).toHaveText('1');
    await expect(ana.locator('td').nth(4)).toHaveText('2');
    await expect(ana.locator('td').nth(5)).toHaveText('12');
    await expect(ana.locator('td').nth(6)).toHaveText('0');
    await expect(ana.locator('td').nth(7)).toHaveText('5');
    await expect(leo.locator('td').nth(4)).toHaveText('0');
    await expect(leo.locator('td').nth(5)).toHaveText('0');
    await expect(camila.locator('td').nth(4)).toHaveText('Sin datos');
    await expect(camila.locator('td').nth(5)).toHaveText('Sin datos');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const directory = join(process.cwd(), 'docs/team-matches-2026-11-17');
    mkdirSync(directory, { recursive: true });
    await ana.getByRole('button', { name: 'Ver ficha de Ana' }).click();
    await expect(page.getByRole('dialog', { name: 'Ficha del jugador' })).toBeVisible();
    const dialog = page.locator('ion-modal.player-modal');
    await expect(dialog.locator('dl.player-dialog__details > div').filter({ hasText: 'PJ con el equipo' })).toHaveText('PJ con el equipo1');
    await expect(dialog.locator('dl.player-dialog__details > div').filter({ hasText: 'Goles con el equipo' })).toHaveText('Goles con el equipo2');
    await expect(dialog.locator('dl.player-dialog__details > div').filter({ hasText: 'Goles totales' })).toHaveText('Goles totales12');
    await expect(dialog.locator('dl.player-dialog__details > div').filter({ hasText: 'Asistencias con el equipo' })).toHaveText('Asistencias con el equipo0');
    await expect(dialog.locator('dl.player-dialog__details > div').filter({ hasText: 'Asistencias totales' })).toHaveText('Asistencias totales5');
    await page.screenshot({ path: join(directory, `goles-modal-${width}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(ana.getByRole('button')).toBeFocused();
    await page.screenshot({ path: join(directory, `goles-plantel-${width}.png`), animations: 'disabled' });
  });
}
