import { expect, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

function match(id: number, rivalName: string, scheduled: string) {
  const player = { atletaUuid: 'ath-h3', alias: 'Ana' };
  const own = { id: 10, nombre: 'Atleta Prueba FC' };
  const rival = { id: id + 100, nombre: rivalName };
  return {
    id, modalidad: 'CINCO_VS_CINCO', matchType: 'FRIENDLY', estado: 'FINALIZADO',
    fechaHoraProgramada: scheduled, finalScoreLocal: 3, finalScoreAway: 2,
    mvpUser: player, clubChallengeStatus: 'ACCEPTED',
    matchTeams: [
      { id: 1, esLocal: true, goles: 3, team: own },
      { id: 2, esLocal: false, goles: 2, team: rival },
    ],
    players: [{ id: 1, confirmado: true, played: true, teamSide: 'LOCAL', player, team: own, position: { id: 1, nombre: 'Delantero' } }],
    events: [],
  };
}

for (const width of [320, 390]) {
  test(`QA8: MVP distinguible y rival real en historial a ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installH0H3Fixture(page, 'data');
    await page.route(url => /\/matches\/by-player(?:-or-creator)?\/ath-h3$/.test(url.pathname),
      route => route.fulfill({ json: [
        match(28, 'Atleta QA Visita', '2026-12-28T17:00:00'),
        match(27, 'Rival FC', '2026-12-20T17:00:00'),
      ] }));
    await page.goto('/home');
    const feed = page.locator('.home-feed');
    const awards = feed.locator('[data-variant="mvp"]');
    await expect(awards).toHaveCount(2);
    await expect(awards.nth(0)).toContainText('MVP · Partido #28 vs. Atleta QA Visita');
    await expect(awards.nth(1)).toContainText('MVP · Partido #27 vs. Rival FC');
    await awards.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('home-mvp.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Ver historial' }).click();
    await expect(page).toHaveURL(/\/matches\/history$/);
    const rows = page.locator('.match-history__entry');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('.match-history__opponent')).toHaveText('vs. Atleta QA Visita');
    await expect(rows.nth(1).locator('.match-history__opponent')).toHaveText('vs. Rival FC');
    await expect(rows.nth(0).locator('.match-history__score')).toHaveText('3 - 2');
    expect(await rows.first().evaluate(element => {
      const b = element.getBoundingClientRect();
      return b.left >= 0 && b.right <= window.innerWidth && element.scrollWidth <= element.clientWidth;
    })).toBe(true);
    await rows.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('history-rivals.png'), animations: 'disabled' });
  });
}
