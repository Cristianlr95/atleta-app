import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { NavigationService } from './navigation.service';

describe('NavigationService', () => {
  let service: NavigationService;
  let router: jasmine.SpyObj<Router>;
  let navController: jasmine.SpyObj<NavController>;
  let location: jasmine.SpyObj<Location>;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl'], {
      url: '/home',
    });
    router.navigate.and.resolveTo(true);
    router.navigateByUrl.and.resolveTo(true);
    navController = jasmine.createSpyObj<NavController>('NavController', ['navigateForward', 'navigateRoot']);
    navController.navigateForward.and.resolveTo(true);
    navController.navigateRoot.and.resolveTo(true);

    location = jasmine.createSpyObj<Location>('Location', ['back', 'getState']);
    location.getState.and.returnValue({});

    TestBed.configureTestingModule({
      providers: [
        NavigationService,
        { provide: Router, useValue: router },
        { provide: Location, useValue: location },
        { provide: NavController, useValue: navController },
      ],
    });

    service = TestBed.inject(NavigationService);
  });

  it('routes main bottom nav sections through their canonical app routes', async () => {
    const unlock = () => ((service as unknown as { lockedUntil: number }).lockedUntil = 0);

    await service.goToMainBottomSection('home');
    unlock();
    await service.goToMainBottomSection('matches');
    unlock();
    await service.goToMainBottomSection('social');
    unlock();
    await service.goToMainBottomSection('ranking');
    unlock();
    await service.goToMainBottomSection('profile');

    expect(navController.navigateForward).not.toHaveBeenCalledWith(['/home'], { animated: false }); // already on the root
    expect(navController.navigateForward).toHaveBeenCalledWith(['/matches'], { animated: false });
    expect(navController.navigateForward).toHaveBeenCalledWith(['/social'], { animated: false });
    expect(navController.navigateForward).toHaveBeenCalledWith(['/leaderboard'], { animated: false });
    expect(navController.navigateForward).toHaveBeenCalledWith(['/player/profile'], { animated: false });
  });

  it('honors the most recent distinct bottom tab during a pending transition', async () => {
    let complete!: (value: boolean) => void;
    navController.navigateForward.and.returnValues(new Promise<boolean>(resolve => { complete = resolve; }), Promise.resolve(true));
    const first = service.goToMainBottomSection('matches');
    const intermediate = service.goToMainBottomSection('social');
    const latest = service.goToMainBottomSection('ranking');
    expect(navController.navigateForward).toHaveBeenCalledOnceWith(['/matches'], { animated: false });
    complete(true);
    expect(await Promise.all([first, intermediate, latest])).toEqual([true, true, true]);
    expect(navController.navigateForward.calls.allArgs()).toEqual([[['/matches'], { animated: false }], [['/leaderboard'], { animated: false }]]);
  });

  it('does not bypass a cancelled guard using a queued selection', async () => {
    let complete!: (value: boolean) => void;
    navController.navigateForward.and.returnValue(new Promise<boolean>(resolve => { complete = resolve; }));
    const first = service.goToMainBottomSection('matches');
    const latest = service.goToMainBottomSection('profile');
    complete(false);
    expect(await Promise.all([first, latest])).toEqual([false, false]);
    expect(navController.navigateForward).toHaveBeenCalledOnceWith(['/matches'], { animated: false });
  });

  it('records the team origin without changing the destination URL', async () => {
    expect(await service.safeNavigate(['/teams', '10'], { state: { marker: true } })).toBeTrue();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/teams', '10'], { state: { marker: true, atletaTeamOrigin: 'home' } });
  });

  it('reads only recognized team origins from history state', () => {
    expect(service.getTeamOrigin()).toBe('profile');
    location.getState.and.returnValue({ atletaTeamOrigin: 'home' });
    expect(service.getTeamOrigin()).toBe('home');
    location.getState.and.returnValue({ atletaTeamOrigin: 'social' });
    expect(service.getTeamOrigin()).toBe('social');
    location.getState.and.returnValue({ atletaTeamOrigin: '/external' });
    expect(service.getTeamOrigin()).toBe('profile');
  });

  it('ignores unknown main bottom nav ids', async () => {
    const navigated = await service.goToMainBottomSection('unknown');

    expect(navigated).toBeFalse();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('disables the Ionic animation only for navigation that explicitly opts out', async () => {
    const extras = { queryParams: { tab: 'teams' }, replaceUrl: true, animated: false } as const;
    expect(await service.safeNavigate(['/social'], extras)).toBeTrue();
    expect(navController.navigateForward).toHaveBeenCalledOnceWith(['/social'], extras);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('always replaces the current history entry after logout', async () => {
    (service as unknown as { lockedUntil: number }).lockedUntil = Date.now() + 10_000;

    const navigated = await service.goToLoginAfterLogout();

    expect(navigated).toBeTrue();
    expect(navController.navigateRoot).toHaveBeenCalledOnceWith(['/login'], { replaceUrl: true, animated: false });
  });
});
