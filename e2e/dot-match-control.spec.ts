import { expect, Page, Route, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const captureDirectory=process.env.DOT_MATCH_CAPTURE_DIR || join(process.cwd(),'test-results','dot-match-control');
const hour=3600000;
async function captureView(page:Page,width:number,label:string){
 const dir=join(process.env.DOT_MATCH_CAPTURE_DIR || captureDirectory,String(width));mkdirSync(dir,{recursive:true});
 await page.screenshot({path:join(dir,label+'.png'),animations:'disabled'});
}
for (const width of [320, 390]) {
  test('Match Control | verified kit colors and legacy unknown ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await installFlowFixture(page);
    let historical = false;
    await page.route('**/api/v1/matches/64', route => json(route, {
      ...matchResponse('INICIADO'), matchType: 'FRIENDLY',
      ...(historical ? { homeKitColor: null, awayKitColor: null } : { homeKitColor: 'Blanco', awayKitColor: 'Azul' }),
      closePending: false,
    }));
    await page.goto('/matches/64');
    const local = page.locator('.match-header__team--home');
    const away = page.locator('.match-header__team--away');
    await expect(local).toContainText('Equipación: Blanco');
    await expect(away).toContainText('Equipación: Azul');
    await expect(page.locator('.team-panel--home small')).toContainText('Equipación: Blanco');
    await page.getByRole('group', { name: 'Equipo visible' }).getByRole('button', { name: /Visita/ }).click();
    await expect(page.locator('.team-panel--away small')).toContainText('Equipación: Azul');
    expect(await page.locator('app-match-detail-page ion-content').evaluate(async (e: any) => {
      const s = await e.getScrollElement();
      return s.scrollWidth <= s.clientWidth + 1;
    })).toBe(true);
    historical = true;
    await page.reload();
    await expect(local).toContainText('Sin color registrado');
    await expect(away).toContainText('Sin color registrado');
    await expect(page.locator('.team-panel--home small')).toContainText('Sin color registrado');
  });
}
for(const width of [320,390,768,1440]){
 test('Match Control | en juego '+width,async({page})=>{
   await page.setViewportSize({width,height:844});
   await installFlowFixture(page);
   const fixture=matchResponse('INICIADO');
   await page.route('**/api/v1/matches/64',r=>json(r,{...fixture,matchType:'FRIENDLY',startedAt:new Date(Date.now()-8*60000).toISOString(),fechaHoraProgramada:new Date(Date.now()+172*60000).toISOString(),closePending:false}));
   await page.goto('/matches/64');
   await expect(page.locator('.match-flow__step--active')).toContainText('En juego');
   await expect(page.locator('.match-flow__step--active')).toHaveAttribute('aria-current','step');
   const liveIcon = page.locator('app-match-status-badge .match-status-badge__icon').first();
   await expect(liveIcon).toHaveAttribute('src', /ic_status_in_progress_96\.png$/);
   expect(await liveIcon.evaluate(e => ({name: getComputedStyle(e).animationName, count: getComputedStyle(e).animationIterationCount}))).toEqual({name:'atleta-hud-signal',count:'2'});
   await page.emulateMedia({reducedMotion:'reduce'});
   expect(await liveIcon.evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
   await page.emulateMedia({reducedMotion:'no-preference'});
   await expect(page.locator('app-countdown-chip')).toHaveCount(0);
   await expect(page.getByText('Atleta Rival',{exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Recordar pendientes'})).toHaveCount(0);
   await expect(page.getByRole('button',{name:'Invitar más jugadores'})).toHaveCount(0);
   await expect(page.getByRole('button',{name:'Cierre del Partido'})).toBeDisabled();
   await expect(page.locator('.lineup__balance-button')).toHaveCount(0);
   await expect(page.locator('.lineup__read-only')).toContainText('se bloquean');
   await expect(page.locator('.player-token').first()).toBeDisabled();
   await captureView(page,width,'01-control');
   const board=page.locator('.lineup');await board.evaluate(e=>e.scrollIntoView({block:'start'}));await page.waitForTimeout(150);await captureView(page,width,'02-tactica');
   const segment=page.getByRole('group',{name:'Segmento de participantes'});
   await segment.scrollIntoViewIfNeeded();
   const buttons=segment.getByRole('button');await expect(buttons).toHaveCount(4);
   for(const b of await buttons.all()){
     const box=(await b.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(48);
     expect(await b.locator('strong').evaluate(e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length})).toBe(1);
   }
   await buttons.first().focus();await page.keyboard.press('Enter');
   await expect(buttons.first()).toHaveAttribute('aria-pressed','true');
   await expect(page.locator('.participant-list__item')).toHaveCount(10);
   const list=await page.locator('.participant-list').evaluate(e=>({scroll:e.scrollHeight,client:e.clientHeight}));
   expect(list.scroll).toBeLessThanOrEqual(list.client+1);
   await captureView(page,width,'03-participantes');
   expect(await page.locator('app-match-detail-page ion-content').evaluate(async (e:any)=>{const s=await e.getScrollElement();return s.scrollWidth<=s.clientWidth+1})).toBe(true);
   writeFileSync(join(captureDirectory,String(width),'metrics.json'),JSON.stringify({list,buttonHeights:await buttons.evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height))}));
 });
}
test('Match Control | convocatoria parcial y permisos',async({page})=>{
 await page.setViewportSize({width:390,height:844});await installFlowFixture(page);
 const all=matchResponse('CREADO');const rows=all['players'] as any[];
 await page.route('**/api/v1/matches/64',r=>json(r,{...all,players:rows.slice(0,1),closePending:false,startedAt:null}));
 await page.route('**/api/v1/social/match-invites/by-match/64',r=>json(r,[{...acceptedInvites()[0],status:'PENDIENTE'}]));
 await page.goto('/matches/64');
 await expect(page.locator('.match-flow__step--active')).toContainText('Convocar');
 await expect(page.getByRole('button',{name:'Invitar más jugadores'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Recordar pendientes'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Cierre del Partido'})).toHaveCount(0);
 await captureView(page,390,'04-convocar');
 await page.route('**/api/v1/teams/*/members/active',r=>json(r,[{playerUuid:'new-qa-player',alias:'Nuevo QA',rol:'JUGADOR',primaryPositionName:'Defensa',ovr:72},{playerUuid:'ath-flow',alias:'CapitanDev',rol:'CAPITAN',ovr:80}]));
 let payload: {targetUuids?: string[]} = {};
 await page.route('**/api/v1/social/match-invites/batch/detailed',r=>{
   payload=r.request().postDataJSON();
   return json(r,[{targetUuid:'new-qa-player',status:'SENT'}]);
 });
 await page.getByRole('button',{name:'Invitar más jugadores'}).click();
 await expect(page.getByLabel('Invitar a Nuevo QA')).toBeVisible();
 await expect(page.getByLabel('Invitar a CapitanDev')).toHaveCount(0);
 await page.getByLabel('Invitar a Nuevo QA').check();
 await page.getByRole('button',{name:'Enviar 1 invitación'}).click();
 await expect.poll(()=>payload.targetUuids).toEqual(['new-qa-player']);
 await expect(page.getByRole('heading',{name:'Ampliar convocatoria'})).toHaveCount(0);
});
test('Match Control | listo, cierre y finalizado',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const fixture=await installFlowFixture(page);await page.goto('/matches/64');
 await expect(page.locator('.match-flow__step--active')).toContainText('Listo');
 await expect(page.getByRole('button',{name:'Iniciar partido'})).toBeEnabled();
 await expect(page.locator('.lineup__balance-button')).toBeVisible();
 await captureView(page,390,'05-listo');
 fixture.setStatus('INICIADO');await page.goto('/matches/64');
 await expect(page.locator('.match-flow__step--active')).toContainText('Cerrar');
 await expect(page.getByRole('button',{name:'Cierre del Partido'})).toBeEnabled();
 await captureView(page,390,'06-cerrar');
 fixture.setStatus('FINALIZADO');await page.goto('/matches/64');
 await expect(page.getByRole('heading',{name:'Partido finalizado'})).toBeVisible();
 await expect(page.locator('.match-confirmation-progress__status')).toHaveText('Partido finalizado');
 await expect(page.getByRole('button',{name:'Ir a votación MVP'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Cierre del Partido'})).toHaveCount(0);
 await captureView(page,390,'07-finalizado');
});
test('Match Control | participante no administra ni cierra',async({page})=>{
 const f=await installFlowFixture(page); f.setCreatorUuid('ath-2');f.setStatus('INICIADO');
 await page.setViewportSize({width:390,height:844});await page.goto('/matches/64');
 await expect(page.locator('.match-flow__step--active')).toContainText('Cerrar');
 await expect(page.getByRole('button',{name:'Cierre del Partido'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Invitar más jugadores'})).toHaveCount(0);
 await expect(page.locator('.lineup__balance-button')).toHaveCount(0);
});
test('Match Control | cierre vencido sigue bloqueado',async({page})=>{
 await installFlowFixture(page);
 const data=matchResponse('INICIADO');
 await page.route('**/api/v1/matches/64',r=>json(r,{...data,startedAt:new Date(Date.now()-190*60000).toISOString(),closePending:true}));
 await page.goto('/matches/64');
 await expect(page.getByText('La ventana de cierre de 3 horas ha vencido.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Cierre del Partido'})).toBeDisabled();
});
for (const [mode,perSide] of [['SEIS_VS_SEIS',6],['SIETE_VS_SIETE',7]] as const) {
 for (const width of [320,390,1440]) {
  test('Match Control | cancha premium '+perSide+'x'+perSide+' '+width,async({page})=>{
   await page.setViewportSize({width,height:844});await installFlowFixture(page);
   const base=matchResponse('INICIADO');const original=base['players'] as any[];
   const players=Array.from({length:perSide*2},(_,index)=>{
     const side=index<perSide?'LOCAL':'VISITA'; const playerId=index===0?'ath-flow':'polish-'+index;
     const name='JugadorReferencia-'+(side==='LOCAL'?'local':'visitante')+(index+1);
     return {...original[index%original.length],id:index+1,confirmado:true,teamSide:side,player:{atletaUuid:playerId,alias:name,genero:'MASCULINO'},team:{id:side==='LOCAL'?10:11,nombre:side==='LOCAL'?'Atleta Dev FC':'Atleta Rival'}};
   });
   await page.route('**/api/v1/matches/64',r=>json(r,{...base,modalidad:mode,matchType:'FRIENDLY',players,startedAt:new Date(Date.now()-8*60000).toISOString(),closePending:false}));
   await page.route('**/api/v1/social/match-invites/by-match/64',r=>json(r,players.slice(1).map((item,index)=>({id:index+1,matchId:64,targetUuid:item.player.atletaUuid,targetAlias:item.player.alias,status:'ACEPTADA',createdAt:new Date().toISOString(),respondedAt:new Date().toISOString()}))));
   await page.goto('/matches/64');await expect(page.locator('.match-flow__step--active')).toContainText('En juego');
   const verify=async(side:'home'|'away')=>{
    const field=page.locator('.team-panel--'+side+' .pitch');
    await expect(field).toBeVisible();await expect(field.locator('.player-token')).toHaveCount(perSide);
    const measure=await field.evaluate(e=>{
     const b=e.getBoundingClientRect(),r=Array.from(e.querySelectorAll('.player-token')).map(n=>n.getBoundingClientRect());
     const outside=r.some(x=>x.left<b.left-1||x.right>b.right+1||x.top<b.top-1||x.bottom>b.bottom+1);
     const overlaps=r.some((a,i)=>r.slice(i+1).some(c=>Math.min(a.right,c.right)-Math.max(a.left,c.left)>1&&Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>1));
     const clipped=Array.from(e.querySelectorAll('.player-token__name')).filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.textContent);
     return {outside,overlaps,clipped};
    });
    expect(measure.outside).toBe(false);expect(measure.overlaps).toBe(false);
    expect(measure.clipped).toEqual([]);
   };
   await verify('home');
   if(width<900){
    const tabs=page.getByRole('group',{name:'Equipo visible'});const away=tabs.getByRole('button',{name:/Visita/});
    await away.focus();await page.keyboard.press('Enter');await expect(away).toHaveAttribute('aria-pressed','true');
   }
   await verify('away');
   await page.locator('.lineup').evaluate(e=>e.scrollIntoView({block:'start'}));await page.waitForTimeout(120);
   await captureView(page,width,'08-cancha-'+perSide+'v'+perSide);
  });
 }
}
test('Match Control | two clubs retain their members despite stale/missing sides', async ({page}) => {
 await page.setViewportSize({width:390,height:844});
 await installFlowFixture(page);
 const base=matchResponse('INICIADO');
 const players=(base['players'] as any[]).map((item,index)=>({
   ...item,
   team:{id:index<5?10:11,nombre:index<5?'Atleta Dev FC':'Atleta Rival'},
   teamSide:index===0?undefined:index===5?'LOCAL':index<5?'LOCAL':'VISITA'
 }));
 await page.route('**/api/v1/matches/64',r=>json(r,{...base,matchType:'FRIENDLY',players,startedAt:new Date(Date.now()-8*60000).toISOString(),closePending:false}));
 await page.goto('/matches/64');
 await expect(page.locator('.match-flow__step--active')).toContainText('En juego');
 const local=page.locator('.team-panel--home .pitch');
 await expect(local.locator('.player-token')).toHaveCount(5);
 const expectedLocal=players.slice(0,5).map(x=>x.player.alias);
 const expectedAway=players.slice(5).map(x=>x.player.alias);
 for(const name of expectedLocal)await expect(local.getByRole('button',{name:new RegExp('^'+name+',')})).toHaveCount(1);
 const tabs=page.getByRole('group',{name:'Equipo visible'});
 await tabs.getByRole('button',{name:/Visita/}).click();
 const away=page.locator('.team-panel--away .pitch');
 await expect(away.locator('.player-token')).toHaveCount(5);
 for(const name of expectedAway)await expect(away.getByRole('button',{name:new RegExp('^'+name+',')})).toHaveCount(1);
});
test('Match Control | MVP shows aggregate progress only until official close', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const fixture=await installFlowFixture(page); fixture.setStatus('FINALIZADO');
  const base=mvpState();
  let open=true;
  await page.route('**/api/v1/matches/64/mvp', r=>json(r, open
    ? {...base, totalRecordedVotes:4}
    : {...base, open:false, totalRecordedVotes:3, winnerUserId:'ath-flow', winnerAlias:'CapitanDev'}));
  await page.goto('/matches/64/mvp-vote');
  await expect(page.getByRole('heading',{name:'Jugador del Partido'})).toBeVisible();
  await expect(page.locator('.mvp-progress-chip')).toHaveText('4/10 votos');
  await expect(page.locator('.mvp-tally-item')).toHaveCount(0);
  await expect(page.locator('.winner-banner')).toHaveCount(0);
  await expect(page.getByText('La tendencia queda oculta hasta el cierre para proteger la votación.')).toBeVisible();
  await captureView(page,390,'09-mvp-privacidad');
  open=false;
  await page.reload();
  await expect(page.locator('.mvp-progress-chip')).toHaveText('3/10 votos');
  await expect(page.locator('.mvp-tally-item')).toHaveCount(10);
  await expect(page.locator('.winner-banner')).toContainText('CapitanDev');
  await expect(page.locator('app-player-vote-card')).toHaveCount(0);
  await expect(page.locator('.mvp-tally-item--winner')).toContainText('CapitanDev');
  await captureView(page,390,'10-mvp-cerrado');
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
