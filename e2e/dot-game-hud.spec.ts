import { expect, test } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';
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
  await expect.poll(async () => icon.evaluate(e=>({name:getComputedStyle(e).animationName,count:getComputedStyle(e).animationIterationCount,duration:getComputedStyle(e).animationDuration}))).toEqual({name:'atleta-hud-select',count:'1',duration:'0.3s'});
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
