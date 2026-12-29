import { expect, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

for (const width of [320, 390, 1440]) {
  test(`ranking muestra goles de trayectoria y posición a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    await page.route('**/api/v1/ratings/leaderboard**', route => route.fulfill({ json: [
      { playerProfileId: 'ath-h3', alias: 'Ana', score: 80, roleType: 'ATAQUE', matchesPlayed: 3, goalsScored: 5, goalsForRole: 0, assistsMade: 7, assistsForRole: 0, mvpCount: 2, mvpForRole: 1, recentResults: ['VICTORIA', 'EMPATE', 'DERROTA'], resultsForRole: ['EMPATE'] },
    ] }));
    await page.route('**/api/v1/teams/10/leaderboard', route => route.fulfill({ json: [
      { rank: 1, playerProfileId: 'ath-h3', alias: 'Ana', score: 80, matchesPlayed: 2, rated: true, goalsScored: 2, assistsMade: 3, mvpCount: 1, recentResults: ['EMPATE', 'VICTORIA'] },
    ] }));
    await page.goto('/leaderboard');
    await expect(page.locator('.leaderboard__goals').first()).toHaveText(/^Goles\s*5$/);
    await expect(page.locator('.leaderboard__assists').first()).toHaveText(/^Asistencias\s*7$/);
    const positionRanking = page.getByRole('group', { name: 'Clasificar por', exact: true })
      .getByRole('button', { name: 'Posición', exact: true });
    await positionRanking.click();
    await expect(positionRanking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Posición: la registrada para cada partido.')).toBeVisible();
    await expect(page.locator('.leaderboard__goals').first()).toContainText('Total: 5');
    await expect(page.locator('.leaderboard__goals').first()).toContainText('Posición: 0');
    await expect(page.locator('.leaderboard__assists').first()).toContainText('Total: 7 · Posición: 0');
    await expect(page.locator('.leaderboard__mvp').first()).toContainText('Total: 2');
    await expect(page.locator('.leaderboard__mvp').first()).toContainText('Posición: 1');
    const results = page.locator('.leaderboard__form').first();
    await expect(results).toContainText('Total:');
    await expect(results).toContainText('Posición:');
    await expect(results.locator('.leaderboard__result')).toHaveText(['G', 'E', 'P', 'E']);
    await expect(results.getByRole('group', { name: 'Últimos resultados de trayectoria, más reciente a la derecha' })).toBeVisible();
    await expect(results.getByRole('group', { name: 'Últimos resultados en la posición, más reciente a la derecha' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const table = page.getByRole('region', { name: 'Estadísticas de jugadores' });
    await expect(table.getByRole('button', { name: 'Ver perfil de Ana' })).toBeVisible();
    expect(await table.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('ranking-posicion.png'), animations: 'disabled' });
    await table.getByRole('button', { name: 'Ver perfil de Ana' }).click();
    await expect(page).toHaveURL(/\/players\/ath-h3$/);
    await expect(page.getByRole('heading', { name: 'Ana', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Volver' }).click();
    await expect(page).toHaveURL(/\/leaderboard$/);
    await expect(positionRanking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Ataque' })).toHaveAttribute('aria-pressed', 'true');
    const teamRanking = page.getByRole('group', { name: 'Mostrar', exact: true })
      .getByRole('button', { name: 'Mi equipo', exact: true });
    await teamRanking.click();
    await expect(teamRanking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.leaderboard__assists').first()).toHaveText(/^Asistencias\s*3$/);
    await expect(page.locator('.leaderboard__goals').first()).toHaveText(/^Goles\s*2$/);
    await expect(page.locator('.leaderboard__mvp').first()).toHaveText(/^MVP\s*1$/);
    await expect(page.locator('.leaderboard__form').first().locator('.leaderboard__result')).toHaveText(['E', 'G']);
    await expect(page.getByRole('group', { name: 'Últimos resultados del equipo, más reciente a la derecha' })).toBeVisible();
  });
}

for (const width of [390, 1440]) {
  test(`ranking sin membresia no inventa equipos a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    await page.route('**/api/v1/teams/by-player/*', route => route.fulfill({ json: [] }));
    await page.route('**/api/v1/ratings/leaderboard**', route => route.fulfill({ json: [] }));
    await page.goto('/leaderboard');
    await expect(page.getByText('Todavía no hay jugadores clasificados en el ranking global.', { exact: false })).toBeVisible();
    const teamRanking = page.getByRole('group', { name: 'Mostrar', exact: true })
      .getByRole('button', { name: 'Mi equipo', exact: true });
    await teamRanking.click();
    await expect(teamRanking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Todavía no perteneces a un equipo.', { exact: false })).toBeVisible();
    await expect(page.getByText('Atleta Dev FC', { exact: false })).toHaveCount(0);
    await expect(page.getByText('Datos de prueba', { exact: true })).toHaveCount(0);
    await expect(page.locator('.leaderboard-team-select')).toHaveCount(0);
    await expect(page.locator('.team-record')).toHaveCount(0);
    await page.getByRole('button', { name: 'Crear equipo', exact: true }).click();
    await expect(page).toHaveURL(/\/sessions\/create\/team$/);
    await expect(page.locator('app-team-creator')).toBeVisible();
  });

  test(`ranking distingue error de membresias y recuperacion a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installH0H3Fixture(page, 'data');
    let fails = true;
    await page.route('**/api/v1/teams/by-player/*', route => fails
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: [] }));
    await page.goto('/leaderboard');
    const teamRanking = page.getByRole('group', { name: 'Mostrar', exact: true })
      .getByRole('button', { name: 'Mi equipo', exact: true });
    await teamRanking.click();
    await expect(teamRanking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('alert')).toContainText('No se pudieron cargar tus equipos.');
    await expect(page.getByText('Atleta Dev FC', { exact: false })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Crear equipo', exact: true })).toHaveCount(0);
    fails = false;
    await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
    await expect(page.getByText('Todavía no perteneces a un equipo.', { exact: false })).toBeVisible();
  });
}
