import { expect, type Locator, type Page, test } from '@playwright/test';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';

async function setInsets(page: Page, top: number, bottom: number, sides: number) {
  await page.evaluate(({ top, bottom, sides }) => {
    const style = document.documentElement.style;
    style.setProperty('--safe-area-inset-top', `${top}px`);
    style.setProperty('--safe-area-inset-bottom', `${bottom}px`);
    style.setProperty('--safe-area-inset-left', `${sides}px`);
    style.setProperty('--safe-area-inset-right', `${sides}px`);
  }, { top, bottom, sides });
}

function activePage(page: Page) {
  return page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden):not(.ion-page-invisible)');
}

async function expectNoHorizontalOverflow(content: Locator) {
  expect(await content.evaluate(async element => {
    const scroll = await (element as HTMLIonContentElement).getScrollElement();
    return scroll.scrollWidth - scroll.clientWidth;
  })).toBeLessThanOrEqual(1);
}

const viewports = [
  { name: 'gestos simulados', width: 320, top: 28, bottom: 24, sides: 0 },
  { name: 'tres botones simulados', width: 360, top: 28, bottom: 48, sides: 0 },
  { name: 'recorte lateral simulado', width: 390, top: 32, bottom: 24, sides: 12 },
  { name: 'web móvil', width: 390, top: 0, bottom: 0, sides: 0 },
  { name: 'web escritorio', width: 1440, top: 0, bottom: 0, sides: 0 },
];

for (const { name, width, top, bottom, sides } of viewports) {
  test(`las rutas y los footers comparten geometría a ${width}px (${name})`, async ({ page }) => {
    const height = 740;
    await page.setViewportSize({ width, height });
    await installH0H3Fixture(page, 'data');
    const footerHeights: number[] = [];

    for (const path of ['/home', '/matches', '/leaderboard', '/player/profile', '/teams/10']) {
      await page.goto(path);
      if (top) await setInsets(page, top, bottom, sides);
      const route = activePage(page);
      const navigation = route.getByRole('navigation', { name: 'Navegación inferior' });
      await expect(navigation).toBeVisible();
      const content = route.locator('> ion-content');
      const footer = route.locator('> ion-footer');
      const contentBox = (await content.boundingBox())!;
      const footerBox = (await footer.boundingBox())!;
      const navBox = (await navigation.boundingBox())!;

      if (path === '/leaderboard') {
        // The persistent own-position HUD is now a real header outside the
        // scroll container. Validate that it occupies its own safe area, never
        // overlays content or the native footer, and remains visible on scroll.
        const header = route.locator('> ion-header.ranking-status-header');
        const headerBox = (await header.boundingBox())!;
        const rank = header.locator('.leaderboard-current');
        const rankBox = (await rank.boundingBox())!;
        expect(headerBox.y, path).toBeCloseTo(top, 0);
        expect(headerBox.x, path).toBeCloseTo(sides, 0);
        expect(headerBox.width, path).toBeCloseTo(width - sides * 2, 0);
        expect(rankBox.y, path).toBeGreaterThanOrEqual(top);
        expect(rankBox.x, path).toBeGreaterThanOrEqual(sides);
        expect(rankBox.x + rankBox.width, path).toBeLessThanOrEqual(width - sides + 1);
        expect(headerBox.y + headerBox.height, path).toBeCloseTo(contentBox.y, 0);
        expect(rankBox.y + rankBox.height, path).toBeLessThanOrEqual(contentBox.y + 1);
        await content.evaluate(element => (element as HTMLIonContentElement).scrollToBottom(0));
        const rankAfter = (await rank.boundingBox())!;
        expect(rankAfter.y, path).toBeCloseTo(rankBox.y, 0);
      } else {
        expect(contentBox.y, path).toBeCloseTo(top, 0);
      }
      expect(contentBox.x, path).toBeCloseTo(sides, 0);
      expect(contentBox.width, path).toBeCloseTo(width - sides * 2, 0);
      expect(contentBox.y + contentBox.height, path).toBeCloseTo(footerBox.y, 0);
      expect(footerBox.y + footerBox.height, path).toBeCloseTo(height - bottom, 0);
      expect(navBox.y + navBox.height, path).toBeLessThan(height - bottom);
      footerHeights.push(footerBox.height);
      await expectNoHorizontalOverflow(content);

      const lastSection = content.locator(':scope > div').first();
      await content.evaluate(element => (element as HTMLIonContentElement).scrollToBottom(0));
      const end = await lastSection.boundingBox();
      expect(end!.y + end!.height, path).toBeLessThanOrEqual(footerBox.y + 1);
    }

    expect(Math.max(...footerHeights) - Math.min(...footerHeights)).toBeLessThanOrEqual(1);
  });
}

