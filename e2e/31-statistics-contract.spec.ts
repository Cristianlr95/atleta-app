import { expect, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

for (const width of [320, 390, 1440]) {
  test(`estadísticas no confunde un error del historial con cero y permite reintentar a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    let historyFailed = true;
    await page.route('**/api/v1/ratings/player/ath-h3/history', route => historyFailed
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: [{
        id: 1, playerProfileId: 'ath-h3', roleType: 'ATAQUE', priorityLevel: 'PRINCIPAL', matchId: 64,
        newRating: 79, goalsScored: 0, assistsMade: 0, wasMvp: false, matchResult: 'GANADO',
        createdAt: '2026-11-15T20:00:00Z',
      }] }));
    await page.goto('/stats');
    await expect(page.getByRole('alert')).toContainText('No se pudieron cargar las estadísticas');
    await expect(page.getByText('Juega o cierra partidos', { exact: false })).toHaveCount(0);
    historyFailed = false;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('0 G+A', { exact: false })).toBeVisible();
    await expect(page.getByText('1V 0E 0D', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('estadísticas conserva el aporte real cuando el arquero rotativo agrega un ajuste de rating', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installH0H3Fixture(page, 'data');
  await page.route('**/api/v1/ratings/player/ath-h3/history', route => route.fulfill({ json: [
    {
      id: 2, playerProfileId: 'ath-h3', roleType: 'ARQUERO', priorityLevel: 'TERCIARIA', matchId: 64,
      newRating: 71, goalsScored: 0, assistsMade: 0, wasMvp: false, matchResult: 'GANADO',
      rotativeGoalkeeperMode: true, createdAt: '2026-11-15T20:01:00Z',
    },
    {
      id: 1, playerProfileId: 'ath-h3', roleType: 'ATAQUE', priorityLevel: 'PRINCIPAL', matchId: 64,
      newRating: 79, goalsScored: 2, assistsMade: 1, wasMvp: false, matchResult: 'GANADO',
      rotativeGoalkeeperMode: false, createdAt: '2026-11-15T20:00:00Z',
    },
  ] }));
  await page.goto('/stats');
  await expect(page.getByText('3 G+A', { exact: false })).toBeVisible();
  await expect(page.getByText('1V 0E 0D', { exact: false })).toBeVisible();
  await expect(page.getByText('2G 1A', { exact: false })).toBeVisible();
});
