import { expect, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

const hour = 3_600_000;
const athlete = { atletaUuid: 'ath-h3', alias: 'Ana' };
const byPlayer = '**/api/v1/matches/by-player-or-creator/ath-h3';
const invites = '**/api/v1/social/match-invites/ath-h3';

function match(id: number, name: string, scheduledAt: string) {
  return {
    id, modalidad: 'CINCO_VS_CINCO', matchType: 'INTERNAL', estado: 'CREADO', fechaHoraProgramada: scheduledAt,
    matchTeams: [{ id, esLocal: true, goles: 0, team: { id, nombre: name } }], players: [],
  };
}

test('agrupar partidos e invitaciones conserva una tarjeta por ID y abre cierre y MVP', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  const now = Date.now();
  const at = (offset: number) => new Date(now + offset * hour).toISOString();
  let inviteReads = 0;
  let matchReads = 0;
  const invited = match(65, 'Convocatoria', at(5));
  const closing = {
    ...match(66, 'En cierre', at(-4)), estado: 'INICIADO', closePending: true, startedAt: at(-2), creador: athlete,
  };
  const voting = { ...match(67, 'Con votación', at(-8)), estado: 'FINALIZADO', finalizedAt: at(-2), creador: athlete };
  const old = { ...match(68, 'Histórico', at(-9)), estado: 'FINALIZADO', finalizedAt: at(-5), finalScoreLocal: 0, finalScoreAway: 0 };
  const live = { ...match(69, 'En vivo', at(-1)), estado: 'INICIADO', startedAt: at(-1) };
  const confirmed = {
    ...match(70, 'Confirmado FC', at(6)),
    players: Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      confirmado: true,
      player: { atletaUuid: index === 0 ? athlete.atletaUuid : `ath-${index}`, alias: `Jugador ${index + 1}` },
    })),
  };
  await page.route(byPlayer, route => { matchReads++; return route.fulfill({ json: [invited, closing, voting, old, live, confirmed] }); });
  await page.route(invites, route => {
    inviteReads++;
    return route.fulfill({ json: [
      { id: 31, matchId: 65, type: 'MATCH_INVITE', status: 'PENDIENTE', targetUuid: athlete.atletaUuid },
      { id: 32, type: 'MATCH_INVITE', status: 'PENDIENTE', targetUuid: athlete.atletaUuid },
    ] });
  });
  await page.route('**/api/v1/matches/67/mvp', route => route.fulfill({ json: {
    matchId: 67, finalizedAt: at(-2), closesAt: at(1), open: true, tally: [],
    candidates: [{ userId: athlete.atletaUuid, alias: athlete.alias }],
  } }));
  await page.route('**/api/v1/matches/66', route => route.fulfill({ json: closing }));
  await page.route('**/api/v1/matches/67', route => route.fulfill({ json: voting }));

  await page.goto('/matches');
  const hub = page.locator('app-matches-hub-page');
  const liveRegion = hub.getByRole('region', { name: 'En juego' });
  await expect(liveRegion.getByRole('button', { name: 'Ver estado' })).toBeVisible();
  await expect(liveRegion.getByLabel('Estado deportivo: En juego')).toBeVisible();
  await expect(liveRegion.locator('.matches-item__date')).toBeVisible();
  await expect(liveRegion.locator('.matches-item__time')).toBeVisible();
  const attention = hub.getByRole('region', { name: 'Requieren atención' });
  await expect(attention.getByRole('button', { name: 'Votar MVP' })).toBeVisible();
  for (const card of await attention.locator('.matches-item').all()) {
    await expect(card.locator('.matches-item__date')).toBeVisible();
    await expect(card.locator('.matches-item__time')).toBeVisible();
  }
  await expect(attention.getByRole('button', { name: 'Responder invitación' })).toHaveCount(1);
  await expect(attention.getByRole('button', { name: 'Ver invitaciones' })).toBeVisible();
  await expect(hub.getByText('Convocatoria · 5 vs 5', { exact: true })).toHaveCount(1);
  const confirmedCard = hub.locator('.matches-item').filter({ hasText: 'Confirmado FC · 5 vs 5' });
  await expect(confirmedCard).toContainText('Confirmada');
  expect(inviteReads).toBe(1);
  expect(matchReads).toBe(1);

  await hub.getByRole('tab', { name: 'Historial' }).click();
  const metrics = hub.getByRole('group', { name: 'Resumen total de resultados', exact: true });
  await expect(metrics.locator('dt')).toHaveText(['Victorias', 'Empates', 'Derrotas']);
  await expect(metrics.locator('dd')).toHaveText(['0', '0', '0']);
  const history = hub.locator('app-metallic-competition-history');
  // Both fixture matches 67 and 68 are FINALIZADO; MVP can still be open for 67.
  await expect(history.getByRole('listitem')).toHaveCount(2);
  const playedEntry = history.getByRole('listitem').filter({ hasText: '0 - 0' });
  const summary = playedEntry.locator('.match-history__summary');
  await expect(summary).toHaveCount(1);
  const pendingResult = history.locator('.match-history__summary').filter({ hasNotText: '0 - 0' });
  await expect(pendingResult).toHaveCount(1);
  await expect(pendingResult.locator('.match-history__score')).toHaveText('N/D');
  await expect(summary).toContainText('0 - 0');
  await expect(summary).toHaveAttribute('aria-expanded', 'false');
  await expect(playedEntry.getByRole('button', { name: 'Ver estado' })).toBeHidden();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
  await expect(playedEntry.getByRole('button', { name: 'Ver estado' })).toBeVisible();
  await expect(playedEntry.getByText('Asistencias', { exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(summary).toHaveAttribute('aria-expanded', 'false');
  await summary.click();
  const filters = hub.getByRole('button', { name: /Filtros/ });
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  const filterPanel = hub.getByRole('group', { name: 'Filtros de historial', exact: true });
  await expect(filterPanel).toBeVisible();
  for (const name of ['Resultado', 'Modalidad', 'Estado']) {
    await expect(filterPanel.getByRole('combobox', { name, exact: true })).toBeVisible();
  }
  await hub.getByLabel('Modalidad', { exact: true }).selectOption('SIETE_VS_SIETE');
  await expect(hub.getByText('No hay registros que coincidan con los filtros.')).toBeVisible();
  await hub.getByRole('button', { name: 'Restablecer filtros' }).click();
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => metrics.locator('.matches-history-metrics__item').evaluateAll(items => {
      const boxes = items.map(item => item.getBoundingClientRect());
      return boxes.length === 3 && boxes.every(box => Math.abs(box.top - boxes[0].top) < 1) &&
        boxes[0].right <= boxes[1].left && boxes[1].right <= boxes[2].left;
    })).toBe(true);
    await expect.poll(() => hub.locator('ion-content').evaluate(async element => {
      const scroll = await (element as HTMLIonContentElement).getScrollElement();
      return scroll.scrollWidth - scroll.clientWidth;
    })).toBeLessThanOrEqual(0);
  }
  await filters.click();
  await hub.getByRole('tab', { name: 'Agenda' }).click();
  await hub.getByRole('tab', { name: 'Historial' }).click();
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await hub.getByRole('tab', { name: 'Agenda' }).click();
  await attention.getByRole('button', { name: 'Cerrar partido' }).click();
  await expect(page).toHaveURL(/\/matches\/66\/close$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/matches$/);
  await attention.getByRole('button', { name: 'Votar MVP' }).click();
  await expect(page).toHaveURL(/\/matches\/67\/mvp-vote$/);
});

