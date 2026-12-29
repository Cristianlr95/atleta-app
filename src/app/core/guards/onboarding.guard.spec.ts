import { Component, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from 'src/app/app.routes';
import { AuthSessionInitializerService } from '../services/auth-session-initializer.service';
import { firstValueFrom, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { UserApiService } from 'src/app/features/user/services/user-api.service';
import { ApiError } from '../models/api-error.model';
import { AuthSessionService } from '../services/auth-session.service';
import { PlayerAssignedPosition } from 'src/app/features/user/models/position.models';
import { PlayerProfile } from 'src/app/features/user/models/user.models';
import { onboardingCompletedGuard, onboardingPendingGuard } from './onboarding.guard';

@Component({ template: '' })
class RouteStubComponent {}

describe('onboarding guards', () => {
  let router: Router;
  let injector: EnvironmentInjector;
  let authSessionService: jasmine.SpyObj<AuthSessionService>;
  let userApiService: jasmine.SpyObj<UserApiService>;

  beforeEach(() => {
    authSessionService = jasmine.createSpyObj<AuthSessionService>('AuthSessionService', [
      'getValidSession',
      'clearSession',
    ]);
    authSessionService.getValidSession.and.returnValue({
      user: { atletaUuid: 'ath-1', email: 'demo@atleta.cl', nombre: 'Demo' },
      tokens: { accessToken: 'token' },
    });
    userApiService = jasmine.createSpyObj<UserApiService>('UserApiService', [
      'getPlayerProfile',
      'getPlayerPositions',
    ]);
    userApiService.getPlayerProfile.and.returnValue(of({ atletaUuid: 'ath-1', alias: 'Demo' } as PlayerProfile));
    userApiService.getPlayerPositions.and.returnValue(
      of([{}, {}, {}] as PlayerAssignedPosition[]),
    );

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes.slice(0, -1).map(({ loadComponent, ...route }) =>
          loadComponent || route.component ? { ...route, component: RouteStubComponent } : route,
        )),
        { provide: AuthSessionInitializerService, useValue: { get recoveryReason() { return null; } } },
        { provide: AuthSessionService, useValue: authSessionService },
        { provide: UserApiService, useValue: userApiService },
      ],
    });
    router = TestBed.inject(Router);
    injector = TestBed.inject(EnvironmentInjector);
  });

  it('allows completed users through', async () => {
    expect(await runGuard(onboardingCompletedGuard, '/matches')).toBeTrue();
  });

  it('reuses a recent confirmed onboarding result across warm tab taps and expires it', fakeAsync(() => {
    const begin = Date.now();
    let first: boolean | UrlTree | undefined;
    let warm: boolean | UrlTree | undefined;
    void runGuard(onboardingCompletedGuard, '/home').then(value => { first = value; });
    tick();
    expect(first).toBeTrue();
    void runGuard(onboardingCompletedGuard, '/matches').then(value => { warm = value; });
    tick();
    expect(warm).toBeTrue();
    expect(userApiService.getPlayerProfile).toHaveBeenCalledTimes(1);
    expect(userApiService.getPlayerPositions).toHaveBeenCalledTimes(1);
    tick(15_001 - (Date.now() - begin));
    userApiService.getPlayerProfile.and.returnValue(apiFailure(503));
    let expired: boolean | UrlTree | undefined;
    void runGuard(onboardingCompletedGuard, '/social').then(value => { expired = value; });
    tick();
    expectUrl(expired!, '/player/onboarding-status?reason=server&next=%2Fsocial');
    expect(userApiService.getPlayerProfile).toHaveBeenCalledTimes(2);
  }));

  it('invalidates verified onboarding after changing account or onboarding data', async () => {
    Object.defineProperty(authSessionService, 'sessionRevision', { configurable: true, value: 1 });
    Object.defineProperty(userApiService, 'onboardingRevision', { configurable: true, value: 1 });
    expect(await runGuard(onboardingCompletedGuard, '/home')).toBeTrue();
    // A local profile/position write must not leave old verification reusable.
    Object.defineProperty(userApiService, 'onboardingRevision', { configurable: true, value: 2 });
    userApiService.getPlayerPositions.and.returnValue(of([]));
    expectUrl(await runGuard(onboardingCompletedGuard, '/social'), '/player/onboarding');
    // A new session cannot reuse any positive result from the previous account.
    Object.defineProperty(authSessionService, 'sessionRevision', { configurable: true, value: 2 });
    userApiService.getPlayerProfile.and.returnValue(apiFailure(401));
    expectUrl(await runGuard(onboardingCompletedGuard, '/matches'), '/login?next=%2Fmatches');
    expect(authSessionService.clearSession).toHaveBeenCalledTimes(1);
    expect(userApiService.getPlayerProfile).toHaveBeenCalledTimes(3);
  });

  it('coalesces concurrent checks and starts both cold reads before either responds', async () => {
    const profile = new Subject<PlayerProfile>();
    const positions = new Subject<PlayerAssignedPosition[]>();
    userApiService.getPlayerProfile.and.returnValue(profile);
    userApiService.getPlayerPositions.and.returnValue(positions);
    const first = runGuard(onboardingCompletedGuard, '/home');
    const second = runGuard(onboardingCompletedGuard, '/matches');
    expect(userApiService.getPlayerProfile).toHaveBeenCalledTimes(1);
    expect(userApiService.getPlayerPositions).toHaveBeenCalledTimes(1);
    positions.next([{}, {}, {}] as PlayerAssignedPosition[]);
    profile.next({ atletaUuid: 'ath-1', alias: 'Demo' } as PlayerProfile);
    expect(await first).toBeTrue();
    expect(await second).toBeTrue();
  });

  it('does not wait for an unavailable positions endpoint when the alias is incomplete', async () => {
    userApiService.getPlayerProfile.and.returnValue(of({ atletaUuid: 'ath-1', alias: '' }));
    userApiService.getPlayerPositions.and.returnValue(NEVER);
    expectUrl(await runGuard(onboardingCompletedGuard, '/home'), '/player/onboarding');
  });

  it('sends a user without a profile to onboarding', async () => {
    userApiService.getPlayerProfile.and.returnValue(apiFailure(404));

    expectUrl(await runGuard(onboardingCompletedGuard, '/matches'), '/player/onboarding');
  });

  it('requires a nonblank alias even when all positions exist', async () => {
    userApiService.getPlayerProfile.and.returnValue(of({ atletaUuid: 'ath-1', alias: '   ' }));
    expectUrl(await runGuard(onboardingCompletedGuard, '/matches'), '/player/onboarding');
    expect(await runGuard(onboardingPendingGuard, '/player/onboarding')).toBeTrue();
  });

  it('keeps users with too few positions in onboarding', async () => {
    userApiService.getPlayerPositions.and.returnValue(of([]));
    expectUrl(await runGuard(onboardingCompletedGuard, '/home'), '/player/onboarding');
    expect(await runGuard(onboardingPendingGuard, '/player/onboarding')).toBeTrue();
  });

  it('clears an expired session and preserves the destination in login', async () => {
    userApiService.getPlayerProfile.and.returnValue(apiFailure(401));

    expectUrl(await runGuard(onboardingCompletedGuard, '/matches/42'), '/login?next=%2Fmatches%2F42');
    expect(authSessionService.clearSession).toHaveBeenCalledTimes(1);
  });

  it('blocks protected features on server errors and offers a retry target', async () => {
    userApiService.getPlayerProfile.and.returnValue(apiFailure(503));

    expectUrl(
      await runGuard(onboardingCompletedGuard, '/leaderboard'),
      '/player/onboarding-status?reason=server&next=%2Fleaderboard',
    );
  });

  it('distinguishes offline failures from server failures', async () => {
    userApiService.getPlayerProfile.and.returnValue(apiFailure(0));

    expectUrl(
      await runGuard(onboardingCompletedGuard, '/social'),
      '/player/onboarding-status?reason=offline&next=%2Fsocial',
    );
  });

  it('keeps completed users out of onboarding', async () => {
    expectUrl(await runGuard(onboardingPendingGuard, '/player/onboarding'), '/home');
  });

  it('settles through the configured routes for guests, incomplete and completed profiles', async () => {
    const session = authSessionService.getValidSession();
    authSessionService.getValidSession.and.returnValue(null);
    const harness = await RouterTestingHarness.create('/');
    expect(router.url).toBe('/login?next=%2Fhome');
    await harness.navigateByUrl('/register');
    expect(router.url).toBe('/register');

    authSessionService.getValidSession.and.returnValue(session);
    userApiService.getPlayerPositions.and.returnValue(of([]));
    await harness.navigateByUrl('/login');
    expect(router.url).toBe('/player/onboarding');

    userApiService.getPlayerPositions.and.returnValue(of([{}, {}, {}] as PlayerAssignedPosition[]));
    await harness.navigateByUrl('/matches/42');
    expect(router.url).toBe('/matches/42');
    await harness.navigateByUrl('/player/onboarding');
    expect(router.url).toBe('/home');
  });

  it('settles on recovery while session refresh is unavailable', async () => {
    authSessionService.getValidSession.and.returnValue(null);
    spyOnProperty(TestBed.inject(AuthSessionInitializerService), 'recoveryReason', 'get').and.returnValue('offline');
    await RouterTestingHarness.create('/matches/42');
    expect(router.url).toBe('/player/onboarding-status?reason=offline&next=%2Fmatches%2F42');
    expect(userApiService.getPlayerProfile).not.toHaveBeenCalled();
  });

  it('times out a stalled profile check without invalidating the session', fakeAsync(() => {
    userApiService.getPlayerProfile.and.returnValue(NEVER);
    let result: boolean | UrlTree | undefined;
    void runGuard(onboardingCompletedGuard, '/home').then(value => { result = value; });
    tick(14_999);
    expect(result).toBeUndefined();
    tick(1);
    expectUrl(result!, '/player/onboarding-status?reason=server&next=%2Fhome');
    expect(authSessionService.clearSession).not.toHaveBeenCalled();
  }));

  function runGuard(guard: typeof onboardingCompletedGuard, url: string): Promise<boolean | UrlTree> {
    const result = runInInjectionContext(injector, () =>
      guard({} as never, { url } as RouterStateSnapshot),
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  }

  function expectUrl(result: boolean | UrlTree, expected: string): void {
    expect(result instanceof UrlTree).toBeTrue();
    expect(router.serializeUrl(result as UrlTree)).toBe(expected);
  }
});

function apiFailure(status: number) {
  return throwError((): ApiError => ({ status, message: 'failure' }));
}
