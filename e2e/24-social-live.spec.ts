import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page, test } from '@playwright/test';

const api = process.env.ATLETA_DOT_LOCAL_API;
const social = '/social?tab=friends';
const validLoopback = (value: string | undefined) => {
  if (!value) return false;
  const url = new URL(value);
  return url.protocol === 'http:' && url.hostname === '127.0.0.1' && !url.username && !url.password;
};

type Account = { id: string; token: string; alias: string; email: string; password: string };

async function seed(request: APIRequestContext, label: string, run: string): Promise<Account> {
  const email = `dot-${label}-${run}@example.test`;
  const alias = `QA ${label} ${run}`;
  const password = `Qa!${randomUUID()}`;
  const registered = await request.post(`${api}/athletes/register`, {
    data: { email, nombre: alias, password, genero: 'MASCULINO' },
  });
  expect(registered.status(), 'alta sintética por HTTP').toBe(201);
  const login = await request.post(`${api}/athletes/login`, { data: { email, password } });
  expect(login.status()).toBe(200);
  const { atletaUuid: id, accessToken: token } = await login.json();
  const headers = { Authorization: `Bearer ${token}` };
  const profile = await request.post(`${api}/player-profiles`, { headers, data: { alias } });
  expect(profile.status()).toBe(201);
  const positions = await request.get(`${api}/positions`, { headers });
  expect(positions.status()).toBe(200);
  const catalog = await positions.json() as { id: number }[];
  expect(catalog.length).toBeGreaterThanOrEqual(3);
  for (const [index, { id: positionId }] of catalog.slice(0, 3).entries()) {
    const saved = await request.post(`${api}/player-profiles/positions`, {
      headers, data: { positionId, prioridad: index + 1, playerUuid: id },
    });
    expect(saved.status()).toBe(201);
  }
  return { id, token, alias, email, password };
}

async function signIn(page: Page, account: Account) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Correo o nombre de usuario', exact: true }).fill(account.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 20000 });
}

function socialTab(page: Page, name: 'Amigos' | 'Actividad') {
  return page.getByRole('group', { name: 'Secciones sociales' }).getByRole('button', { name: new RegExp(name) });
}

async function sendFromUi(page: Page, target: Account, expectedHttpStatus: number) {
  await page.getByLabel('Alias, nombre o email').fill(target.alias);
  const response = page.waitForResponse(r => r.url().endsWith('/friendships/requests') && r.request().method() === 'POST');
  await page.getByRole('button', { name: new RegExp(`Enviar solicitud a ${target.alias}`) }).click();
  expect((await response).status()).toBe(expectedHttpStatus);
}

async function unread(request: APIRequestContext, account: Account) {
  const response = await request.get(`${api}/social/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${account.token}` },
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).unreadCount as number;
}

test('Social real: solicitudes, sincronización, estados y cambio de cuenta', async ({ browser, request, baseURL }) => {
  test.skip(!validLoopback(api) || !validLoopback(baseURL), 'Solo contra PostgreSQL y app desechables en loopback');
  test.setTimeout(140_000);
  const run = randomUUID().slice(0, 6);
  const a = await seed(request, 'Alfa', run);
  const b = await seed(request, 'Bravo', run);
  const c = await seed(request, 'Charlie', run);
  const left = await browser.newContext();
  const right = await browser.newContext();
  try {
    const alpha = await left.newPage();
    const bravo = await right.newPage();
    await Promise.all([signIn(alpha, a), signIn(bravo, b)]);

    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    await alpha.route('**/api/v1/social/friendships/**', async route => {
      await blocked;
      await route.fulfill({ status: 503, json: { errorCode: 'QA_TEMPORARY_ERROR' } });
    }, { times: 1 });
    await alpha.goto(social);
    try {
      await expect(alpha.getByText('Cargando datos sociales...')).toBeVisible();
    } finally {
      release();
    }
    await expect(alpha.getByText('No se pudo cargar la actividad social.')).toBeVisible();
    await alpha.getByRole('button', { name: 'Reintentar carga social' }).click();
    await expect(alpha.getByText('No tienes solicitudes pendientes.')).toBeVisible();

    await bravo.goto(social);
    await expect(bravo.getByText('No tienes solicitudes pendientes.')).toBeVisible();
    await sendFromUi(alpha, b, 201);
    await expect(alpha.getByText('Solicitud enviada.')).toBeVisible();
    await sendFromUi(alpha, b, 409);
    await expect(alpha.getByText('Ya hay una solicitud pendiente.')).toBeVisible();
    await expect(socialTab(alpha, 'Actividad')).toHaveText('Actividad');
    await expect(socialTab(bravo, 'Amigos')).toHaveText(/Amigos\s*1/, { timeout: 22000 });
    await expect(socialTab(bravo, 'Actividad')).toHaveText(/Actividad\s*1/);
    expect(await unread(request, b)).toBe(1);
    await expect(bravo.getByRole('button', { name: new RegExp(`Aceptar solicitud de ${a.alias}`) })).toHaveCount(1);
    await bravo.getByRole('button', { name: new RegExp(`Aceptar solicitud de ${a.alias}`) }).click();
    await expect(socialTab(bravo, 'Amigos')).toHaveText('Amigos');
    await expect(alpha.getByText(`${a.alias} y ${b.alias}`)).toBeVisible({ timeout: 22000 });
    await expect(socialTab(alpha, 'Actividad')).toHaveText(/Actividad\s*1/);
    expect(await unread(request, a)).toBe(1);
    await sendFromUi(alpha, b, 409);
    await expect(alpha.getByText('Ya son amigos.')).toBeVisible();

    await bravo.goto('/player/settings');
    await bravo.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await bravo.getByRole('alertdialog', { name: '¿Cerrar sesión?' })
      .getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await expect(bravo).toHaveURL(/\/login$/);
    await signIn(bravo, c);
    await bravo.goto(social);
    await expect(bravo.getByText('Aun no tienes amistades aceptadas.')).toBeVisible();
    await expect(bravo.getByText(`${a.alias} y ${b.alias}`)).toHaveCount(0);
    await expect(socialTab(bravo, 'Actividad')).toHaveText('Actividad');

    await sendFromUi(bravo, a, 201);
    await expect(socialTab(alpha, 'Amigos')).toHaveText(/Amigos\s*1/, { timeout: 22000 });
    await alpha.getByRole('button', { name: new RegExp(`Rechazar solicitud de ${c.alias}`) }).click();
    await expect(socialTab(alpha, 'Amigos')).toHaveText('Amigos');
    await expect(socialTab(bravo, 'Actividad')).toHaveText(/Actividad\s*1/, { timeout: 22000 });
    expect(await unread(request, c)).toBe(1);
    await expect(bravo.getByText('Aun no tienes amistades aceptadas.')).toBeVisible();
    await socialTab(bravo, 'Actividad').click();
    await expect(bravo.getByText('Estado: Rechazada')).toBeVisible();
  } finally {
    await Promise.all([left.close(), right.close()]);
  }
});