test('reintentar invitaciones deja la agenda y el historial cargados', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  let inviteReads = 0;
  let matchReads = 0;
  let historyReads = 0;
  await page.route(byPlayer, route => {
    matchReads++;
    return route.fulfill({ json: [match(70, 'Próximo FC', new Date(Date.now() + hour).toISOString())] });
  });
  await page.route(invites, route => {
    inviteReads++;
    return route.fulfill({ status: inviteReads === 1 ? 500 : 200, json: [] });
  });
  await page.route('**/api/v1/ratings/player/ath-h3/history', route => { historyReads++; return route.fulfill({ json: [] }); });

  await page.goto('/matches');
  const hub = page.locator('app-matches-hub-page');
  await expect(hub.getByText('Próximo FC · 5 vs 5', { exact: true })).toBeVisible();
  await hub.getByRole('button', { name: 'Reintentar invitaciones' }).click();
  await expect(hub.getByRole('button', { name: 'Reintentar invitaciones' })).toHaveCount(0);
  await expect(hub.getByText('Próximo FC · 5 vs 5', { exact: true })).toBeVisible();
  expect(inviteReads).toBe(2);
  expect(matchReads).toBe(1);
  expect(historyReads).toBe(1);
});

test('Match Center conserva la agenda y no desborda entre 320 y 1440 px', async ({ page }, testInfo) => {
  await installH0H3Fixture(page, 'data');
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/matches');
  const hub = page.locator('app-matches-hub-page');
  await expect(hub.getByRole('heading', { name: 'Partidos', exact: true })).toBeVisible();
  await expect(hub.getByRole('tab', { name: 'Agenda' })).toHaveAttribute('aria-selected', 'true');
  await expect(hub.getByRole('button', { name: 'Crear partido' })).toBeVisible();
  await expect(hub.getByText('Modalidad · 5 vs 5')).toBeVisible();

  for (const width of [320, 360, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: testInfo.outputPath(`matches-${width}.png`), fullPage: true, animations: 'disabled' });
    }
  }
});

test('agenda vacía muestra su CTA y una carga fallida no simula estado vacío', async ({ page }) => {
  await installH0H3Fixture(page, 'empty');
  await page.goto('/matches');
  const hub = page.locator('app-matches-hub-page');
  await expect(hub.getByRole('heading', { name: 'Sin partidos próximos' })).toBeVisible();
  await expect(hub.getByRole('button', { name: 'Crear primer partido' })).toBeVisible();
  await expect(hub.getByRole('button', { name: 'Crear partido' })).toHaveCount(0);

  await installH0H3Fixture(page, 'error');
  await page.goto('/matches');
  await expect(hub.getByRole('alert').filter({ hasText: 'Error al cargar agenda.' })).toBeVisible();
  await expect(hub.getByRole('button', { name: 'Crear partido' })).toBeVisible();
  await expect(hub.getByRole('heading', { name: 'Sin partidos próximos' })).toHaveCount(0);
});

test('historial distingue una lista vacía de un error de carga', async ({ page }) => {
  await installH0H3Fixture(page, 'empty');
  await page.route(byPlayer, route => route.fulfill({ json: [] }));
  await page.route(invites, route => route.fulfill({ json: [] }));
  let fail = true;
  await page.route('**/api/v1/ratings/player/*/history', route =>
    route.fulfill({ status: fail ? 500 : 200, json: [] }));
  await page.goto('/matches');
  const hub = page.locator('app-matches-hub-page');
  await hub.getByRole('tab', { name: 'Historial' }).click();
  await expect(hub.getByRole('alert').filter({ hasText: 'Error al cargar historial.' })).toBeVisible();
  await expect(hub.getByText('Aún no tienes registros de competición.')).toHaveCount(0);
  fail = false;
  await hub.getByRole('button', { name: 'Reintentar historial' }).click();
  await expect(hub.getByText('Aún no tienes registros de competición.')).toBeVisible();
});
