import { expect, test } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';
import { installH0H3Fixture } from './helpers/h0-h3-fixture';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = 'assets/icons/atleta-raster-v1';
const out = join(process.cwd(), 'dot-game-hud-20261225');
const assets = readdirSync(join(process.cwd(),'src',base)).filter(n => /^ic_.*_96\.png$/.test(n));
const routes = ['/home','/matches','/social','/leaderboard','/player/profile','/stats','/teams/10','/players/ath-h3','/player/settings','/matches/create','/sessions/create'];

test('HUD - complete icon catalog decodes at 96 px', async ({page}) => {
  await installSquad(page);
  await page.goto('/home');
  expect(assets.length).toBe(65);
  const results = await page.evaluate(async ({assets,base}) => Promise.all(assets.map(async name => {
    const img = new Image();
    img.src = '/' + base + '/' + name;
    try { await img.decode(); return { name,width:img.naturalWidth,height:img.naturalHeight }; }
    catch { return {name,width:0,height:0}; }
  })), {assets,base});
  expect(results.filter(i=>i.width===0 || i.height===0)).toEqual([]);
  expect(results.filter(i=>i.name!=='ic_brand_google_96.png' && (i.width!==96||i.height!==96))).toEqual([]);
  const lowVisibility=await page.evaluate(async ({assets,base}) => {
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
    const ctx=canvas.getContext('2d')!;
    const result:string[]=[];
    for(const name of assets.filter(n=>n!=='ic_brand_google_96.png')){
      const img=new Image();img.src='/'+base+'/'+name;await img.decode();
      ctx.clearRect(0,0,96,96);ctx.drawImage(img,0,0);
      const {data}=ctx.getImageData(16,16,64,64);
      let bright=0;
      for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&Math.max(data[i],data[i+1],data[i+2])>155)bright++;
      if(bright<150)result.push(name);
    }
    return result;
  },{assets,base});
  expect(lowVisibility).toEqual([]);
});

