import { expect, test } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';

const actor = 'ath-h3';
const invite = {
  id: 71, type: 'TEAM_INVITE', status: 'PENDIENTE', requesterUuid: 'captain',
  requesterAlias: 'Capitana', targetUuid: actor, targetAlias: 'Ana', teamId: 17,
  teamName: 'Rival FC', createdAt: '2026-12-25T23:00:00Z',
};

test('serializes a team decision across tabs, recovers from failure and accepts a deliberate retry', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installSquad(page);
  let current = invite;
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const decisions: unknown[] = [];
  await page.route('**/api/v1/social/team-invites/' + actor, route => route.fulfill({ json: [current] }));
  await page.route('**/api/v1/social/team-invites/71/decision', async route => {
    expect(route.request().headers()['authorization']).toBe('Bearer h0-h3-local-fixture');
    const body = route.request().postDataJSON();
    decisions.push(body);
    if (decisions.length === 1) {
      await wait;
      await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      return;
    }
    current = { ...invite, status: body.accept ? 'ACEPTADA' : 'RECHAZADA' };
    await route.fulfill({ json: current });
  });

  await page.goto('/social?tab=teams');
  const tabs = page.getByRole('group', { name: 'Secciones sociales' });
  const accept = page.getByRole('button', { name: 'Aceptar invitación a Rival FC' });
  const reject = page.getByRole('button', { name: 'Rechazar invitación a Rival FC' });
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(accept).toBeDisabled();
  await expect(reject).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Procesando solicitud' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('equipo-procesando.png') });
  await tabs.getByRole('button', { name: /Actividad/ }).click();
  await expect(page.getByRole('button', { name: 'Unirme', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'No ahora', exact: true })).toBeDisabled();
  expect(decisions).toEqual([{ actorUuid: actor, accept: true }]);

  release();
  await expect(page.getByRole('alert')).toContainText('problema en el servidor');
  await expect(page.getByRole('button', { name: 'Unirme', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await tabs.getByRole('button', { name: /Equipos/ }).click();
  await reject.click();
  await expect(page.getByText('Sin invitaciones pendientes.', { exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Invitacion rechazada.' })).toBeVisible();
  expect(decisions).toEqual([{ actorUuid: actor, accept: true }, { actorUuid: actor, accept: false }]);
  await page.screenshot({ path: info.outputPath('equipo-rechazado.png') });
});

test('a stale decision reconciles an invitation accepted in another session without sending it twice', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installSquad(page);
  let current = invite;
  let calls = 0;
  await page.route('**/api/v1/social/team-invites/' + actor, route => route.fulfill({ json: [current] }));
  await page.route('**/api/v1/social/team-invites/71/decision', async route => {
    calls++;
    current = { ...invite, status: 'ACEPTADA' };
    await route.fulfill({ status: 409, json: { errorCode: 'SOCIAL_CONFLICT', message: 'Conflict' } });
  });
  await page.route('**/api/v1/teams/by-player/' + actor, route => route.fulfill({ json: [
    { id: 10, nombre: 'Atleta Prueba FC' },
    ...(calls > 0 ? [{ id: 17, nombre: 'Rival FC' }] : []),
  ] }));
  await page.goto('/social?tab=teams');
  await page.getByRole('button', { name: 'Aceptar invitación a Rival FC' }).click();
  await expect(page.getByRole('alert')).toContainText('otra sesión');
  await expect(page.getByText('Sin invitaciones pendientes.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver plantel de Rival FC' })).toBeVisible();
  expect(calls).toBe(1);
  await page.screenshot({ path: info.outputPath('equipo-conflicto-reconciliado.png') });
});
