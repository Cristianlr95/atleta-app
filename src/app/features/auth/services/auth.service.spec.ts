import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { NEVER, of, Subject } from 'rxjs';
import { TokenStorageService } from 'src/app/core/services/token-storage.service';
import { SessionRefreshService } from 'src/app/core/services/session-refresh.service';
import { AuthApiService } from './auth-api.service';
import { AuthService } from './auth.service';
import { SessionDataCleanupService } from './session-data-cleanup.service';

describe('AuthService logout', () => {
  let service: AuthService;
  let authSessionService: jasmine.SpyObj<AuthSessionService>;
  let sessionDataCleanupService: jasmine.SpyObj<SessionDataCleanupService>;
  let authApiService: jasmine.SpyObj<AuthApiService>;
  let refresh: { isRefreshing: boolean };

  beforeEach(() => {
    refresh = { isRefreshing: false };
    authSessionService = jasmine.createSpyObj<AuthSessionService>(
      'AuthSessionService',
      ['clearSession'],
      {
        currentSession: {
          user: {
            atletaUuid: 'ath-1',
            email: 'demo@atleta.cl',
            nombre: 'Demo',
          },
          tokens: { accessToken: 'token', refreshToken: 'refresh-token' },
        },
      },
    );
    sessionDataCleanupService = jasmine.createSpyObj<SessionDataCleanupService>(
      'SessionDataCleanupService',
      ['revokePushRegistration'],
    );
    authApiService = jasmine.createSpyObj<AuthApiService>('AuthApiService', [
      'logout', 'requestPasswordReset', 'confirmPasswordReset',
    ]);
    authApiService.logout.and.returnValue(of(void 0));

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: AuthApiService, useValue: authApiService },
        { provide: AuthSessionService, useValue: authSessionService },
        { provide: TokenStorageService, useValue: { getRefreshToken: () => 'refresh-token', getAccessToken: () => null } },
        { provide: SessionRefreshService, useValue: refresh },
        { provide: SessionDataCleanupService, useValue: sessionDataCleanupService },
      ],
    });
    service = TestBed.inject(AuthService);
  });

  it('uses the existing remote revocation contract', async () => {
    expect(await service.logout()).toBeTrue();

    expect(authApiService.logout).toHaveBeenCalledOnceWith({ refreshToken: 'refresh-token' });
    expect(sessionDataCleanupService.revokePushRegistration).toHaveBeenCalledTimes(1);
    expect(authSessionService.clearSession).toHaveBeenCalledTimes(1);
  });

  it('keeps revocation unconfirmed if a rotation raced with logout', async () => {
    refresh.isRefreshing = true;
    expect(await service.logout()).toBeFalse();
  });

  it('clears credentials immediately and shares a failed revocation attempt', async () => {
    const remote = new Subject<void>();
    authApiService.logout.and.returnValue(remote);
    const first = service.logout();
    const second = service.logout();
    expect(authSessionService.clearSession).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(authApiService.logout).toHaveBeenCalledTimes(1);
    remote.error(new Error('offline'));
    expect(await first).toBeFalse();
  });

  it('limits the wait for an unresponsive revocation', fakeAsync(() => {
    const result = jasmine.createSpy('result');
    authApiService.logout.and.returnValue(NEVER);
    void service.logout().then(result);
    expect(authSessionService.clearSession).toHaveBeenCalledTimes(1);
    tick(4_000);
    expect(result).toHaveBeenCalledOnceWith(false);
  }));
});
