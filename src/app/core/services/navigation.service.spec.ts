import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { NavigationService } from './navigation.service';

describe('NavigationService', () => {
  let service: NavigationService;
  let router: jasmine.SpyObj<Router>;
  let navController: jasmine.SpyObj<NavController>;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl'], {
      url: '/home',
    });
    router.navigate.and.resolveTo(true);
    router.navigateByUrl.and.resolveTo(true);
    navController = jasmine.createSpyObj<NavController>('NavController', ['navigateForward', 'navigateRoot']);
    navController.navigateForward.and.resolveTo(true);
    navController.navigateRoot.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        NavigationService,
        { provide: Router, useValue: router },
        { provide: Location, useValue: jasmine.createSpyObj<Location>('Location', ['back']) },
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

    expect(router.navigate).toHaveBeenCalledWith(['/home'], undefined);
    expect(router.navigate).toHaveBeenCalledWith(['/matches'], undefined);
    expect(router.navigate).toHaveBeenCalledWith(['/social'], undefined);
    expect(router.navigate).toHaveBeenCalledWith(['/leaderboard'], undefined);
    expect(router.navigate).toHaveBeenCalledWith(['/player/profile'], undefined);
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
