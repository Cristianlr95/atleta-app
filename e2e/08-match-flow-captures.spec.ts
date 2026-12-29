import { expect, Page, Route, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const captureDirectory = join(process.cwd(), 'docs', 'auditoria-ux-2026-11-07', 'capturas', 'etapa-1', 'recorridos');
const homeReviewDirectory = join(process.cwd(), 'docs', 'auditoria-ux-2026-11-07', 'capturas', 'etapa-1', 'inicio');

test.describe('Flujo visual integral de partidos', () => {
  test.beforeAll(() => {
    mkdirSync(captureDirectory, { recursive: true });
    mkdirSync(homeReviewDirectory, { recursive: true });
  });

  test('muestra Inicio sin desbordamiento en movil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/home');
      await expect(page.getByRole('button', { name: 'Ver historial' })).toBeVisible();
      await expect(page.getByText('Nivel de posición 2')).toBeVisible();
      await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '20 de 125 XP');
      // Home paints independent sections progressively; wait for every
      // expected actionable control before testing the complete focus order.
      const focusOrder = [
        'Información: XP y nivel',
        'Ver mi perfil',
        'Crear partido',
        'Abrir Social',
        'Ver integrantes de Atleta Dev FC',
        'Gestionar equipos en Social',
        'Ver historial',
      ];
      for (const name of focusOrder) {
        await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
      }
      for (const name of focusOrder) {
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
      }
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
      if (viewport.width <= 640) {
        await expect(page.getByRole('button', { name: 'Ver partidos', exact: true })).toHaveCount(0);
        const matchesControl = page.locator('.home-footer').getByRole('button', { name: 'Partidos', exact: true });
        await expect(matchesControl).toBeVisible();
        await matchesControl.focus();
        await expect(matchesControl).toBeFocused();
        const matchesBox = await matchesControl.boundingBox();
        expect(matchesBox!.height).toBeGreaterThanOrEqual(44);
        expect(matchesBox!.y + matchesBox!.height).toBeLessThanOrEqual(viewport.height);
      }
      await capture(page, `08-inicio-${viewport.width}.png`);
      await page.screenshot({
        path: join(homeReviewDirectory, `home-empty-${viewport.width}.png`),
        fullPage: true,
      });
    }
  });

  test('navegacion caliente no bloquea cada tab con otra verificacion de onboarding', async ({ page }, testInfo) => {
    await installFlowFixture(page);
    const simulatedLatencyMs = 250;
    let profileRequests = 0;
    let positionRequests = 0;
    const delay = () => new Promise<void>(resolve => setTimeout(resolve, simulatedLatencyMs));
    await page.route('**/api/v1/player-profiles/ath-flow', async route => {
      profileRequests++;
      await delay();
      await json(route, playerProfile());
    });
    await page.route('**/api/v1/player-profiles/ath-flow/positions', async route => {
      positionRequests++;
      await delay();
      await json(route, playerProfile().positions);
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const start = Date.now();
    await page.goto('/home');
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '20 de 125 XP');
    const coldElapsedMs = Date.now() - start;
    const initialChecks = positionRequests;
    const timings: Array<{ tab: string; elapsedMs: number }> = [];
    for (const [tab, url] of [['Partidos', '/matches'], ['Social', '/social'], ['Ranking', '/leaderboard']]) {
      const began = Date.now();
      await page.getByRole('navigation', { name: 'Navegación inferior' }).getByRole('button', { name: tab, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(url + '$'));
      await expect(page.getByRole('navigation', { name: 'Navegación inferior' }).getByRole('button', { name: tab, exact: true }))
        .toHaveAttribute('aria-current', 'page');
      timings.push({ tab, elapsedMs: Date.now() - began });
    }
    await testInfo.attach('fluidity-timings', {
      body: JSON.stringify({ simulatedLatencyMs, coldElapsedMs, profileRequests, positionRequests, timings }, null, 2),
      contentType: 'application/json',
    });
    console.log('FLUIDITY_METRICS ' + JSON.stringify({ simulatedLatencyMs, coldElapsedMs, profileRequests, positionRequests, timings }));
    expect(initialChecks).toBe(1);
    expect(positionRequests).toBe(initialChecks);
  });

  test('la navegacion principal conserva legibilidad, foco y alineacion', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/home');

      const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
      const buttons = nav.getByRole('button');
      await expect(nav).toBeVisible();
      await expect(buttons).toHaveCount(5);
      await expect(buttons.first()).toHaveAttribute('aria-current', 'page');
      await expect(buttons.nth(1)).toHaveCSS('font-size', viewport.width <= 600 ? '13px' : '14px');
      await expect(buttons.nth(1).locator('img')).toHaveCSS(
        'width',
        viewport.width <= 600 ? '28px' : '24px',
      );

      const navBox = await nav.boundingBox();
      expect(navBox).not.toBeNull();
      expect(navBox!.x).toBeGreaterThanOrEqual(0);
      expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(viewport.width);
      if (viewport.width === 1440) {
        expect(navBox!.width).toBeLessThanOrEqual(980);
        expect(Math.abs(navBox!.x - (viewport.width - navBox!.width) / 2)).toBeLessThanOrEqual(1);
      }

      const inactiveStyles = await buttons.nth(1).evaluate((element) => {
        const button = getComputedStyle(element);
        const icon = element.querySelector('img')!;
        return {
          color: button.color,
          backgroundColor: button.backgroundColor,
          fontSize: Number.parseFloat(button.fontSize),
          iconSize: Number.parseFloat(getComputedStyle(icon).width),
        };
      });
      expect(inactiveStyles.fontSize).toBeGreaterThanOrEqual(viewport.width <= 600 ? 13 : 14);
      expect(inactiveStyles.iconSize).toBeGreaterThanOrEqual(viewport.width <= 600 ? 28 : 24);
      expect(contrastRatio(inactiveStyles.color, inactiveStyles.backgroundColor)).toBeGreaterThanOrEqual(4.5);

      for (let index = 0; index < 5; index += 1) {
        await expect(buttons.nth(index)).toBeVisible();
      }
      const buttonHeights = await buttons.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      );
      expect(buttonHeights).toHaveLength(5);
      expect(buttonHeights.every((height) => height >= 44), `${viewport.width}px nav heights: ${buttonHeights.join(', ')}`).toBe(true);

      const focusedNavItem = nav.locator('.metallic-bottom-nav__item:focus');
      for (let tab = 0; tab < 20 && await focusedNavItem.count() === 0; tab += 1) {
        await page.keyboard.press('Tab');
      }
      await expect(focusedNavItem).toHaveCount(1);
      const focusStyles = await focusedNavItem.evaluate((element) => ({
        isFocusVisible: element.matches(':focus-visible'),
        outlineWidth: getComputedStyle(element).outlineWidth,
      }));
      expect(focusStyles.isFocusVisible, JSON.stringify(focusStyles)).toBe(true);
      expect(Number.parseFloat(focusStyles.outlineWidth)).toBeGreaterThanOrEqual(2);

      await page.locator('ion-content').last().evaluate((element) =>
        (element as HTMLElement & { scrollToBottom: (duration?: number) => Promise<void> }).scrollToBottom(0),
      );
      await expect(nav).toBeVisible();
      const footerBox = await page.locator('ion-footer').last().boundingBox();
      expect(footerBox).not.toBeNull();
      expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(viewport.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      if (viewport.width === 1440) {
        await page.addStyleTag({ content: 'html { zoom: 2; }' });
        const zoomedDimensions = await page.evaluate(() => ({
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(zoomedDimensions.scrollWidth).toBeLessThanOrEqual(zoomedDimensions.clientWidth);
        await expect(nav).toBeVisible();
        await expect(buttons).toHaveCount(5);
      }
    }
  });

  test('Inicio permite recuperar la actividad cuando falla el historial', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/matches/by-player*/ath-flow';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/home');
    await expect(page.getByRole('alert')).toContainText('No se pudo cargar la actividad reciente');
    await expect(page.getByText('Sin partido agendado')).toHaveCount(0);
    await page.unroute(pattern);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByText('Sin partido agendado')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
  test('Inicio ofrece crear equipo cuando no hay equipo asociado', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/teams/by-player/ath-flow', route => json(route, []));
    await page.goto('/home');
    await page.getByRole('button', { name: 'Crear equipo', exact: true }).click();
    await expect(page).toHaveURL(/\/sessions\/create\/team$/);
    const form = page.locator('app-create-session-page');
    await expect(form.getByRole('textbox', { name: 'Nombre del equipo' })).toBeVisible();
    const submit = form.getByRole('button', { name: 'Crear equipo', exact: true });
    await expect(submit).toHaveCount(1);
    await expect(submit).toBeVisible();
  });
  test('Inicio permite recuperar el equipo si su carga falla', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/teams/by-player/ath-flow';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/home');
    const team = page.getByRole('button', { name: 'Reintentar equipos' });
    await expect(team).toBeVisible();
    await page.unroute(pattern);
    await team.click();
    await expect(page.getByRole('button', { name: 'Ver integrantes de Atleta Dev FC' })).toBeVisible();
  });

  test('Inicio permite recuperar las invitaciones si su carga falla', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/social/match-invites/ath-flow';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/home');
    const alert = page.getByRole('alert').filter({ hasText: 'No se pudieron cargar las invitaciones' });
    await expect(alert).toBeVisible();
    await expect(page.locator('.home-invitations')).toContainText('--');
    await page.unroute(pattern);
    await alert.getByRole('button', { name: 'Reintentar' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.locator('.home-invitations')).toContainText('0');
  });

  test('Inicio muestra XP real de la posición principal en móvil', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await installFlowFixture(page);
    await page.goto('/home');
    await expect(page.getByRole('region', { name: 'Progreso de posición principal' })).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '20 de 125 XP');
    await expect(page.getByText('Nivel de posición 2')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('Inicio no inventa XP cuando falla la carga del perfil', async ({ page }) => {
    await installFlowFixture(page);
    let profileCalls = 0;
    await page.route('**/api/v1/player-profiles/ath-flow', route => ++profileCalls === 1 ? json(route, playerProfile()) : route.fulfill({ status: 500, json: {} }));
    await page.goto('/home');
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText('XP y nivel no disponibles.')).toBeVisible();
  });

  test('Inicio mantiene visibles los errores y restricciones en móvil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/matches/by-player*/ath-flow', route => route.fulfill({ status: 500, json: {} }));
    await page.route('**/api/v1/teams/by-player/ath-flow', route => route.fulfill({ status: 500, json: {} }));
    await page.route('**/api/v1/social/match-invites/ath-flow', route => route.fulfill({ status: 500, json: {} }));
    await page.route('**/api/v1/player-profiles/ath-flow', route => json(route, { ...playerProfile(), positions: [] }));

    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/home');
      await expect(page.getByRole('alert').filter({ hasText: 'No se pudieron cargar las invitaciones' })).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: 'No se pudo cargar la actividad reciente' })).toBeVisible();
      await expect(page.locator('.home-invitations')).toContainText('--');
      await expect(page.getByRole('progressbar')).toHaveCount(0);
      await expect(page.getByText('XP y nivel no disponibles.')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await page.screenshot({
        path: join(homeReviewDirectory, `home-errors-${viewport.width}.png`),
        fullPage: true,
      });
      await page.locator('ion-content').last().evaluate(async (element) => {
        await (element as HTMLElement & { scrollToBottom: (duration?: number) => Promise<void> }).scrollToBottom(0);
      });
      const historyRetry = page.getByRole('alert').filter({ hasText: 'No se pudo cargar la actividad reciente' }).getByRole('button', { name: 'Reintentar' });
      await expect(historyRetry).toBeVisible();
      const historyRetryBox = await historyRetry.boundingBox();
      const footerBox = await page.locator('.home-footer').boundingBox();
      expect(historyRetryBox).not.toBeNull();
      expect(footerBox).not.toBeNull();
      expect(historyRetryBox!.y + historyRetryBox!.height).toBeLessThanOrEqual(footerBox!.y);
      await page.screenshot({
        path: join(homeReviewDirectory, `home-errors-bottom-${viewport.width}.png`),
        fullPage: true,
      });
    }
  });

  test('Inicio reserva OVR al Perfil y conserva el partido finalizado', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/ratings/player/ath-flow/overall', route => json(route, { hybridOVR: 63.4 }));
    await page.route('**/api/v1/matches/by-player-or-creator/ath-flow', route => json(route, [matchResponse('FINALIZADO')]));
    for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/home');
      await expect(page.getByText('OVR', { exact: true })).toHaveCount(0);
      await expect(page.locator('.home-priority')).toContainText('Finalizado');
      await expect(page.locator('.home-priority')).toContainText('Último partido');
      await capture(page, viewport.width === 390 ? '08-inicio-con-datos-390.png' : '08-inicio-con-datos-1366.png');
      await page.screenshot({
        path: join(homeReviewDirectory, `home-finished-${viewport.width}.png`),
        fullPage: true,
      });
    }
  });

  test('Inicio distingue partidos próximos, en juego y últimos', async ({ page }) => {
    await installFlowFixture(page);
    for (const [status, label] of [
      ['CREADO', 'Próximo partido'],
      ['INICIADO', 'Partido en juego'],
      ['FINALIZADO', 'Último partido'],
    ]) {
      const match = matchResponse(status);
      if (status === 'INICIADO') {
        match.closePending = false;
      }
      await page.route('**/api/v1/matches/by-player-or-creator/ath-flow', route => json(route, [match]));
      await page.goto('/home');
      await expect(page.locator('.home-priority')).toContainText(label);
      await page.unroute('**/api/v1/matches/by-player-or-creator/ath-flow');
    }
  });

  test('perfil y ajustes conservan su jerarquía sin desbordamiento', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/player/profile');
      await expect(page.getByText('Perfil del jugador')).toBeVisible();
      await expect(page.getByText('Aún no hay estadísticas')).toBeVisible();
      await expect(page.getByText('No hay trofeos disponibles.')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await capture(page, `11-perfil-${viewport.width}.png`);

      await page.goto('/player/settings');
      await expect(page.getByRole('heading', { name: 'Seguridad y acceso' })).toBeVisible();
      const passwordSubmit = page.getByRole('button', { name: 'Actualizar contrasena' });
      const deleteSubmit = page.getByRole('button', { name: 'Eliminar mi cuenta' });
      await expect(passwordSubmit).toBeVisible();
      await expect(deleteSubmit).toBeVisible();
      expect((await passwordSubmit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await deleteSubmit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await page.getByLabel('Contrasena actual').boundingBox())!.height).toBeGreaterThanOrEqual(46);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await capture(page, `11-ajustes-${viewport.width}.png`);
    }
  });
  test('historial móvil muestra todos los campos y abre el detalle', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    const fixture = await installFlowFixture(page);
    fixture.setStatus('FINALIZADO');
    await page.route('**/api/v1/matches/64/mvp', route => json(route, {
      ...mvpState(), open: false, closesAt: new Date(Date.now() - 1000).toISOString(), winnerUserId: 'ath-2',
    }));
    await page.route('**/api/v1/matches/by-player-or-creator/ath-flow', route => json(route, [matchResponse('FINALIZADO')]));
    await page.goto('/matches/history');
    const row = page.getByRole('list', { name: 'Historial de competición' }).getByRole('listitem').first();
    const toggle = row.locator('.match-history__summary');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(row.getByRole('term')).toHaveText(['Posición', 'Minutos', 'Goles', 'Asistencias', 'Calificación', 'MVP']);
    for (const cell of await row.getByRole('definition').all()) await expect(cell).toBeVisible();
    const tableDimensions = await page.locator('.match-history').evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    expect(tableDimensions.scroll).toBeLessThanOrEqual(tableDimensions.width);
    await row.screenshot({ path: 'docs/flow-captures/historial-card-320.png' });
    await row.getByRole('button', { name: 'Ver estado' }).click();
    await expect(page).toHaveURL(/\/matches\/64$/);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/matches/history');
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(row.getByRole('button', { name: 'Ver estado' })).toBeVisible();
  });
  test('muestra error y reintento cuando falla la carga de partidos', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/matches/by-player*/ath-flow', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto('/matches/history');
    await expect(page.getByRole('alert').filter({ hasText: 'Error al cargar historial.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar historial' })).toBeVisible();
    await expect(page.getByText('Aún no tienes registros de competición.')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Agenda' }).click();
    await expect(page.getByRole('alert')).toContainText('Error al cargar agenda.');
  });
  for (const width of [320, 390, 1366, 1440]) {
    test(`ranking H5 estados y recuperación a ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await installFlowFixture(page);
      await page.route('**/assets/app-config.json', route => json(route, {
        apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'test',
      }));
      const rows = [{ playerProfileId: 'outside-viewer', alias: 'Ana', score: 80, matchesPlayed: 8, roleType: 'ATAQUE' }];
      let empty = false;
      let error = false;
      let noTeam = false;
      let releaseLoading!: () => void;
      const loading = new Promise<void>(resolve => { releaseLoading = resolve; });
      await page.route('**/api/v1/ratings/leaderboard*', async route => {
        await loading;
        if (error) return route.fulfill({ status: 500, json: {} });
        const role = new URL(route.request().url()).searchParams.get('roleType');
        const entries = empty || role === 'DEFENSA' ? [] : rows;
        return json(route, {
          entries,
          position: entries.length ? { rank: 221, totalEligible: 250, score: 63, unrankedReason: null }
            : { rank: null, totalEligible: 0, score: null, unrankedReason: 'NO_ELIGIBLE_ROLE_HISTORY' },
        });
      });
      await page.route('**/api/v1/teams/by-player/ath-flow', route => json(route,
        noTeam ? [] : [{ id: 10, nombre: 'Atleta Dev FC' }]));
      await page.route('**/api/v1/teams/10/leaderboard', route => json(route, empty ? [] : [
        { ...rows[0], playerProfileId: 'ath-flow', score: 63, rank: 1, rated: true },
      ]));
      await page.route('**/api/v1/teams/10/external-record', route => json(route, {
        matchesPlayed: 0, wins: 0, draws: 0, losses: 0, points: 0,
      }));
      await page.goto('/leaderboard');
      await expect(page.getByText('Actualizando ranking...')).toBeVisible();
      await expect(page.locator('.leaderboard__empty')).toHaveCount(0);
      releaseLoading();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await expect(page.locator('.leaderboard-current')).toContainText('#221 de 250');
      const card = page.locator('.leaderboard-container > app-metallic-card');
      const box = await card.boundingBox();
      const availableWidth = await page.locator('.leaderboard-container').evaluate(el => {
        const style = getComputedStyle(el);
        return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      });
      expect(box!.width).toBeCloseTo(Math.min(availableWidth, 1024), 0);
      expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `output/playwright/h5/global-${width}.png`, fullPage: true });
      await expect(page.getByRole('searchbox', { name: 'Buscar jugador o posición' })).toBeVisible();
      await page.getByLabel('Buscar jugador o posición').fill('sin coincidencias');
      await expect(page.locator('.leaderboard__empty')).toContainText('No encontramos jugadores');
      await page.getByRole('button', { name: 'Limpiar búsqueda' }).click();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await expect(page.getByLabel('Buscar jugador o posición')).toBeFocused();
      await page.getByRole('group', { name: 'Clasificar por' }).getByRole('button', { name: 'Posición', exact: true }).click();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await page.getByRole('button', { name: 'Defensa', exact: true }).click();
      await expect(page.locator('.leaderboard__empty')).toContainText('clasificados en Defensa');
      await page.getByRole('button', { name: 'Ver ranking global' }).click();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await page.getByRole('group', { name: 'Mostrar' }).getByRole('button', { name: 'Mi equipo', exact: true }).click();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await expect(page.locator('.leaderboard-current')).toContainText('#1 de 1');
      empty = true;
      await page.reload();
      await page.getByRole('group', { name: 'Mostrar' }).getByRole('button', { name: 'Mi equipo', exact: true }).click();
      await expect(page.locator('.leaderboard__empty')).toContainText('clasificados en este equipo');
      await page.screenshot({ path: `output/playwright/h5/team-empty-${width}.png`, fullPage: true });
      noTeam = true;
      await page.reload();
      await expect(page.locator('.leaderboard__empty')).toContainText('clasificados en el ranking global');
      await page.getByRole('group', { name: 'Mostrar' }).getByRole('button', { name: 'Mi equipo', exact: true }).click();
      await expect(page.locator('.leaderboard__empty')).toContainText('Todavía no perteneces a un equipo');
      await expect(page.locator('.team-record')).toHaveCount(0);
      await expect(page.locator('.leaderboard-team-select')).toHaveCount(0);
      await page.screenshot({ path: `output/playwright/h5/no-team-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Ver ranking global' }).click();
      await expect(page.getByRole('group', { name: 'Clasificar por' }).getByRole('button', { name: 'OVR global' })).toHaveAttribute('aria-pressed', 'true');
      error = true;
      await page.reload();
      await expect(page.getByRole('alert')).toContainText('No se pudo cargar el ranking general');
      empty = false;
      error = false;
      await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.locator('tbody tr')).toHaveCount(1);
    });
  }

  test('ranking muestra goles, MVP y forma reciente de ejemplo sin desbordar', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/assets/app-config.json', route => json(route, {
      apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'development',
    }));
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/leaderboard?demo=1');
      const row = page.locator('tbody tr').first();
      await expect(row).toContainText('Matías Rojas');
      await expect(row.locator('.leaderboard__goals')).toContainText('16');
      await expect(row.locator('.leaderboard__mvp')).toContainText('5');
      await expect(row.locator('.leaderboard__result')).toHaveCount(5);
      await expect(row.locator('.leaderboard__results')).toHaveAccessibleName('Últimos resultados de trayectoria, más reciente a la derecha');
      await expect(row.locator('.leaderboard__goals')).toBeVisible();
      await expect(row.locator('.leaderboard__mvp')).toBeVisible();
      await expect(row.locator('.leaderboard__results')).toBeVisible();
      expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const tableWrap = page.locator('.leaderboard__table-wrap');
      expect(await tableWrap.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.evaluate(() => Promise.all(Array.from(document.images, img => img.decode().catch(() => undefined))));
      await page.screenshot({ path: `output/playwright/h5-stats/demo-${width}.png`, fullPage: true });
      const formBox = await row.locator('.leaderboard__results').boundingBox();
      const wrapBox = await tableWrap.boundingBox();
      expect(formBox!.x).toBeGreaterThanOrEqual(wrapBox!.x);
      expect(formBox!.x + formBox!.width).toBeLessThanOrEqual(wrapBox!.x + wrapBox!.width);
      const lastRow = page.locator('tbody tr').last();
      await page.locator('ion-content').last().evaluate(async element => {
        await (element as HTMLElement & { scrollToBottom: (duration?: number) => Promise<void> }).scrollToBottom(0);
      });
      await expect(lastRow.locator('.leaderboard__results')).toBeVisible();
      const lastBox = await lastRow.boundingBox();
      const footerBox = await page.locator('.leaderboard-footer').boundingBox();
      expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(footerBox!.y);
      if (width <= 800) {
        await page.screenshot({ path: `output/playwright/h5-stats/scrollbar-${width}.png`, fullPage: true });
      }
      await page.getByRole('group', { name: 'Clasificar por' }).getByRole('button', { name: 'Posición', exact: true }).click();
      await expect(page.locator('tbody tr').first().locator('.leaderboard__goals')).toContainText('16');
      await page.getByRole('group', { name: 'Mostrar' }).getByRole('button', { name: 'Mi equipo', exact: true }).click();
      await expect(page.locator('tbody tr').first().locator('.leaderboard__mvp')).toContainText('5');
    }
  });

  test('ranking anuncia un error de carga y permite reintentar', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/assets/app-config.json', route => json(route, {
      apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'test',
    }));
    const pattern = '**/api/v1/ratings/leaderboard*';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/leaderboard');
    await expect(page.getByRole('alert')).toBeVisible();
    await capture(page, 'ranking-error.png');
    await page.unroute(pattern);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
  test('documenta configurar, convocar y confirmar en movil', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    await page.goto('/matches/create');

    await expect(page.getByText('Paso 1 de 3 · Configurar')).toBeVisible();
    await page.getByRole('button', { name: 'Enfrentamiento Interno' }).click();
    await selectFutureSchedule(page);
    await selectVenue(page);
    await capture(page, '01-configurar-partido-mobile.png');

    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Paso 2 de 3 · Convocar')).toBeVisible();
    await expect(page.getByText('Paso 2 de 3 · Convocar')).toBeFocused();
    await page.locator('app-player-select-list ion-checkbox').first().click();
    await expect(page.getByText(/2\/10 convocados.*Faltan 8/)).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Paso 3 de 3 · Confirmar')).toBeVisible();
    await expect(page.getByText(/Solo podrás iniciar cuando estén confirmados/)).toBeVisible();
    await page.getByRole('button', { name: 'Anterior', exact: true }).click();
    await page.getByRole('button', { name: 'Seleccionar todos' }).click();
    await expect(page.getByText('11/10 convocados. Partido viable si todos confirman.')).toBeVisible();
    await capture(page, '02-convocar-sobrecupo-mobile.png');

    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Paso 3 de 3 · Confirmar')).toBeVisible();
    await expect(page.getByText('Paso 3 de 3 · Confirmar')).toBeFocused();
    await expect(page.getByText('Invitados: 10')).toBeVisible();
    await expect(page.locator('p').filter({ hasText: /^Fecha:/ })).toContainText(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/);
    await capture(page, '03-confirmar-convocatoria-mobile.png');
    await page.getByRole('button', { name: 'Anterior', exact: true }).click();
    await expect(page.getByText('Paso 2 de 3 · Convocar')).toBeFocused();
  });

  test('documenta configurar, convocar y confirmar en movil · amistoso con rival verificado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    await page.route('**/api/v1/teams/24', route => json(route, { id: 24, nombre: 'Rival QA' }));
    await page.route('**/api/v1/teams/24/members/active', route => json(route, [
      { playerUuid: 'ath-rival-1', alias: 'Rival QA 1', rol: 'CAPITAN', primaryPositionId: 1, primaryPositionName: 'Delantero', ovr: 82 },
    ]));
    await page.route('**/api/v1/social/friendships/ath-flow', route => json(route, []));
    let command: { teamId?: number; awayTeamId?: number; targetUuids?: string[]; awayTargetUuids?: string[] } | undefined;
    await page.route('**/api/v1/matches/orchestrated', route => {
      command = route.request().postDataJSON();
      return json(route, { match: { ...matchResponse('CREADO'), id: 64 }, invitations: [], replayed: false });
    });
    await page.goto('/matches/create');
    await page.getByRole('button', { name: 'Partido Amistoso' }).click();
    await selectFutureSchedule(page);
    await selectVenue(page);
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await page.getByLabel('Código del equipo visitante').fill('24');
    await page.getByRole('button', { name: 'Buscar rival' }).click();
    await expect(page.getByText('Rival verificado: Rival QA')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Paso 2 de 3 · Convocar')).toBeVisible();
    await page.locator('app-player-select-list ion-checkbox').first().click();
    await expect(page.locator('app-player-select-list ion-checkbox[aria-label="Invitar a Rival QA 1"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Equipo rival: Rival QA')).toBeVisible();
    await page.getByRole('button', { name: 'Enviar desafío' }).click();
    await expect.poll(() => command?.awayTeamId).toBe(24);
    expect(command?.teamId).toBe(10);
    expect(command?.awayTargetUuids).toBeUndefined();
    expect(command?.targetUuids).toHaveLength(1);
    expect(command?.targetUuids).not.toContain('ath-rival-1');
  });


  for (const width of [320, 390]) test('QA8 club closure stays in one acta and validates both captains ' + width, async ({ page }) => {
    await page.setViewportSize({width, height: 844});
    await installFlowFixture(page);
    const roster = (side: 'LOCAL' | 'VISITA', prefix: string, teamId: number) => Array.from({length: 7}, (_, index) => ({
      id: teamId * 10 + index, rol: index === 0 ? 'CAPITAN' : 'JUGADOR', confirmado: true, teamSide: side,
      player: {atletaUuid: side === 'VISITA' && index === 0 ? 'ath-flow' : prefix + index, alias: prefix + index},
      team: {id: teamId, nombre: side === 'LOCAL' ? 'Casa QA7' : 'Visita QA7'},
      starter: side === 'LOCAL' && index < 5, played: null as boolean | null,
    }));
    const local = roster('LOCAL','Casa-', 10);
    const visitor = roster('VISITA','Visita-', 11);
    let response = {
      ...matchResponse('CREADO', 'Casa-0'),
      clubChallengeStatus: 'PENDING', canManageClub: true, myClubSide: 'VISITA',
      matchType: 'FRIENDLY', homeLineupReady: true, awayLineupReady: false,
      homeParticipationConfirmed: false, awayParticipationConfirmed: false,
      homeResultConfirmed: false, awayResultConfirmed: false,
      estado: 'CREADO', startedAt: null as string | null, closePending: false,
      matchTeams: [{id: 1, esLocal: true, goles: 0, team: {id: 10, nombre: 'Casa QA7'}},
        {id: 2, esLocal: false, goles: 0, team: {id: 11, nombre: 'Visita QA7'}}],
      players: local, events: [] as Record<string, unknown>[], validationStatus:'PENDING', finalScoreLocal:0, finalScoreAway:0,
    };
    const calls: string[] = [];
    await page.route('**/api/v1/matches/club-challenges', route => json(route, [response]));
    await page.route('**/api/v1/social/notifications/ath-flow', route => json(route, [
      {id: 91, type: 'INVITACION_PARTIDO', title: 'Desafío entre clubes', message: 'Casa QA7 te desafía',
        contextType: 'CLUB_CHALLENGE', contextId: 64, read: false, createdAt: new Date().toISOString()},
    ]));
    await page.route('**/api/v1/social/match-invites/by-match/64', route => json(route, []));
    await page.route('**/api/v1/matches/64', route => json(route, response));
    await page.route('**/api/v1/matches/64/club-management', route => json(route, response));
    await page.route('**/api/v1/matches/64/club-challenge', route => {
      calls.push('accept');
      expect(route.request().postDataJSON()).toEqual({accept: true});
      response = {...response, clubChallengeStatus:'ACCEPTED', players: [...local, ...visitor]};
      return json(route, response);
    });
    await page.route('**/api/v1/matches/64/club-lineup', route => {
      calls.push('lineup');
      const starters = visitor.slice(0,5).map(player => player.player.atletaUuid);
      expect(route.request().postDataJSON()).toEqual({starterUuids: starters});
      response = {...response, awayLineupReady: true, players: [...local, ...visitor.map((player,index) => ({...player, starter:index<5}))]};
      return json(route, response);
    });
    await page.route('**/api/v1/matches/64/status?*', route => {
      const status = new URL(route.request().url()).searchParams.get('status');
      calls.push(status === 'FINALIZADO' ? 'finish' : 'start');
      if (status === 'FINALIZADO') {
        expect(response.homeResultConfirmed && response.awayResultConfirmed).toBe(true);
        response = {...response, estado:'FINALIZADO', closePending:false, validationStatus:'VALID'};
      } else {
        expect(status).toBe('INICIADO');
        response = {...response, estado:'INICIADO', startedAt:new Date(Date.now()-90*60*1000).toISOString(), closePending: true, homeParticipationConfirmed:true};
      }
      return json(route, response);
    });
    await page.route('**/api/v1/matches/64/club-participation', route => {
      calls.push('played');
      expect(route.request().postDataJSON()).toEqual({playedUuids: visitor.slice(0,6).map(player => player.player.atletaUuid)});
      response = {...response, awayParticipationConfirmed:true, players:response.players.map(player=>({...player, played: player.teamSide==='LOCAL' || visitor.slice(0,6).some(member=>member.player.atletaUuid===player.player.atletaUuid)}))};
      return json(route,response);
    });
    await page.route('**/api/v1/matches/events', route => {
      calls.push('goal');
      expect(route.request().postDataJSON()).toMatchObject({matchId:64, playerUuid:'ath-flow', teamId:11, eventType:'GOL'});
      response = {...response, events:[{id:77,eventType:'GOL',player:visitor[0].player,team:visitor[0].team,confirmedByLocal:false,confirmedByVisitante:true}]};
      return route.fulfill({status:204});
    });
    await page.route('**/api/v1/ratings/player/ath-flow/overall', route => json(route,{playerProfileId:'ath-flow',hybridOVR:82.5}));
    await page.route('**/api/v1/matches/64/close/preview', route => json(route,{matchId:64,finalScoreLocal:0,finalScoreAway:width===390?1:0,players:[{playerUuid:'ath-flow',estimatedXp:12,currentHybridOvr:80}]}));
    await page.route('**/api/v1/matches/64/club-result-confirmation', route => {
      calls.push('result');
      expect(route.request().postDataJSON()).toEqual({finalScoreLocal:0,finalScoreAway:width===390?1:0});
      response = {...response, awayResultConfirmed:true, finalScoreAway:width===390?1:0};
      return json(route,response);
    });
    await page.goto('/matches');
    await expect(page.getByRole('button',{name:'Responder desafío'})).toBeVisible();
    await page.goto('/social');
    await expect(page.getByRole('button',{name:'Abrir desafío'})).toBeVisible();
    await page.getByRole('button',{name:'Abrir desafío'}).click();
    await expect(page).toHaveURL(/\/matches\/64/);
    const panel=page.locator('app-club-match-management');
    await expect(panel.getByRole('button',{name:'Aceptar desafío'})).toBeVisible();
    await capture(page,'qa7-club-01-visitor-challenge.png');
    await panel.getByRole('button',{name:'Aceptar desafío'}).click();
    const lineup = panel.getByRole('button',{name:'Guardar alineación'});
    await expect(lineup).toBeDisabled();
    await expect(panel.getByRole('checkbox',{name:/Titular: Casa-/})).toHaveCount(0);
    for (let i=0;i<5;i++) await panel.getByRole('checkbox',{name:'Titular: Visita-'+i}).check();
    await expect(panel.getByRole('checkbox',{name:'Titular: Visita-5'})).toBeDisabled();
    await lineup.click();
    await expect(panel.getByText('Alineación lista')).toHaveCount(2);
    await capture(page,'qa7-club-02-visitor-lineup.png');
    await page.getByRole('button',{name:'Iniciar partido'}).click();
    await expect(panel.getByRole('heading',{name:'Participación real'})).toBeVisible();
    for(let i=0;i<6;i++) await panel.getByRole('checkbox',{name:'Jugó: Visita-'+i}).check();
    await panel.getByRole('button',{name:'Confirmar quiénes jugaron'}).click();
    const openActa = page.getByRole('button',{name:'Abrir acta de cierre'});
    await expect(openActa).toBeEnabled();
    await openActa.click();
    await expect(page).toHaveURL(/\/matches\/64\/close/);
    await expect(page.getByRole('heading',{name:'Registrar resultado'})).toBeVisible();
    if(width===390) {
      await page.locator('.score-editor').getByRole('button',{name:'Sumar gol a Visita QA7'}).click();
      await page.locator('.players-table').getByRole('button',{name:'Sumar gol a Visita-0'}).click();
    }
    await page.getByRole('button',{name:'Ir al resumen'}).click();
    await page.getByRole('button',{name:'Enviar a validación'}).click();
    const acta = page.locator('app-match-close-page');
    const review = acta.locator('app-club-match-management');
    if(width===390) {
      await expect(acta.getByText('1 evento pendiente')).toBeVisible();
      await expect(review.getByRole('button',{name:'Confirmar marcador final'})).toHaveCount(0);
      await expect(acta.getByRole('button',{name:'Registrar goles adicionales'})).toHaveCount(0);
      await capture(page,'qa8-club-03-event-pending-'+width+'.png');
      response = {...response,events:response.events.map(event=>({...event,confirmedByLocal:true}))};
      await review.getByRole('button',{name:'Actualizar estado de ambos clubes'}).click();
    }
    await expect(review.getByText(new RegExp('Marcador a confirmar: 0 . '+(width===390?'1':'0')))).toBeVisible();
    await expect(acta.getByRole('button',{name:'Finalizar y aplicar recompensas'})).toHaveCount(0);
    await review.getByRole('button',{name:'Confirmar marcador final'}).click();
    await expect(review.getByRole('button',{name:'Resultado confirmado'})).toBeDisabled();
    await expect(page).toHaveURL(/\/matches\/64\/close/);
    await expect(acta.getByText('Visita · Confirmado')).toBeVisible();
    await expect(acta.getByText('Local · Pendiente')).toBeVisible();
    await capture(page,'qa8-club-03-awaiting-rival-'+width+'.png');
    response = {...response,homeResultConfirmed:true};
    await review.getByRole('button',{name:'Actualizar estado de ambos clubes'}).click();
    await expect(acta.getByRole('heading',{name:'Resultado acordado'})).toBeVisible();
    await expect(acta.getByRole('button',{name:'Finalizar y aplicar recompensas'})).toBeEnabled();
    await expect(acta.locator('.xp-number').first()).toContainText('+12');
    await capture(page,'qa8-club-04-agreed-'+width+'.png');
    await acta.getByRole('button',{name:'Finalizar y aplicar recompensas'}).click();
    await expect(acta.getByRole('heading',{name:'Partido finalizado'})).toBeVisible();
    await expect(acta.getByLabel('OVR personal actualizado')).toContainText(/82[.,]5/);
    await expect(acta.getByLabel('OVR personal actualizado')).toContainText(/\+2[.,]5/);
    await expect(acta.getByRole('button',{name:'Finalizar y aplicar recompensas'})).toHaveCount(0);
    await capture(page,'qa8-club-05-finalized-'+width+'.png');
    await page.reload();
    await expect(acta.getByRole('heading',{name:'Partido finalizado'})).toBeVisible();
    await expect(acta.getByLabel('OVR personal actualizado')).toContainText(/82[.,]5/);
    await expect(acta.getByText(/Antes del cierre:/)).toHaveCount(0);
    await expect(acta.getByRole('button',{name:'Finalizar y aplicar recompensas'})).toHaveCount(0);
    expect(calls).toEqual(['accept','lineup','start','played',...(width===390?['goal']:[]),'result','finish']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('permite reintentar la carga de canchas guardadas', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/fields/search?*';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/matches/venues/new');
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudieron cargar las canchas guardadas' })).toBeVisible();
    await page.unroute(pattern);
    await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudieron cargar las canchas guardadas' })).toHaveCount(0);
    await expect(page.getByLabel('Canchas guardadas').getByRole('option', { name: /Cancha Central/ })).toHaveCount(1);
  });

  test('permite seleccionar coordenadas de cancha con teclado', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await installFlowFixture(page);
    await page.goto('/matches/venues/new');
    await page.getByLabel('Latitud', { exact: true }).fill('-36.82');
    await page.getByLabel('Longitud', { exact: true }).fill('-73.05');
    const button = page.getByRole('button', { name: 'Usar coordenadas' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Coordenadas seleccionadas: -36.82 / -73.05')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Coordenadas seleccionadas.' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('la búsqueda de canchas se abre al recibir foco por teclado', async ({ page }) => {
    await installFlowFixture(page);
    await page.goto('/matches/create');
    await page.getByRole('button', { name: 'Enfrentamiento Interno' }).click();
    const search = page.getByLabel('Buscar cancha');
    await search.focus();
    await expect(page.getByRole('button', { name: /Cancha Central/ })).toBeVisible();
  });
  test('catálogo de canchas usa páginas acotadas y no promete reserva en 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await installFlowFixture(page);
    const pages: number[] = [];
    let legacyCalls = 0;
    await page.route('**/api/v1/fields?*', async route => {
      legacyCalls++;
      await route.fulfill({ status: 500, json: {} });
    });
    await page.route('**/api/v1/fields/search?*', async route => {
      const params = new URL(route.request().url()).searchParams;
      const index = Number(params.get('page'));
      pages.push(index);
      expect(Number(params.get('size'))).toBeLessThanOrEqual(50);
      await route.fulfill({ json: { items: [{
        id: index + 100, nombre: index === 0 ? 'Cancha OSM Primera' : 'Cancha OSM Segunda',
        direccion: 'Dirección no informada', ciudad: 'Concepción', latitud: -36.82, longitud: -73.05,
        activo: true, source: 'OSM', access: 'UNKNOWN', verification: 'LISTED_NOT_VERIFIED', availability: 'UNKNOWN',
      }], page: index, size: 20, hasMore: index === 0 } });
    });
    await page.goto('/matches/create');
    await page.getByRole('button', { name: 'Enfrentamiento Interno' }).click();
    await page.getByLabel('Buscar cancha').focus();
    await expect(page.getByRole('button', { name: /Cancha OSM Primera/ })).toBeVisible();
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await expect(page.getByRole('button', { name: /Cancha OSM Segunda/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Cancha OSM Primera/ })).toHaveCount(0);
    await expect(page.getByText('El catálogo indica ubicaciones, no horarios ni reservas.', { exact: false })).toBeVisible();
    expect(pages).toEqual([0, 1]);
    expect(legacyCalls).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('creación de partido conserva validación y navegación en escritorio', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await installFlowFixture(page);
    await page.goto('/matches/create');
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await page.getByRole('button', { name: 'Enfrentamiento Interno' }).click();
    await selectFutureSchedule(page);
    await selectVenue(page);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Seleccionar todos' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('Paso 3 de 3 · Confirmar')).toBeVisible();
    expect((await page.locator('app-matches-create-page app-metallic-card').boundingBox())!.width).toBeGreaterThanOrEqual(600);
    await expect(page.locator('p').filter({ hasText: /^Fecha:/ })).toContainText(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/);
    await expect(page.getByRole('button', { name: 'Enviar invitaciones' })).toBeVisible();
    await capture(page, '10-confirmacion-desktop.png');
  });

  test('controles compartidos exponen foco, estado deshabilitado y regreso consistente', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    await page.goto('/matches');
    await page.getByRole('button', { name: 'Crear primer partido', exact: true }).click();
    await expect(page).toHaveURL(/\/matches\/create$/);

    const modality = page.getByLabel('Modalidad', { exact: true });
    await expect(modality).toBeVisible();
    await expect(modality).toHaveValue('CINCO_VS_CINCO');

    const continueButton = page.getByRole('button', { name: 'Continuar' });
    await expect(continueButton).toBeDisabled();
    expect(await continueButton.evaluate(element => getComputedStyle(element).opacity)).toBe('0.38');
    expect((await continueButton.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const matchesTab = page.locator('app-matches-create-page .metallic-bottom-nav__item--active');
    await expect(matchesTab).toHaveAttribute('aria-current', 'page');
    await page.locator('app-matches-create-page .metallic-bottom-nav__item').first().focus();
    await page.keyboard.press('Tab');
    await expect(matchesTab).toBeFocused();
    await expect.poll(() => matchesTab.evaluate(element => {
      const style = getComputedStyle(element);
      return { visible: element.matches(':focus-visible'), color: style.outlineColor, style: style.outlineStyle, width: style.outlineWidth };
    })).toEqual({ visible: true, color: 'rgb(255, 255, 255)', style: 'solid', width: '2px' });

    await page.getByRole('button', { name: 'Volver', exact: true }).click();
    await expect(page).toHaveURL(/\/matches$/);
    await expect(page.locator('app-matches-hub-page:not(.ion-page-hidden) :focus')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement;
      return el?.matches('.matches-create-quick, [role="tab"][aria-selected="true"]') ?? false;
    })).toBe(true);
  });

  test('agenda vacía ofrece una acción principal en móvil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/matches');
      const agenda = page.getByRole('tabpanel', { name: 'Agenda' });
      await expect(agenda.getByRole('status').filter({ hasText: 'Sin partidos próximos' })).toBeVisible();
      const createFirstMatch = page.getByRole('button', { name: 'Crear primer partido' });
      await expect(createFirstMatch).toBeVisible();
      expect((await createFirstMatch.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await capture(page, `matches-empty-${viewport.width}.png`);
      if (viewport.width === 390) {
        await createFirstMatch.click();
        await expect(page).toHaveURL(/\/matches\/create$/);
        await page.goBack();
      }
    }
  });

  test('agenda con partido próximo abre su estado en móvil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/matches/by-player-or-creator/ath-flow', route => json(route, [matchResponse('CREADO')]));
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/matches');
      const match = page.locator('.matches-item').first();
      await expect(match).toBeVisible();
      await expect(match).toContainText('Atleta Dev FC vs Atleta Rival');
      await expect(match).toContainText('Confirmado');
      const openState = match.getByRole('button', { name: 'Ver estado' });
      await expect(openState).toBeVisible();
      await capture(page, `matches-upcoming-${viewport.width}.png`);
      await openState.click();
      await expect(page).toHaveURL(/\/matches\/64$/);
      await page.goto('/matches');
    }
  });

  test('la ayuda de secciones compartidas conserva contraste y tamaño legible', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/matches/create');
      const description = page.locator('.metallic-form-section__description').first();
      await expect(description).toBeVisible();
      const styles = await description.evaluate(element => ({
        color: getComputedStyle(element).color,
        fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
      }));
      expect(styles.color).toBe('rgb(174, 186, 200)');
      expect(styles.fontSize).toBeGreaterThanOrEqual(13);
      await page.screenshot({
        path: join(homeReviewDirectory, `shared-form-description-${viewport.width}.png`),
        fullPage: true,
      });
    }
  });

  test('documenta partido confirmado y cierre conservando navegacion', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = await installFlowFixture(page);
    await page.goto('/matches/64');

    await page.goto('/matches/history');
    const historyTab = page.getByRole('tab', { name: 'Historial' });
    const upcomingTab = page.getByRole('tab', { name: 'Agenda' });
    await expect(historyTab).toHaveAttribute('aria-selected', 'true');
    await historyTab.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(upcomingTab).toBeFocused();
    await expect(upcomingTab).toHaveAttribute('aria-selected', 'true');
    await page.goto('/matches/64');
    await expect(page.getByText('Estado del partido')).toBeVisible();
    await expect(page.getByText(/Confirmados 10/)).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.locator('ion-toast.atleta-notification-toast')).toBeHidden();
    await expect(page.locator('app-metallic-bottom-nav')).toBeVisible();
    await capture(page, '04-partido-confirmado-mobile.png');

    fixture.setStatus('INICIADO');
    await page.goto('/matches/64/close');
    await expect(page.getByText('Ajustes rápidos')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Pasos del cierre' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('list', { name: 'Pasos del cierre' }).getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('list', { name: 'Pasos del cierre' }).getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Atleta Dev FC' })).toBeVisible();
    await expect(page.locator('app-metallic-bottom-nav')).toBeVisible();
    const goalButton = page.locator('.players-table').getByRole('button', { name: /Sumar gol a/ }).first();
    const scoreButton = page.locator('.score-editor').getByRole('button', { name: /Sumar gol a/ }).first();
    const scoreButtonBox = await scoreButton.boundingBox();
    expect(scoreButtonBox!.width).toBeGreaterThanOrEqual(44);
    expect(scoreButtonBox!.height).toBeGreaterThanOrEqual(44);
    const goalButtonBox = await goalButton.boundingBox();
    expect(goalButtonBox!.width).toBeGreaterThanOrEqual(44);
    expect(goalButtonBox!.height).toBeGreaterThanOrEqual(44);
    await capture(page, '05-cierre-partido-mobile.png');
    await page.getByRole('button', { name: 'Ir al resumen' }).click();
    await page.getByRole('button', { name: 'Ver recompensas' }).click();
    await expect(page.getByRole('heading', { name: 'XP estimada' })).toBeVisible();
    await expect(page.locator('app-xp-reward-card .xp-item').first()).toContainText('XP estimada');
    await expect(page.locator('app-xp-reward-card .xp-level-up, app-xp-reward-card .xp-bar')).toHaveCount(0);
    await capture(page, '07-recompensas-mobile.png');
  });

  test('detalle prioriza estado y siguiente acción por etapa del partido', async ({ page }) => {
    const fixture = await installFlowFixture(page);
    await page.goto('/matches/64');
    await expect(page.getByRole('heading', { name: 'Resumen del partido' })).toBeVisible();
    await expect(page.locator('.match-flow__step--active')).toContainText('Listo');
    await expect(page.getByRole('button', { name: 'Iniciar partido' })).toBeVisible();

    fixture.setStatus('INICIADO');
    await page.goto('/matches/64');
    await expect(page.locator('.match-flow__step--active')).toContainText('Cerrar');
    await expect(page.getByRole('button', { name: 'Cierre del Partido' })).toBeEnabled();

    fixture.setStatus('FINALIZADO');
    await page.goto('/matches/64');
    await expect(page.getByRole('heading', { name: 'Partido finalizado' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar partido' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ir a votación MVP' })).toBeVisible();
  });

  test('abrir cierre antes de iniciar bloquea cambios y no inicia el partido', async ({ page }) => {
    await installFlowFixture(page);
    const writes: string[] = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.includes('/matches/64') && !path.endsWith('/close/preview') && request.method() !== 'GET') {
        writes.push(request.method());
      }
    });

    await page.goto('/matches/64/close');
    await expect(page.getByRole('alert')).toContainText('Debes iniciar el partido antes de cerrarlo.');
    await expect(page.getByRole('button', { name: 'Confirmar cierre del partido' })).toHaveCount(0);
    expect(writes).toEqual([]);
  });
  test('cierre exige cuadrar los goles asignados con el marcador', async ({ page }) => {
    const fixture = await installFlowFixture(page);
    fixture.setStatus('INICIADO');
    await page.goto('/matches/64/close');

    const continueButton = page.getByRole('button', { name: 'Ir al resumen' });
    await expect(continueButton).toBeEnabled();
    await page.locator('.score-editor').getByRole('button', { name: 'Sumar gol a Atleta Dev FC' }).click();
    await expect(page.getByText('Para cerrar el acta, los goles asignados deben coincidir con el marcador. Un 0-0 también es válido.')).toBeVisible();
    await expect(continueButton).toBeDisabled();
    await page.locator('.players-table').getByRole('button', { name: 'Sumar gol a CapitanDev' }).click();
    await expect(continueButton).toBeEnabled();
  });
  test('solo el creador puede editar goles y confirmar el cierre', async ({ page }) => {
    const fixture = await installFlowFixture(page);
    fixture.setStatus('INICIADO');
    fixture.setCreatorUuid('ath-other');
    const writes: string[] = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.includes('/matches/64') && !path.endsWith('/close/preview') && request.method() !== 'GET') {
        writes.push(request.method());
      }
    });

    await page.goto('/matches/64/close');
    await expect(page.getByText('Solo el creador del partido puede editar goles.')).toBeVisible();
    await expect(page.locator('.players-table').getByRole('button', { name: /Sumar gol a/ }).first()).toBeDisabled();
    await page.getByRole('button', { name: 'Ir al resumen' }).click();
    await page.getByRole('button', { name: 'Ver recompensas' }).click();
    await expect(page.getByRole('button', { name: 'Confirmar cierre del partido' })).toBeDisabled();
    expect(writes).toEqual([]);
  });
  test('ajustes anuncia errores de validación sin enviar datos', async ({ page }) => {
    await installFlowFixture(page);
    await page.goto('/player/settings');
    await page.getByRole('button', { name: 'Actualizar contrasena' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'al menos 8 caracteres' })).toBeVisible();
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Escribe ELIMINAR' })).toBeVisible();
  });

  test('estadísticas anuncia fallos y recupera los datos al reintentar', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/matches/by-player*/ath-flow';
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
      await page.goto('/stats');
      await expect(page.getByRole('alert')).toContainText('No se pudieron cargar las estadísticas');
      await expect(page.getByText('Juega o cierra partidos')).toHaveCount(0);
      await page.unroute(pattern);
      const retry = page.getByRole('button', { name: 'Reintentar' });
      await retry.focus();
      await expect(retry).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByText('Juega o cierra partidos', { exact: false })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });

  test('perfil sin datos reales no muestra estadísticas ni trofeos de ejemplo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    await page.goto('/player/profile');
    await expect(page.getByText('Aún no hay estadísticas', { exact: true })).toBeVisible();
    await expect(page.getByText('No hay trofeos disponibles.')).toBeVisible();
    await expect(page.locator('.achievement-card')).toHaveCount(0);
    await expect(page.locator('app-metallic-role-hexagon')).toHaveCount(0);
  });

  test('Inicio permite abrir integrantes de equipo en móvil', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    await page.goto('/home');
    const team = page.getByRole('button', { name: 'Ver integrantes de Atleta Dev FC' });
    await team.click();
    await expect(page).toHaveURL(/\/teams\/10$/);
    await expect(page.getByRole('heading', { name: 'Plantel activo' })).toBeVisible();
    await expect(page.locator('.team-member').first()).toBeVisible();
  });
  test('perfil indica cuando no puede cargar el historial', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/matches/by-player*/ath-flow', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto('/player/profile');
    await expect(page.getByRole('alert')).toHaveText('No pudimos cargar las estadísticas.');
    await expect(page.locator('.competition-metrics')).toHaveCount(0);
  });
  test('Inicio recibe y responde invitaciones de equipo y permite abrir Social', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installFlowFixture(page);
    const request = { id: 11, type: 'TEAM_INVITE', status: 'PENDIENTE', requesterUuid: 'a', requesterAlias: 'Ana', targetUuid: 'ath-flow', targetAlias: 'CapitanDev', teamId: 7, teamName: 'Azules' };
    let accepted = false;
    await page.route('**/api/v1/social/team-invites/ath-flow', route => json(route, accepted ? [] : [request]));
    await page.route('**/api/v1/social/team-invites/11/decision', async route => {
      expect(route.request().method()).toBe('PUT');
      expect(route.request().postDataJSON()).toMatchObject({ actorUuid: 'ath-flow', accept: true });
      accepted = true;
      await json(route, { ...request, status: 'ACEPTADA' });
    });
    await page.goto('/home');
    await expect(page.locator('.home-invitations > strong')).toHaveText('1');
    await page.getByRole('button', { name: 'Aceptar invitación a Azules', exact: true }).click();
    await expect(page.locator('.home-invitations > strong')).toHaveText('0');
    await expect(page.getByText('Invitación aceptada.', { exact: true })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Navegación inferior' });
    await nav.getByRole('button', { name: 'Social', exact: true }).click();
    await expect(page).toHaveURL(/\/social$/);
    await expect(page.locator('app-social-page:visible').getByRole('button', { name: 'Social', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('rechazar una invitación de equipo actualiza el contador sin aceptar la membresía', async ({ page }) => {
    await installFlowFixture(page);
    let rejected = false;
    const invite = { id: 18, type: 'TEAM_INVITE', status: 'PENDIENTE', targetUuid: 'ath-flow', teamId: 7, teamName: 'Azules' };
    await page.route('**/api/v1/social/team-invites/ath-flow', route => json(route, rejected ? [] : [invite]));
    await page.route('**/api/v1/social/team-invites/18/decision', async route => {
      expect(route.request().method()).toBe('PUT');
      expect(route.request().postDataJSON()).toMatchObject({ actorUuid: 'ath-flow', accept: false });
      rejected = true;
      await json(route, { ...invite, status: 'RECHAZADA' });
    });
    await page.goto('/home');
    await expect(page.locator('.home-invitations > strong')).toHaveText('1');
    await page.getByRole('button', { name: 'Rechazar invitación a Azules' }).click();
    await expect(page.getByText('Invitación rechazada.', { exact: true })).toBeVisible();
    await expect(page.locator('.home-invitations > strong')).toHaveText('0');
    await expect(page.getByRole('button', { name: 'Ver integrantes de Azules' })).toHaveCount(0);
  });

  test('social distingue acciones y áreas táctiles con invitaciones en móvil', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await installFlowFixture(page);
    const request = { id: 1, status: 'PENDIENTE', requesterUuid: 'a', requesterAlias: 'Ana', targetUuid: 'ath-flow', targetAlias: 'CapitanDev', teamId: 7, teamName: 'Azules', matchId: 42 };
    await page.route('**/api/v1/social/friendships/ath-flow', route => json(route, [{ ...request, type: 'FRIENDSHIP' }]));
    await page.route('**/api/v1/social/team-invites/ath-flow', route => json(route, [{ ...request, type: 'TEAM_INVITE' }]));
    await page.route('**/api/v1/social/match-invites/ath-flow', route => json(route, [{ ...request, type: 'MATCH_INVITE' }]));
    await page.goto('/social');
    for (const [tab, name] of [['Amigos', 'Aceptar solicitud de Ana'], ['Equipos', 'Aceptar invitación a Azules'], ['Partidos', 'Aceptar invitación al partido 42 de Ana']]) {
      await page.getByRole('group', { name: 'Secciones sociales' }).getByRole('button', { name: tab }).click();
      const action = page.getByRole('button', { name, exact: true });
      await expect(action).toBeVisible();
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });

  test('social informa de fallos y permite reintentar sin mostrar listas vacías falsas', async ({ page }) => {
    await installFlowFixture(page);
    const pattern = '**/api/v1/social/friendships/ath-flow';
    await page.route(pattern, route => route.fulfill({ status: 500, json: {} }));
    await page.goto('/social');
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudo cargar la actividad social.' })).toBeVisible();
    await expect(page.getByText('No hay actividad por ahora.')).toHaveCount(0);
    await page.unroute(pattern);
    await page.getByRole('button', { name: 'Reintentar carga social' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudo cargar la actividad social.' })).toHaveCount(0);
    await expect(page.getByText('No hay actividad por ahora.')).toBeVisible();
  });
  test('social permite recorrer secciones en móvil y escritorio sin desbordamiento', async ({ page }) => {
    await installFlowFixture(page);
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto('/social');
      const sections = page.getByRole('group', { name: 'Secciones sociales' });
      for (const name of ['Actividad', 'Amigos', 'Equipos', 'Partidos']) {
        const button = sections.getByRole('button', { name });
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      }
    }
  });
  test('equipo y perfiles públicos conservan jerarquía, datos y navegación', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/teams/10', route => json(route, {
      id: 10,
      nombre: 'Atleta Dev FC',
      anioFundacion: 2026,
      stats: { partidosJugados: 3, partidosGanados: 1, puntos: 3, diferenciagoles: 2 },
    }));

    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/teams/10');
      await expect(page.getByRole('heading', { name: 'Atleta Dev FC' })).toBeVisible();
      const captain = page.getByRole('img', { name: 'Capitán del equipo' });
      await captain.scrollIntoViewIfNeeded();
      await expect(captain).toBeVisible();
      await expect(page.locator('.team-member').first()).toContainText('Delantero');
      expect((await page.getByRole('button', { name: 'Volver', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await page.locator('.team-member').first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await page.goto('/players/ath-flow');
      await expect(page.getByRole('heading', { name: 'CapitanDev' })).toBeVisible();
      await expect(page.getByText('Delantero')).toBeVisible();
      expect((await page.getByRole('button', { name: 'Volver', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }

  });
  test('equipo y jugador público diferencian estados vacíos', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/teams/10', route => json(route, { id: 10, nombre: 'Atleta Dev FC' }));
    await page.route('**/api/v1/teams/10/members/active', route => json(route, []));
    await page.route('**/api/v1/player-profiles/ath-empty/public', route =>
      json(route, { ...playerProfile(), atletaUuid: 'ath-empty', alias: 'Sin posiciones', positions: [] }));

    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/teams/10');
      await expect(page.getByText('No hay integrantes activos.')).toBeVisible();
      await page.goto('/players/ath-empty');
      await expect(page.getByText('Sin posiciones publicadas.')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
  test('Jugar prioriza crear partido y conserva la opción de crear equipo', async ({ page }) => {
    await installFlowFixture(page);
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/sessions/create');
      await expect(page.getByRole('heading', { name: 'Jugar' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Crear partido' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Crear equipo' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await page.getByRole('button', { name: 'Crear equipo' }).click();
      await expect(page.getByLabel('Nombre del equipo')).toBeVisible();
      await page.goto('/sessions/create');
      await page.getByRole('button', { name: 'Crear partido' }).click();
      await expect(page).toHaveURL(/\/matches\/create$/);
    }
  });
  test('ranking permite filtrar posiciones en móvil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    for (const viewport of [
      { width: 320, height: 760 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/leaderboard');
      await page.getByRole('group', { name: 'Clasificar por' }).getByRole('button', { name: 'Posición', exact: true }).click();
      const group = page.getByRole('group', { name: 'Filtro de posiciones' });
      const buttons = group.getByRole('button');
      await expect(buttons.first()).toBeVisible();
      await buttons.first().click();
      await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await capture(page, `ranking-filtered-${viewport.width}.png`);
    }
  });
  test('estadísticas distingue la ausencia de datos y se adapta a móvil y escritorio', async ({ page }) => {
    await installFlowFixture(page);
    await page.route('**/api/v1/ratings/player/ath-flow/overall', route =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
    await page.route('**/api/v1/ratings/player/ath-flow', route =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));

    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/stats');
      await expect(page.getByText('Aún no hay ratings por rol para mostrar.')).toBeVisible();
      await expect(page.getByText('Juega o cierra partidos para construir historial competitivo.')).toBeVisible();
      await expect(page.getByText('No se pudieron cargar las estadísticas. Inténtalo de nuevo.')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
  test('estadísticas informa fallos de carga y permite reintentar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await installFlowFixture(page);
    await page.route('**/api/v1/ratings/player/ath-flow/overall', route =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto('/stats');
    await expect(page.getByText('No se pudieron cargar las estadísticas. Inténtalo de nuevo.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
  test('detalle conserva navegación en estados creado, en juego y finalizado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = await installFlowFixture(page);
    for (const status of ['CREADO', 'INICIADO', 'FINALIZADO']) {
      fixture.setStatus(status);
      await page.goto('/matches/64');
      await expect(page.getByText('Estado del partido')).toBeVisible();
      await expect(page.locator('app-metallic-bottom-nav')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
  test('votación cerrada muestra al MVP y no invita a votar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const fixture = await installFlowFixture(page);
    fixture.setStatus('FINALIZADO');
    await page.route('**/api/v1/matches/64/mvp', route => json(route, { ...mvpState(), open: false, winnerAlias: 'Jugador2' }));
    await page.goto('/matches/64/mvp-vote');
    await expect(page.getByText('Toca un jugador para votar.')).toHaveCount(0);
    await expect(page.locator('.winner-banner')).toContainText('Jugador2');
    await expect(page.locator('app-player-vote-card')).toHaveCount(0);
  });
  test('MVP anuncia errores y permite votar por nombre tras reintentar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    const fixture = await installFlowFixture(page);
    fixture.setStatus('FINALIZADO');
    let requests = 0;
    let votes = 0;
    await page.route('**/api/v1/matches/64/mvp', route => {
      requests++;
      return requests === 1 ? route.fulfill({ status: 503, json: {} }) : json(route, mvpState());
    });
    await page.route('**/api/v1/matches/64/mvp/vote', route => {
      votes++;
      return json(route, { ...mvpState(), myVote: 'ath-1' });
    });
    await page.goto('/matches/64/mvp-vote');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    const vote = page.getByRole('button', { name: /^Votar por / }).first();
    await expect(vote).toBeVisible();
    expect((await vote.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await vote.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => votes).toBe(1);
  });

  test('documenta votacion MVP responsive en escritorio', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const fixture = await installFlowFixture(page);
    fixture.setStatus('FINALIZADO');
    await page.goto('/matches/64/mvp-vote');

    await expect(page.getByRole('heading', { name: 'Jugador del Partido' })).toBeVisible();
    await expect(page.getByText('Votos registrados: 3/10')).toBeVisible();
    await expect(page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)')).toHaveCount(1);
    await expect(page.locator('app-metallic-bottom-nav')).toBeVisible();
    await capture(page, '06-votacion-mvp-desktop.png');
  });
});

async function installFlowFixture(page: Page): Promise<{
  setStatus: (status: string) => void;
  setCreatorUuid: (uuid: string) => void;
}> {
  let matchStatus = 'CREADO';
  let creatorUuid = 'ath-flow';
  await page.route('**/assets/app-config.json', route => json(route, {
    apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'development',
  }));
  await page.addInitScript(() => {
    const session = {
      user: { atletaUuid: 'ath-flow', email: 'flow@atleta.local', nombre: 'CapitanDev' },
      tokens: { accessToken: 'flow-test-token' },
    };
    localStorage.setItem('atleta.dev.access-token', 'flow-test-token');
    localStorage.setItem('atleta.dev.auth-session', JSON.stringify(session));
  });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;

    if (path.endsWith('/athletes/ath-flow')) {
      await json(route, {
        atletaUuid: 'ath-flow',
        email: 'flow@atleta.local',
        nombre: 'CapitanDev',
        genero: 'MASCULINO',
        createdAt: '2026-01-01T00:00:00Z',
      });
      return;
    }
    if (path.endsWith('/player-profiles/ath-flow')) {
      await json(route, playerProfile());
      return;
    }
    if (/\/player-profiles\/[^/]+\/public$/.test(path)) {
      const pathSegments = path.split('/');
      const uuid = pathSegments[pathSegments.length - 2] ?? 'unknown';
      await json(route, { ...playerProfile(), atletaUuid: uuid, alias: uuid === 'ath-flow' ? 'CapitanDev' : uuid });
      return;
    }
    if (path.endsWith('/player-profiles/ath-flow/positions')) {
      await json(route, playerProfile().positions);
      return;
    }
    if (path.endsWith('/matches/club-challenges')) { await json(route, []); return; }
    if (path.endsWith('/teams/by-player/ath-flow')) {
      await json(route, [{ id: 10, nombre: 'Atleta Dev FC', anioFundacion: 2026 }]);
      return;
    }
    if (path.endsWith('/teams/10')) {
      await json(route, { id: 10, nombre: 'Atleta Dev FC', anioFundacion: 2026 });
      return;
    }
    if (/\/teams\/[^/]+\/members\/active\/enrichment$/.test(path)) {
      await route.fulfill({ status: 404, json: { status: 404, error: 'Not Found' } });
      return;
    }
    if (path.endsWith('/teams/10/members/active')) {
      await json(route, [...activeMembers(), { playerUuid: 'ath-11', alias: 'Jugador11', rol: 'JUGADOR', primaryPositionId: 1, primaryPositionName: 'Delantero', ovr: 72 }]);
      return;
    }
    if (path.endsWith('/teams/10')) {
      await json(route, { id: 10, nombre: 'Atleta Dev FC', anioFundacion: 2026 });
      return;
    }
    if (path.endsWith('/fields/search')) {
      await json(route, { items: [{ id: 1, nombre: 'Cancha Central', direccion: 'Av. Deportiva 100', ciudad: 'Concepcion', latitud: -36.827, longitud: -73.05, activo: true }], page: 0, size: 20, hasMore: false });
      return;
    }
    if (path.endsWith('/fields/1') || path.endsWith('/fields/nearby')) {
      await json(route, { id: 1, nombre: 'Cancha Central', direccion: 'Av. Deportiva 100', ciudad: 'Concepcion', latitud: -36.827, longitud: -73.05, activo: true });
      return;
    }
    if (path.endsWith('/fields')) {
      await json(route, [{ id: 1, nombre: 'Cancha Central', direccion: 'Av. Deportiva 100', ciudad: 'Concepcion', latitud: -36.827, longitud: -73.05, activo: true }]);
      return;
    }
    if (path.endsWith('/social/match-invites/by-match/64')) {
      await json(route, acceptedInvites());
      return;
    }
    if (path.endsWith('/social/match-invites/ath-flow')) {
      await json(route, []);
      return;
    }
    if (path.endsWith('/matches/64/mvp')) {
      await json(route, mvpState());
      return;
    }
    if (path.endsWith('/matches/64/close/preview')) {
      await json(route, closePreview());
      return;
    }
    if (path.endsWith('/matches/64')) {
      await json(route, matchResponse(matchStatus, creatorUuid));
      return;
    }
    if (path.includes('/ratings/') || path.includes('/positions')) {
      await json(route, []);
      return;
    }

    await json(route, request.method() === 'GET' ? [] : {});
  });

  return {
    setStatus: (status: string) => { matchStatus = status; },
    setCreatorUuid: (uuid: string) => { creatorUuid = uuid; },
  };
}

async function selectFutureSchedule(page: Page): Promise<void> {
  const future = new Date(Date.now() + 90 * 60 * 1000).toISOString().slice(0, 19);
  await page.locator('ion-datetime').evaluate((element, value) => {
    (element as { value: string }).value = value;
    element.dispatchEvent(new CustomEvent('ionChange', { detail: { value }, bubbles: true }));
  }, future);
}

async function selectVenue(page: Page): Promise<void> {
  await page.getByRole('textbox', { name: 'Buscar cancha', exact: true }).click();
  const venue = page.locator('.venue-result').first();
  await expect(venue).toBeVisible();
  await venue.click();
}

async function capture(page: Page, filename: string): Promise<void> {
  const content = page.locator('ion-content').last();
  if (await content.count()) {
    await content.evaluate(async (element) => {
      await (element as HTMLElement & { scrollToTop: (duration?: number) => Promise<void> }).scrollToTop(0);
    });
  }
  await page.locator('ion-toast.atleta-notification-toast').waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
  await page.screenshot({ path: join(captureDirectory, filename), fullPage: true });
}

async function json(route: Route, body: unknown): Promise<void> {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

function contrastRatio(foreground: string, background: string): number {
  const luminance = (color: string): number => {
    const channels = color.match(/\d+(?:\.\d+)?/g)?.slice(0, 3).map(Number);
    if (!channels || channels.length !== 3) {
      throw new Error(`Unsupported RGB color: ${color}`);
    }

    const [red, green, blue] = channels.map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
    (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
}

function playerProfile(): Record<string, unknown> {
  return {
    atletaUuid: 'ath-flow', alias: 'CapitanDev', nombre: 'Capitan Dev', genero: 'MASCULINO', trustScore: 100,
    positions: [
      { id: 1, prioridad: 1, xp: 120, position: { id: 1, nombre: 'Delantero' } },
      { id: 2, prioridad: 2, xp: 90, position: { id: 2, nombre: 'Mediocampo' } },
      { id: 3, prioridad: 3, xp: 60, position: { id: 3, nombre: 'Defensa' } },
    ],
  };
}

function activeMembers(): Array<Record<string, unknown>> {
  return Array.from({ length: 10 }, (_, index) => ({
    playerUuid: index === 0 ? 'ath-flow' : `ath-${index + 1}`,
    alias: index === 0 ? 'CapitanDev' : `Jugador${index + 1}`,
    rol: index === 0 ? 'CAPITAN' : 'JUGADOR',
    primaryPositionId: (index % 3) + 1,
    primaryPositionName: ['Delantero', 'Mediocampo', 'Defensa'][index % 3],
    ovr: 82 - index,
  }));
}

function matchResponse(status: string, creatorUuid = 'ath-flow'): Record<string, unknown> {
  const members = activeMembers();
  return {
    id: 64,
    modalidad: 'CINCO_VS_CINCO',
    matchType: 'INTERNAL',
    categoriaGenero: 'MIXED',
    estado: status,
    fechaHoraProgramada: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    startedAt: status === 'CREADO' ? null : new Date(Date.now() - 90 * 60 * 1000).toISOString(),
    finalizedAt: status === 'FINALIZADO' ? new Date().toISOString() : null,
    latitud: -36.827,
    longitud: -73.05,
    creador: { atletaUuid: creatorUuid, alias: 'CapitanDev', genero: 'MASCULINO' },
    matchTeams: [
      { id: 1, esLocal: true, goles: 0, team: { id: 10, nombre: 'Atleta Dev FC' } },
      { id: 2, esLocal: false, goles: 0, team: { id: 11, nombre: 'Atleta Rival' } },
    ],
    players: members.map((member, index) => ({
      id: index + 1,
      rol: member['rol'],
      confirmado: true,
      teamSide: index < 5 ? 'LOCAL' : 'VISITA',
      player: { atletaUuid: member['playerUuid'], alias: member['alias'], genero: index % 2 ? 'FEMENINO' : 'MASCULINO' },
      team: { id: index < 5 ? 10 : 11, nombre: index < 5 ? 'Atleta Dev FC' : 'Atleta Rival' },
      position: { id: member['primaryPositionId'], nombre: member['primaryPositionName'] },
    })),
    events: [],
    closePending: status === 'INICIADO',
  };
}

function acceptedInvites(): Array<Record<string, unknown>> {
  return activeMembers().slice(1).map((member, index) => ({
    id: index + 1,
    matchId: 64,
    targetUuid: member['playerUuid'],
    targetAlias: member['alias'],
    status: 'ACEPTADA',
    createdAt: new Date().toISOString(),
    respondedAt: new Date().toISOString(),
  }));
}

function closePreview(): Record<string, unknown> {
  return {
    matchId: 64,
    finalScoreLocal: 0,
    finalScoreAway: 0,
    players: activeMembers().map((member, index) => ({
      playerUuid: member['playerUuid'], alias: member['alias'], position: member['primaryPositionName'],
      teamSide: index < 5 ? 'LOCAL' : 'VISITA', goals: 0, estimatedXp: 20, currentHybridOvr: member['ovr'],
    })),
  };
}

function mvpState(): Record<string, unknown> {
  const candidates = activeMembers().map((member) => ({ userId: member['playerUuid'], alias: member['alias'] }));
  return {
    matchId: 64,
    finalizedAt: new Date().toISOString(),
    closesAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    open: true,
    myVote: 'ath-2',
    winnerUserId: null,
    winnerAlias: null,
    candidates,
    tally: candidates.map((candidate, index) => ({ ...candidate, votes: index < 3 ? 1 : 0 })),
  };
}
