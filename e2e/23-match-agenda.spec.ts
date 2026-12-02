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
  await page.route(byPlayer, route => { matchReads++; return route.fulfill({ json: [invited, closing, voting, old] }); });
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
  const attention = hub.getByRole('region', { name: 'Requieren atención' });
  await expect(attention.getByRole('button', { name: 'Votar MVP' })).toBeVisible();
  await expect(attention.getByRole('button', { name: 'Responder invitación' })).toHaveCount(1);
  await expect(attention.getByRole('button', { name: 'Ver invitaciones' })).toBeVisible();
  await expect(hub.getByText('Convocatoria · 5 vs 5', { exact: true })).toHaveCount(1);
  expect(inviteReads).toBe(1);
  expect(matchReads).toBe(1);

  await hub.getByRole('tab', { name: 'Historial' }).click();
  await expect(hub.locator('tbody tr')).toHaveCount(1);
  await expect(hub.locator('tbody tr')).toContainText('0 - 0');
  await hub.getByRole('tab', { name: 'Próximos' }).click();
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