test('autenticación y un formulario largo conservan un scroll con viewport reducido', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.route('**/assets/app-config.json', route => route.fulfill({ json: {
    apiBaseUrl: 'http://127.0.0.1:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'test', uploadsEnabled: false,
  } }));
  const authRoutes = [
    ['/login', 'Iniciar sesión'],
    ['/register', 'Crear cuenta'],
    ['/password-reset', 'Enviar enlace'],
    ['/password-reset?token=fixture', 'Guardar contraseña'],
  ];

  for (const [path, submit] of authRoutes) {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(path);
    await setInsets(page, 28, 48, 0);
    const content = activePage(page).locator('ion-content');
    const button = content.getByRole('button', { name: submit, exact: true });
    await expect(button).toBeVisible();
    expect((await content.boundingBox())!.height).toBeCloseTo(740 - 28 - 48, 0);
    const fields = content.locator('form').locator('input:not([type=hidden]), select, textarea');
    await fields.last().focus();
    await page.setViewportSize({ width: 320, height: 340 });
    await setInsets(page, 28, 0, 0);
    for (const field of await fields.all()) {
      await field.scrollIntoViewIfNeeded();
      await expect(field).toBeInViewport({ ratio: 1 });
    }
    await button.evaluate(element => element.scrollIntoView({ block: 'center' }));
    await expect(button).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(content);
    expect(await page.evaluate(() => {
      const root = document.scrollingElement!;
      return root.scrollHeight - root.clientHeight;
    })).toBe(0);
  }

  await installH0H3Fixture(page, 'data');
  await page.goto('/matches/create');
  await setInsets(page, 28, 0, 0);
  const route = activePage(page);
  const button = route.getByRole('button', { name: 'Continuar' });
  await button.scrollIntoViewIfNeeded();
  const footerBox = (await route.locator('ion-footer').boundingBox())!;
  const buttonBox = (await button.boundingBox())!;
  expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(footerBox.y);
  await expectNoHorizontalOverflow(route.locator('ion-content'));
});

// Desktop viewport emulation alone always made visual and layout height equal.
// Android browser chrome can obscure the bottom while the layout stays taller.
for (const width of [320, 390, 412]) {
  test(`web móvil con barras del navegador muestra las cinco pestañas a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await installH0H3Fixture(page, 'data');
    await page.addInitScript(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: 690 });
    });
    for (const path of ['/matches', '/social', '/home', '/leaderboard', '/player/profile']) {
      await page.goto(path);
      const route = activePage(page);
      const navigation = route.getByRole('navigation', { name: 'Navegación inferior' });
      await expect(navigation).toBeVisible();
      const buttons = navigation.getByRole('button');
      await expect(buttons).toHaveCount(5);
      // Ionic can briefly replace nodes while completing the route transition.
      // Poll actual rendered geometry together, not a transient nth locator.
      await expect.poll(async () => navigation.evaluate(el => {
        const rects = Array.from(el.querySelectorAll('button'), button => button.getBoundingClientRect());
        return rects.length === 5 && rects.every(box => box.height >= 48 && box.bottom <= 690 && box.width > 0);
      }), { message: `${path}: all five controls fit the visible viewport` }).toBe(true);
      await expect.poll(async () => {
        const box = await route.locator('> ion-footer').boundingBox();
        return box ? Math.round(box.y + box.height) : null;
      }).toBe(690);
      await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Object.defineProperty(viewport, 'height', { value: 780, configurable: true });
        viewport.dispatchEvent(new Event('resize'));
      });
      await expect.poll(async () => {
        const box = (await route.locator('> ion-footer').boundingBox())!;
        return Math.round(box.y + box.height);
      }).toBe(780);
    }
  });
}
