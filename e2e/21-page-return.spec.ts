import { expect, type Page, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';
import { enableIonicBackEvents, simulateAndroidBack } from './helpers/ui-helpers';

const active = (page: Page) => page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden, .ion-page-invisible)');
const back = (page: Page) => active(page).getByRole('button', { name: 'Volver', exact: true });
const teamNav = async (page: Page) => {
  const team = active(page).and(page.locator('app-team-detail-page'));
  await expect(team).toBeVisible();
  await expect(active(page)).toHaveCount(1);
  return team.getByRole('navigation', { name: 'Navegación inferior' });
};

for (const width of [320, 360, 390, 1440]) {
  test(`encabezados y áreas táctiles a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await installH0H3Fixture(page, 'data');
    for (const [path, title] of [
      ['/home', 'Inicio competitivo'], ['/matches', 'Partidos'], ['/leaderboard', 'Ranking competitivo'],
      ['/player/profile', 'Perfil del jugador'], ['/teams/10', 'Plantel'], ['/player/settings', 'Ajustes'],
    ]) {
      await page.goto(path);
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-area-inset-top', '28px');
        document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
      });
      const header = active(page).locator('app-page-nav');
      await expect(header.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      const box = (await header.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(28);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (path === '/teams/10' || path === '/player/settings') {
        const button = (await back(page).boundingBox())!;
        expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(48);
      }
    }
  });
}

test('retorno visual y evento Android conservan el origen y el fallback directo', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  await enableIonicBackEvents(page);
  await page.goto('/home');
  const openTeam = active(page).getByRole('button', { name: 'Ver integrantes de Atleta Prueba FC' });
  await openTeam.click();
  await expect(page).toHaveURL(/\/teams\/10$/);
  await expect((await teamNav(page)).getByRole('button', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  await back(page).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(openTeam).toBeFocused();

  await page.goto('/player/profile');
  await active(page).getByRole('button', { name: 'Ajustes' }).click();
  await expect(page).toHaveURL(/\/player\/settings$/);
  await simulateAndroidBack(page);
  await expect(page).toHaveURL(/\/player\/profile$/);

  await page.goto('/matches/64');
  await expect(back(page)).toBeVisible();
  await simulateAndroidBack(page);
  await expect(page).toHaveURL(/\/matches$/);
  await simulateAndroidBack(page);
  await expect(page).toHaveURL(/\/matches$/);
});

test('Plantel conserva la sección de origen y el fallback al recargar', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  await page.goto('/home');
  await active(page).getByRole('button', { name: 'Ver integrantes de Atleta Prueba FC' }).click();
  await expect(page).toHaveURL(/\/teams\/10$/);
  await expect((await teamNav(page)).getByRole('button', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect((await teamNav(page)).getByRole('button', { name: 'Inicio', exact: true })).toHaveAttribute('aria-current', 'page');
  await back(page).click();
  await expect(page).toHaveURL(/\/home$/);

  await page.goto('/social?tab=teams');
  await active(page).getByRole('button', { name: 'Abrir equipo Atleta Prueba FC', exact: true }).click();
  await expect(page).toHaveURL(/\/teams\/10$/);
  await expect((await teamNav(page)).getByRole('button', { name: 'Social', exact: true })).toHaveAttribute('aria-current', 'page');
  await back(page).click();
  await expect(page).toHaveURL(/\/social\?tab=teams$/);

  await page.goto('/teams/10');
  await expect((await teamNav(page)).getByRole('button', { name: 'Perfil', exact: true })).toHaveAttribute('aria-current', 'page');
  await back(page).click();
  await expect(page).toHaveURL(/\/player\/profile$/);
});

test('Partidos conserva la pestaña elegida al volver del detalle', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  await page.goto('/matches?tab=history');
  const upcoming = active(page).getByRole('tab', { name: 'Próximos' });
  await upcoming.click();
  await active(page).getByRole('button', { name: 'Ver estado' }).click();
  await expect(page).toHaveURL(/\/matches\/65$/);
  await back(page).click();
  await expect(page).toHaveURL(/\/matches\?tab=history$/);
  await expect(upcoming).toHaveAttribute('aria-selected', 'true');
});

test('un título largo con texto ampliado cabe a 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/password-reset');
  const header = active(page).locator('app-page-nav');
  const title = header.getByRole('heading', { name: 'Recuperar contraseña' });
  await expect(title).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200%; }' });
  const headerBox = (await header.boundingBox())!;
  const titleBox = (await title.boundingBox())!;
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  await back(page).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('el evento Android cierra la ficha antes de salir de Plantel', async ({ page }) => {
  await installH0H3Fixture(page, 'data');
  await enableIonicBackEvents(page);
  await page.goto('/teams/10');
  await active(page).getByRole('button', { name: 'Ver ficha de Ana' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ficha del jugador' });
  await expect(dialog).toBeVisible();
  await simulateAndroidBack(page);
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/teams\/10$/);
  await simulateAndroidBack(page);
  await expect(page).toHaveURL(/\/player\/profile$/);
});
