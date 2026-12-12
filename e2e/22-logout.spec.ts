import { expect, type Page, test } from '@playwright/test';
import { enableIonicBackEvents, simulateAndroidBack } from './helpers/ui-helpers';

const authKeys = ['atleta.dev.access-token', 'atleta.dev.refresh-token', 'atleta.dev.auth-session'];
const privateRoutes = 'app-player-profile, app-player-settings, app-home-page';

function account(id: string) {
  const nombre = id === 'alice' ? 'Alicia QA' : 'Bruno QA';
  return { atletaUuid: id, email: `${id}@atleta.test`, nombre, genero: 'FEMENINO' };
}

async function login(page: Page, id: string) {
  await page.getByLabel('Email', { exact: true }).fill(account(id).email);
  await page.getByLabel('Contraseña', { exact: true }).fill('fixture-password');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Navegación inferior' })).toBeVisible();
}

async function expectCredentialsCleared(page: Page) {
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), authKeys))
    .toEqual([null, null, null]);
}

for (const { name, offline, rotate } of [
  { name: 'con revocación', offline: false, rotate: false },
  { name: 'con refresh pendiente y cambio de cuenta', offline: false, rotate: true },
  { name: 'sin conexión', offline: true, rotate: false },
]) {
  test(`Perfil → Ajustes → Cerrar sesión ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await enableIonicBackEvents(page);
    const logoutBodies: unknown[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    let refreshStarted = false;
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>(resolve => { releaseRefresh = resolve; });
    let releaseLogout!: () => void;
    const logoutGate = new Promise<void>(resolve => { releaseLogout = resolve; });
    await page.route('**/assets/app-config.json', route => route.fulfill({ json: {
      apiBaseUrl: 'http://127.0.0.1:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'test', uploadsEnabled: false,
    } }));
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/athletes/login')) {
        const { email } = route.request().postDataJSON() as { email: string };
        const id = email.split('@')[0];
        return route.fulfill({ json: { ...account(id), accessToken: `access-${id}`, refreshToken: `refresh-${id}` } });
      }
      if (path.endsWith('/auth/logout')) {
        logoutBodies.push(route.request().postDataJSON());
        if (offline) return route.abort('internetdisconnected');
        await logoutGate;
        return route.fulfill({ status: 204 });
      }
      if (path.endsWith('/auth/refresh')) {
        refreshStarted = true;
        await refreshGate;
        return route.fulfill({ json: { ...account('alice'), accessToken: 'late-alice', refreshToken: 'late-refresh' } })
          .catch(() => undefined);
      }
      const bearer = route.request().headers()['authorization'];
      if (!bearer) return route.fulfill({ status: 401, json: {} });
      const id = bearer === 'Bearer access-bruno' ? 'bruno' : 'alice';
      if (path.endsWith(`/athletes/${id}`)) return route.fulfill({ json: account(id) });
      if (path.endsWith(`/player-profiles/${id}`)) return route.fulfill({ json: { ...account(id), alias: account(id).nombre } });
      if (path.endsWith(`/player-profiles/${id}/positions`)) {
        return route.fulfill({ json: ['Delantero', 'Mediocampo', 'Defensa'].map((nombre, index) => ({
          id: index + 1, prioridad: index + 1, xp: 0, position: { id: index + 1, nombre },
        })) });
      }
      if (rotate && id === 'alice' && path.endsWith('/ratings/player/alice/overall')) {
        return route.fulfill({ status: 401, json: {} });
      }
      return route.fulfill({ json: [] });
    });

    await page.goto('/login');
    await login(page, 'alice');
    const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
    if (!offline && !rotate) {
      const mainItems = ['Inicio', 'Partidos', 'Social', 'Ranking', 'Perfil'];
      for (const width of [320, 360, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 740 });
        await expect(nav.getByRole('button')).toHaveCount(mainItems.length);
        for (const name of mainItems) {
          const button = nav.getByRole('button', { name, exact: true });
          await expect(button).toBeInViewport({ ratio: 1 });
          await expect(button.locator('img')).toBeVisible();
          const fullyVisible = await button.locator('.metallic-bottom-nav__label')
            .evaluate(label => label.scrollWidth <= label.clientWidth);
          expect(fullyVisible, `${name} no se trunca a ${width}px`).toBeTruthy();
        }
      }
      await page.setViewportSize({ width: 320, height: 740 });
    }
    await nav.getByRole('button', { name: 'Perfil', exact: true }).click();
    const settings = page.getByRole('button', { name: 'Ajustes', exact: true });
    const target = await settings.evaluate(button => Math.min(button.offsetWidth, button.offsetHeight));
    expect(target).toBeGreaterThanOrEqual(48);
    if (rotate) await expect.poll(() => refreshStarted).toBe(true);
    await settings.click();
    const logout = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
    const dialog = page.getByRole('alertdialog', { name: '¿Cerrar sesión?' });
    await logout.click();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).not.toBeVisible();
    expect(logoutBodies).toEqual([]);
    expect(await page.evaluate(key => localStorage.getItem(key), authKeys[0])).toBe('access-alice');

    await page.evaluate(() => {
      localStorage.setItem('atleta.test.preference', 'compacta');
      localStorage.setItem('atleta.dev.player-positions', JSON.stringify([{ playerUuid: 'alice', positionId: 1 }]));
    });
    await logout.click();
    await dialog.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    if (!offline) {
      await expect(page.getByText('Cerrando sesión…', { exact: true })).toBeVisible();
      await expectCredentialsCleared(page);
      releaseLogout();
    }
    await expect(page).toHaveURL(/\/login$/);
    const pending = page.getByText('Revocación remota sin confirmar.', { exact: false });
    if (offline || rotate) {
      await expect(pending).toBeVisible();
    } else {
      await expect(pending).toHaveCount(0);
    }
    expect(logoutBodies).toEqual([{ refreshToken: 'refresh-alice' }]);
    await expectCredentialsCleared(page);
    expect(await page.evaluate(() => localStorage.getItem('atleta.dev.player-positions'))).toBe('[]');
    await expect(page.locator(privateRoutes)).toHaveCount(0);
    await simulateAndroidBack(page);
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await page.goto('/player/profile');
    await expect(page).toHaveURL(/\/login\?next=/);
    if (rotate) {
      await login(page, 'bruno');
      releaseRefresh();
      await expect(page.getByText('Bruno QA', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Alicia QA', { exact: true })).toHaveCount(0);
      expect(await page.evaluate(key => localStorage.getItem(key), authKeys[0])).toBe('access-bruno');
    }
    expect(await page.evaluate(() => localStorage.getItem('atleta.test.preference'))).toBe('compacta');
    expect(pageErrors).toEqual([]);
  });
}