for (const width of [320,390,768,1440]) {
  test('HUD - navigation and responsive assets '+width, async ({page}) => {
    test.setTimeout(120000);
    await page.setViewportSize({width,height:844});
    await installSquad(page);
    const dir=join(out,String(width));mkdirSync(dir,{recursive:true});
    for (const route of routes) {
      await page.goto(route);
      await expect.poll(()=>new URL(page.url()).pathname).toBe(route);
      const active = page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)').last();
      await expect(active).toBeVisible();
      await page.waitForTimeout(400);
      const imgs = active.locator('img.atleta-raster-icon');
      const broken = await imgs.evaluateAll(async els => {
        const report = await Promise.all(els.map(async el => {
          const img=el as HTMLImageElement;
          try { await img.decode(); return img.naturalWidth ? null : img.src; }
          catch { return img.src; }
        }));
        return report.filter(Boolean);
      });
      expect(broken,route).toEqual([]);
      const overflow=await active.evaluate(async el=>{
        const content=el.querySelector('ion-content') as (HTMLElement & {getScrollElement?:()=>Promise<HTMLElement>})|null;
        const sc=content?.getScrollElement?await content.getScrollElement():null;
        return sc ? sc.scrollWidth-sc.clientWidth : 0;
      });
      expect(overflow,route).toBeLessThanOrEqual(1);
      await page.screenshot({path:join(dir,route.replace(/\//g,'-').replace(/^-/, '')+'.png'),animations:'disabled'});
    }
    await page.goto('/home');
    const nav=page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)').last().getByRole('navigation',{name:'Navegación inferior'});
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('button',{name:'Inicio'})).toHaveAttribute('aria-current','page');
    const social=nav.getByRole('button',{name:'Social'});
    await expect(social).toBeVisible();
    await expect.poll(async () => (await social.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await social.focus(); await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/social$/);
    await expect(page.getByRole('navigation',{name:'Navegación inferior'}).last().getByRole('button',{name:'Social'})).toHaveAttribute('aria-current','page');
  });
}

test('HUD - animation has finite timing, selection and reduced motion', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await installSquad(page); await page.goto('/home');
  const icon=page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)').last().locator('.metallic-bottom-nav__item[aria-current="page"] img');
  await expect(icon).toBeVisible();
  await expect.poll(async () => icon.evaluate(e=>({name:getComputedStyle(e).animationName,count:getComputedStyle(e).animationIterationCount,duration:getComputedStyle(e).animationDuration}))).toEqual({name:'atleta-hud-select',count:'1',duration:'0.18s'});
  await page.waitForTimeout(350);
  await expect.poll(()=>icon.evaluate(e=>getComputedStyle(e).transform)).toBe('none');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(()=>icon.evaluate(e=>({a:getComputedStyle(e).animationName,t:getComputedStyle(e).transitionDuration,transform:getComputedStyle(e).transform}))).toEqual({a:'none',t:'0s',transform:'none'});
  await expect(page.locator('.metallic-bottom-nav__item[aria-current="page"]').last()).toBeVisible();
});
test('Arena Night - Plantel, Social y Partidos conservan arte y controles legibles', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await installSquad(page);
  for (const route of ['/teams/10','/social','/matches']) {
    await page.goto(route);
    const active = page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden):not(.ion-page-invisible)').last();
    const nav = active.getByRole('navigation',{name:'Navegación inferior'});
    await expect(nav).toBeVisible();
    const buttons = nav.getByRole('button');
    await expect(buttons).toHaveCount(5);
    await expect.poll(()=>nav.evaluate(el=>{
      const rects=Array.from(el.querySelectorAll('button'),button=>button.getBoundingClientRect());
      return rects.length===5 && rects.every(box=>box.height>=48 && box.width>=48 && box.bottom<=844);
    }),{message:`${route}: full touch targets inside the viewport`}).toBe(true);
    const art = await active.locator('ion-content').evaluate(async content=>{
      await (content as HTMLIonContentElement).componentOnReady();
      const bg=content.shadowRoot?.querySelector<HTMLElement>('[part~="background"]');
      const style=bg ? getComputedStyle(bg).backgroundImage : '';
      const paths=['arena-night.webp','pitch-markings.svg','football-mark.svg'];
      const loaded=await Promise.all(paths.map(async path=>{
        const img=new Image();img.src='/assets/backgrounds/'+path;
        try { await img.decode();return img.naturalWidth>0; } catch { return false; }
      }));
      return {style,loaded};
    });
    for(const name of ['arena-night.webp','pitch-markings.svg','football-mark.svg']) expect(art.style,route).toContain(name);
    expect(art.loaded,route).toEqual([true,true,true]);
    await page.screenshot({path:join(out,'arena-'+route.replace(/\//g,'-').slice(1)+'.png'),animations:'disabled'});
  }
});


// QA3: the stadium is visible on login without moving the form when a mobile
// viewport shrinks and expands. Real IME/safe-area validation is on Android.
for (const width of [320, 390]) {
  test('Arena Night 2 - login art and stable form at '+width, async ({page}) => {
    await page.setViewportSize({width,height:844});
    await page.route('**/assets/app-config.json', route => route.fulfill({json:{
      apiBaseUrl:'http://127.0.0.1:8080/api/v1',storagePrefix:'atleta.dev',
      environmentName:'test',uploadsEnabled:false,
    }}));
    await page.goto('/login');
    const login=page.locator('ion-content.login-bg');
    await expect(login).toBeVisible();
    const art=await login.evaluate(async content=>{
      await (content as HTMLIonContentElement).componentOnReady();
      const bg=content.shadowRoot!.querySelector<HTMLElement>('[part~="background"]')!;
      const img=new Image();img.src='/assets/backgrounds/arena-night.webp';await img.decode();
      return {art:getComputedStyle(bg).backgroundImage,loaded:img.naturalWidth>0};
    });
    expect(art.art).toContain('arena-night.webp');
    expect(art.loaded).toBe(true);
    const brand=login.locator('.login-brand');
    const originalAnchor=await brand.evaluate(el=>(el as HTMLElement).offsetTop);
    const field=login.locator('.login-form input').first();
    await expect(field).toBeVisible();
    await field.focus();
    await page.setViewportSize({width,height:470});
    await expect(field).toBeFocused();
    await expect.poll(()=>brand.evaluate(el=>(el as HTMLElement).offsetTop)).toBe(originalAnchor);
    await field.blur();
    await page.setViewportSize({width,height:844});
    await expect.poll(()=>brand.evaluate(el=>(el as HTMLElement).offsetTop)).toBe(originalAnchor);
    const submit=login.getByRole('button',{name:'Iniciar sesión'});
    await expect(submit).toBeVisible();
    expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await login.evaluate(async el=>{
      const s=await (el as HTMLIonContentElement).getScrollElement();
      return s.scrollWidth-s.clientWidth;
    })).toBeLessThanOrEqual(1);
    // Capture the resting login, not the validation error induced by blur.
    await page.goto('/login');
    await expect(login.getByRole('button',{name:'Iniciar sesión'})).toBeVisible();
    mkdirSync(out,{recursive:true});
    await page.screenshot({path:join(out,'arena-login-'+width+'.png'),animations:'disabled'});
  });
}

const batchActor = '732ba969-f6aa-4721-9a4c-dbe01341b706';
const rosterEndpoint = '/api/v1/teams/10/members/active';
const rosterBatchEndpoint = rosterEndpoint + '/enrichment';
const batchRoster = [{ playerUuid: batchActor, alias: 'Ana', rol: 'CAPITAN', primaryPositionName: 'Delantero' }];
const batchSnapshot = {
  teamId: 10,
  members: [{
    playerUuid: batchActor, pictureUrl: null, ratingStatus: 'rated', ratingUnavailable: false,
    rating: { hybridOVR: 68.1, totalMatchesPlayed: 1, roleBreakdown: { ATAQUE: 79, MEDIOCAMPO: 0 } },
  }],
};

function observeRosterReads(page: import('@playwright/test').Page) {
  const requests: Array<{ path: string; method: string; authorization: Promise<string | null> }> = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/teams/10' || path === '/api/v1/teams/10/external-record'
      || path === rosterEndpoint || path === rosterBatchEndpoint
      || /\/api\/v1\/player-profiles\/[^/]+\/public$/.test(path)
      || /\/api\/v1\/ratings\/player\/[^/]+\/overall$/.test(path)) {
      requests.push({ path, method: request.method(), authorization: request.headerValue('authorization') });
    }
  });
  return requests;
}

