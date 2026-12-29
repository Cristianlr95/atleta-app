import { expect, Page, test } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';

async function installCompetitiveFixture(page: Page): Promise<void> {
  await installSquad(page);
  await page.route(url => url.pathname.endsWith('/player-profiles/ath-h3'), route => route.fulfill({
    json: {
      atletaUuid: 'ath-h3', alias: 'Ana', nombre: 'Ana Torres', genero: 'FEMENINO', trustScore: 100,
      positions: [{ id: 1, prioridad: 1, xp: 120, position: { id: 1, nombre: 'Delantero' } }],
    },
  }));
  await page.route(url => url.pathname.endsWith('/ratings/leaderboard'), route => route.fulfill({
    json: {
      entries: [
        { playerProfileId: 'leo', alias: 'Leo', score: 73.3, matchesPlayed: 2, roleType: 'ATAQUE' },
        { playerProfileId: 'ath-h3', alias: 'Ana', score: 68.1, matchesPlayed: 1, roleType: 'ATAQUE' },
        { playerProfileId: 'camila', alias: 'Camila', score: 60.2, matchesPlayed: 1, roleType: 'DEFENSA' },
      ],
      position: { rank: 2, totalEligible: 3, score: 68.1, unrankedReason: null },
    },
  }));
}

test('Game Feel uses real fixture XP and preserves the fill with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installCompetitiveFixture(page);
  await page.goto('/home');
  await expect(page.locator('.home-level-chip')).toContainText('2');
  await expect(page.getByText('Nivel de posición 2', { exact: true })).toBeVisible();
  const bar = page.getByRole('progressbar', { name: 'Progreso hacia el siguiente nivel de posición' });
  await expect(bar).toHaveAttribute('aria-valuetext', '20 de 125 XP');
  await expect(page.getByText('105 XP para nivel 3')).toBeVisible();
  const fill = bar.locator('.home-xp__fill');
  await expect(fill).toHaveCSS('transition-duration', '0s');
  expect(await fill.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)).toBeCloseTo(.16);
  expect(await page.locator('.home-level-chip strong').evaluate(el => el.getAnimations().length)).toBe(0);
});

test('Game Feel podium reflects the selected ranking, never the filtered search results', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installCompetitiveFixture(page);
  await page.goto('/leaderboard');
  await expect(page.locator('.leaderboard-current')).toContainText('#2 de 3');
  const podium = page.getByRole('region', { name: 'Podio del ranking seleccionado' });
  await expect(podium.locator('[data-rank]')).toHaveCount(3);
  await expect(podium.locator('[data-rank="1"]')).toContainText('Leo');
  await expect(podium.locator('[data-rank="2"]')).toContainText('Ana');
  await expect(page.getByRole('searchbox', { name: 'Buscar jugador o posición' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Buscar jugador o posición' }).fill('Ana');
  await expect(podium).toHaveCount(0);
  await expect(page.locator('.leaderboard-current')).toContainText('#2 de 3');
});
