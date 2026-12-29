import { test, expect, Page, TestInfo } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const caller='ath-h3';
const baseRequest={id:21,status:'PENDIENTE',requesterUuid:'ana2',requesterAlias:'Alejandra Fernández Sepúlveda',targetUuid:caller,targetAlias:'Ana',teamId:10,teamName:'Atleta Prueba FC',matchId:42,createdAt:new Date().toISOString()};
const paths={friends:'**/api/v1/social/friendships/'+caller,teams:'**/api/v1/social/team-invites/'+caller,matches:'**/api/v1/social/match-invites/'+caller};
async function capture(p:Page,name:string,w:number,info:TestInfo) {
 const f=join(process.env.DOT_SOCIAL_CAPTURE_DIR ?? info.outputDir,String(w)); mkdirSync(f,{recursive:true});
 await p.screenshot({path:join(f,name+'.png'),animations:'disabled'});
 const metrics=await p.locator('app-social-page ion-content').evaluate(async (e:any)=>{const s=await e.getScrollElement();return {scrollWidth:s.scrollWidth,clientWidth:s.clientWidth,scrollHeight:s.scrollHeight,height:s.clientHeight}});
 expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
 writeFileSync(join(f,name+'.json'),JSON.stringify(metrics));
}
for(const width of [320,390,768,1440]){
 test('Social Core | pestañas, acciones, teclado y responsive '+width,async({page},info)=>{
  await page.setViewportSize({width,height:844});
  await installSquad(page);
  await page.route(paths.friends,r=>r.fulfill({json:[{...baseRequest,type:'FRIENDSHIP'}]}));
  await page.route(paths.teams,r=>r.fulfill({json:[{...baseRequest,id:22,type:'TEAM_INVITE'}]}));
  await page.route(paths.matches,r=>r.fulfill({json:[{...baseRequest,id:23,type:'MATCH_INVITE'}]}));
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/social');
  const tabs=page.getByRole('group',{name:'Secciones sociales'});
  await expect(tabs.getByRole('button')).toHaveCount(4);
  await expect(tabs.getByRole('button',{name:/Actividad/})).toHaveAttribute('aria-pressed','true');
  for(const btn of await tabs.getByRole('button').all()){
    await expect(btn).toBeVisible();
    await expect.poll(async () => {
      const b = await btn.boundingBox();
      return b !== null && b.height >= 48 && b.width >= 48;
    }).toBe(true);
  }
  await page.waitForTimeout(250);
  await capture(page,'01-actividad',width,info);
  const first=page.locator('.activity-card__title').first();
  if(await first.count()){ await first.focus();await expect(first).toBeFocused();expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);}
  for(const [name,action,file] of [['Amigos','Aceptar solicitud de Alejandra Fernández Sepúlveda','02-amigos'],['Equipos','Aceptar invitación a Atleta Prueba FC','03-equipos'],['Partidos','Aceptar invitación al partido 42 de Alejandra Fernández Sepúlveda','04-partidos']]){
    const btn=tabs.getByRole('button',{name:new RegExp(name)});await btn.focus();await page.keyboard.press('Enter');await expect(btn).toHaveAttribute('aria-pressed','true');
    const accept=page.getByRole('button',{name:action,exact:true});await expect(accept).toBeVisible();expect((await accept.boundingBox())!.height).toBeGreaterThanOrEqual(48);await accept.focus();await expect(accept).toBeFocused();
    await capture(page,file,width,info);
  }
  expect(errors).toEqual([]);
 });
}
test('Social Core | vacío, error y recuperación',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await installSquad(page);
 await page.goto('/social');await expect(page.getByText('No hay actividad por ahora.',{exact:true})).toBeVisible();await capture(page,'05-vacio',390,info);
 await page.route(paths.friends,r=>r.fulfill({status:500,json:{}}));await page.goto('/social');
 await expect(page.getByRole('alert').filter({hasText:'No se pudo cargar la actividad social.'})).toBeVisible();await expect(page.getByText('No hay actividad por ahora.',{exact:true})).toHaveCount(0);await capture(page,'06-error',390,info);
 await page.unroute(paths.friends);await page.getByRole('button',{name:'Reintentar carga social'}).click();await expect(page.getByText('No hay actividad por ahora.',{exact:true})).toBeVisible();
});
test('Social Core | carga y movimiento reducido',async({page},info)=>{
 await page.setViewportSize({width:390,height:844}); await page.emulateMedia({reducedMotion:'reduce'});await installSquad(page);
 let release!:()=>void; const wait=new Promise<void>(resolve=>release=resolve);
 await page.route(paths.friends,async r=>{await wait;await r.fulfill({json:[]})});
 await page.goto('/social');const loading=page.getByRole('status').filter({hasText:'Cargando datos sociales...'}); await expect(loading).toBeVisible();
 expect(await loading.locator('.social-loading__line').first().evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
 await capture(page,'07-carga',390,info);release();await expect(page.getByText('No hay actividad por ahora.',{exact:true})).toBeVisible();
});
