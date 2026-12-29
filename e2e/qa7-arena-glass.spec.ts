import { expect, Page, test } from '@playwright/test';
import { installSquad } from './helpers/team-squad-fixture';

async function fixture(page: Page) {
  await installSquad(page);
  await page.route(url => url.pathname.endsWith('/player-profiles/ath-h3'), route => route.fulfill({
    json: { atletaUuid: 'ath-h3', alias: 'Ana', nombre: 'Ana Torres', genero: 'FEMENINO', trustScore:100,
      positions: [{id:1,prioridad:1,xp:120,position:{id:1,nombre:'Delantero'}}] },
  }));
  const entries = [
    {playerProfileId:'leo',alias:'Leo',score:73.3,matchesPlayed:2,roleType:'ATAQUE'},
    {playerProfileId:'ath-h3',alias:'Ana',score:68.1,matchesPlayed:1,roleType:'ATAQUE'},
    ...Array.from({length:15},(_,index)=>({playerProfileId:'fixture-'+index,alias:'Jugadora '+index,score:60-index,matchesPlayed:1,roleType:'DEFENSA'})),
  ];
  await page.route(url => url.pathname.endsWith('/ratings/leaderboard'), route => route.fulfill({
    json:{entries,position:{rank:2,totalEligible:entries.length,score:68.1,unrankedReason:null}},
  }));
}
for (const width of [320,390]) {
  test('Arena Glass: career, canonical navigation and persistent rank '+width,async({page},testInfo)=>{
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({reducedMotion:'reduce'});
    await fixture(page);
    await page.goto('/home');
    const home = page.locator('app-home-page');
    await expect(home.getByRole('heading',{name:'Ana Torres'})).toBeVisible();
    await expect(home.getByRole('progressbar')).toHaveAttribute('aria-valuetext','20 de 125 XP');
    await expect(home.locator('.profile-team-invite,.profile-team-members')).toHaveCount(0);
    const invitations=home.locator('.home-invitations--empty');
    await expect(invitations.locator('strong')).toHaveText('0');
    expect((await invitations.boundingBox())!.height).toBeLessThanOrEqual(80);
    await expect(invitations.getByRole('button',{name:'Abrir Social'})).toBeVisible();
    const destinations=home.getByRole('navigation',{name:'Navegación inferior'});
    await expect(destinations.locator('button')).toHaveCount(5);
    await expect.poll(()=>destinations.locator('button').evaluateAll(nodes=>nodes.every(node=>{const b=node.getBoundingClientRect();return b.width>=44&&b.height>=44&&b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight;}))).toBe(true);
    await page.screenshot({path:testInfo.outputPath('home-'+width+'.png'),animations:'disabled'});
    await home.getByRole('button',{name:'Gestionar equipos en Social'}).click();
    await expect(page).toHaveURL(/\/social\?tab=teams/);
    const social=page.locator('app-social-page:visible');
    await expect(social.getByRole('heading',{name:'Mi equipo principal'})).toBeVisible();
    await page.screenshot({path:testInfo.outputPath('social-'+width+'.png'),animations:'disabled'});
    await social.getByRole('navigation',{name:'Navegación inferior'}).getByRole('button',{name:'Ranking'}).click();
    await expect(page).toHaveURL(/\/leaderboard$/);
    const ranking=page.locator('app-leaderboard-page:visible');
    const own=ranking.locator('.leaderboard-current');
    await expect(own).toContainText('#2 de 17');
    await expect(ranking.getByRole('region',{name:'Podio del ranking seleccionado'})).toBeVisible();
    await page.screenshot({path:testInfo.outputPath('ranking-'+width+'.png'),animations:'disabled'});
    const top=await own.boundingBox();
    await ranking.locator('ion-content').evaluate(async el=>{
      const scroller=await (el as any).getScrollElement(); scroller.scrollTop=100000;
    });
    await expect.poll(()=>ranking.locator('ion-content').evaluate(async el=>(await (el as any).getScrollElement()).scrollTop)).toBeGreaterThan(0);
    const after=await own.boundingBox();
    expect(Math.abs(after!.y-top!.y)).toBeLessThanOrEqual(1);
    expect(after!.y).toBeGreaterThanOrEqual(0);
    expect(after!.y+after!.height).toBeLessThan(300);
    await page.screenshot({path:testInfo.outputPath('ranking-scroll-'+width+'.png'),animations:'disabled'});
    await ranking.getByRole('navigation',{name:'Navegación inferior'}).getByRole('button',{name:'Perfil'}).click();
    await expect(page).toHaveURL(/\/player\/profile$/);
    const profile=page.locator('app-player-profile:visible');
    await expect(profile.getByRole('button',{name:'Mi trayectoria'})).toBeVisible();
    await expect(profile.locator('.ovr-block')).toContainText('68');
    await expect(profile.getByRole('button',{name:'Ajustes',exact:true})).toHaveCount(1);
    await page.screenshot({path:testInfo.outputPath('profile-'+width+'.png'),animations:'disabled'});
    await profile.getByRole('button',{name:'Mi trayectoria'}).click();
    await expect(page).toHaveURL(/\/matches\/history$/);
  });
}