test('Arena Night 2 - Plantel placeholder and opaque player ficha', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await installH0H3Fixture(page, 'data', batchActor);
  const requests = observeRosterReads(page);
  await page.route('**' + rosterBatchEndpoint, route => route.fulfill({ json: batchSnapshot }));
  let release!:()=>void;
  const waiting=new Promise<void>(resolve=>release=resolve);
  await page.route('**/api/v1/teams/10/members/active',async route=>{
    await waiting;
    await route.fulfill({ json: batchRoster });
  });
  await page.goto('/teams/10');
  const loading=page.getByRole('status').filter({hasText:'Cargando equipo...'});
  await expect(loading).toBeVisible();
  await expect(page.locator('.team-loading__layout')).toHaveAttribute('aria-hidden','true');
  expect((await page.locator('.team-loading__performance').boundingBox())!.height).toBeGreaterThanOrEqual(112);
  await expect(page.locator('.team-member')).toHaveCount(0);
  mkdirSync(out,{recursive:true});
  await page.screenshot({path:join(out,'arena-team-loading.png'),animations:'disabled'});
  release();
  await expect(loading).toHaveCount(0);
  const trigger=page.getByRole('button',{name:'Ver ficha de Ana'});
  await expect(trigger).toBeVisible();
  // Four authenticated reads; the optional endpoint supersedes per-player fanout.
  expect(requests.map(request => request.path).sort()).toEqual([
    '/api/v1/teams/10', '/api/v1/teams/10/external-record', rosterEndpoint, rosterBatchEndpoint,
  ].sort());
  expect(requests.every(request => request.method === 'GET')).toBe(true);
  expect(await Promise.all(requests.map(request => request.authorization))).toEqual(Array(requests.length).fill('Bearer h0-h3-local-fixture'));
  await expect(page.locator('.team-member__ovr')).toHaveText('68.1');
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog=page.locator('ion-modal.player-modal');
  await expect(page.getByRole('dialog',{name:'Ficha del jugador'})).toBeVisible();
  // Ionic's role=dialog lives in its shadow wrapper; Angular's page content
  // is slotted under the host, so the host locator is the composed entry point.
  await expect(dialog.getByRole('heading',{name:/^Ana/i})).toBeVisible();
  const modal=dialog;
  expect(await modal.evaluate(el=>(el as HTMLIonModalElement).animated)).toBe(false);
  await expect.poll(()=>modal.evaluate(el=>{
    const wrapper=el.shadowRoot!.querySelector<HTMLElement>('[part~="content"]')!;
    return {opacity:getComputedStyle(wrapper).opacity,background:getComputedStyle(wrapper).backgroundColor};
  })).toEqual({opacity:'1',background:'rgb(7, 23, 31)'});
  await expect(dialog.locator('.player-dialog__header')).toHaveCSS('opacity','1');
  await page.screenshot({path:join(out,'arena-player-ficha.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await page.emulateMedia({reducedMotion:'reduce'});
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.player-dialog__header')).toHaveCSS('animation-name','none');
  await dialog.getByRole('button',{name:'Cerrar ficha'}).click();
  await expect(dialog).not.toBeVisible();
});

test('Plantel R7 - explicit legacy 404 still loads original profiles and ratings', async ({page}) => {
  await installSquad(page);
  const requests = observeRosterReads(page);
  const response = page.waitForResponse(response => new URL(response.url()).pathname === rosterBatchEndpoint);
  await page.goto('/teams/10');
  expect((await response).status()).toBe(404);
  await expect(page.locator('.team-member')).toHaveCount(3);
  await expect(page.getByRole('button', {name: 'Ver ficha de Ana'})).toBeVisible();
  await expect(page.locator('.team-member').filter({hasText: 'Leo'}).locator('.team-member__ovr')).toHaveText('0');
  await expect(page.locator('.team-member').filter({hasText: 'Camila'}).locator('.team-member__ovr')).toHaveText('S/V');
  expect(requests.map(request => request.path).sort()).toEqual([
    '/api/v1/teams/10', '/api/v1/teams/10/external-record', rosterEndpoint, rosterBatchEndpoint,
    ...['ath-h3', 'leo', 'new'].flatMap(id => [
      `/api/v1/player-profiles/${id}/public`, `/api/v1/ratings/player/${id}/overall`,
    ]),
  ].sort());
  expect(requests.every(request => request.method === 'GET')).toBe(true);
  expect(await Promise.all(requests.map(request => request.authorization))).toEqual(Array(requests.length).fill('Bearer h0-h3-local-fixture'));
});

for (const failure of [
  {status: 403, json: {message: 'Forbidden'}},
  {status: 404, json: {errorCode: 'TEAM_NOT_FOUND', message: 'Equipo no encontrado'}},
  {status: 409, json: {errorCode: 'ROSTER_CHANGED', message: 'El plantel cambió; vuelve a cargar'}},
]) {
  test('Plantel R7 - fails closed without legacy fanout on batch status ' + failure.status, async ({page}) => {
    await installH0H3Fixture(page, 'data', batchActor);
    const requests = observeRosterReads(page);
    await page.route('**' + rosterEndpoint, route => route.fulfill({json: batchRoster}));
    await page.route('**' + rosterBatchEndpoint, route => route.fulfill(failure));
    await page.goto('/teams/10');
    await expect(page.locator('.team-error')).toBeVisible();
    await expect(page.locator('.team-member')).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Ver ficha de Ana'})).toHaveCount(0);
    expect(requests.map(request => request.path).sort()).toEqual([
      '/api/v1/teams/10', '/api/v1/teams/10/external-record', rosterEndpoint, rosterBatchEndpoint,
    ].sort());
    expect(requests.every(request => request.method === 'GET')).toBe(true);
    expect(await Promise.all(requests.map(request => request.authorization))).toEqual(Array(requests.length).fill('Bearer h0-h3-local-fixture'));
  });
}

test('Arena Night 2 - invitation field survives compact viewport and restores bottom navigation', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await installSquad(page);
  await page.goto('/social?tab=teams');
  await page.getByRole('button',{name:'Invitar jugador a Atleta Prueba FC'}).click();
  const input=page.getByLabel('Buscar jugador');
  await input.fill('A');
  await input.focus();
  await page.setViewportSize({width:390,height:470});
  await input.scrollIntoViewIfNeeded();
  await expect(input).toBeFocused();
  const footer=page.locator('app-social-page > ion-footer');
  await expect.poll(async()=>Math.round((await footer.boundingBox())!.y+(await footer.boundingBox())!.height)).toBe(470);
  await input.blur();
  await page.setViewportSize({width:390,height:844});
  await expect(input).toHaveValue('A');
  await expect.poll(async()=>Math.round((await footer.boundingBox())!.y+(await footer.boundingBox())!.height)).toBe(844);
  await expect(page.getByRole('navigation',{name:'Navegación inferior'})).toHaveCount(1);
  expect(await page.locator('app-social-page ion-content').evaluate(async el=>{
    const s=await (el as HTMLIonContentElement).getScrollElement();
    return {horizontalOverflow:s.scrollWidth-s.clientWidth,anchor:getComputedStyle(s).overflowAnchor};
  })).toEqual({horizontalOverflow:0,anchor:'none'});
  await page.screenshot({path:join(out,'arena-social-keyboard-restored.png'),animations:'disabled'});
});


/** QA4: verify that visual overrides actually win Angular's component styles.
 * Synthetic data only; no real accounts or backend mutations. */
for (const width of [320, 390]) {
  test('Arena Pro - rail, match card and ranking at '+width, async ({page}) => {
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({reducedMotion:'reduce'});
    await installSquad(page);
    mkdirSync(out,{recursive:true});
    for (const route of ['/home','/matches','/social','/leaderboard','/player/profile','/teams/10']) {
      await page.goto(route);
      const active=page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden):not(.ion-page-invisible)').last();
      const nav=active.getByRole('navigation',{name:'Navegación inferior'});
      await expect(nav).toBeVisible();
      await expect(nav.getByRole('button')).toHaveCount(5);
      const selected=nav.locator('[aria-current="page"]');
      // Not every detail route selects a destination. Preserve that contract.
      if (await selected.count()) {
        await expect(selected).toHaveCSS('color','rgb(220, 255, 181)');
        const idle=nav.locator('button:not([aria-current="page"]):not(.metallic-bottom-nav__item--cta)').first();
        await expect(idle).toHaveCSS('border-top-color','rgba(0, 0, 0, 0)');
        await expect(selected).toHaveCSS('transition-duration','0s');
      }
      await expect.poll(()=>nav.evaluate(el=>Array.from(el.querySelectorAll('button')).every(b=>{
        const r=b.getBoundingClientRect();
        return r.width>=48 && r.height>=48 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
      }))).toBe(true);
      if(route==='/matches') {
        const first=active.locator('.matches-item').first();
        await expect(first).toBeVisible();
        await expect(first).toHaveCSS('border-radius','12px');
      }
      if(route==='/leaderboard') {
        const own=active.locator('.leaderboard-current');
        await expect(own).toBeVisible();
        await expect(own).toHaveCSS('border-left-color','rgb(215, 255, 0)');
        await expect(own).toContainText('Tu puesto');
      }
      await page.screenshot({path:join(out,'arena-pro-'+width+'-'+route.slice(1).replace(/\//g,'-')+'.png'),animations:'disabled'});
    }
  });
}
