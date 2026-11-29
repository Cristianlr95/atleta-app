import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { UserApiService } from '../../features/user/services/user-api.service';
import { ApiError } from '../models/api-error.model';
import { AuthSession } from '../models/auth-session.model';
import { AuthSessionInitializerService } from './auth-session-initializer.service';
import { AuthSessionService } from './auth-session.service';
import { TokenStorageService } from './token-storage.service';
import { SessionRefreshService } from './session-refresh.service';

describe('AuthSessionInitializerService', () => {
  let authSessionService: jasmine.SpyObj<AuthSessionService>;
  let userApiService: jasmine.SpyObj<UserApiService>;
  let service: AuthSessionInitializerService;
  let tokenStorage: jasmine.SpyObj<TokenStorageService>;
  let sessionRefresh: jasmine.SpyObj<SessionRefreshService>;

  beforeEach(() => {
    authSessionService = jasmine.createSpyObj<AuthSessionService>('AuthSessionService', [
      'getValidSession',
      'startSession',
      'clearSession',
    ]);
    userApiService = jasmine.createSpyObj<UserApiService>('UserApiService', ['getAthlete']);
    tokenStorage = jasmine.createSpyObj<TokenStorageService>('TokenStorageService', ['getRefreshToken']);
    tokenStorage.getRefreshToken.and.returnValue(null);
    sessionRefresh = jasmine.createSpyObj<SessionRefreshService>('SessionRefreshService', ['refreshAccessToken']);

    TestBed.configureTestingModule({
      providers: [
        AuthSessionInitializerService,
        { provide: AuthSessionService, useValue: authSessionService },
        { provide: UserApiService, useValue: userApiService },
        { provide: TokenStorageService, useValue: tokenStorage },
        { provide: SessionRefreshService, useValue: sessionRefresh },
      ],
    });

    service = TestBed.inject(AuthSessionInitializerService);
  });

  it('does nothing when there is no stored valid session', async () => {
    authSessionService.getValidSession.and.returnValue(null);

    await service.initSession();

    expect(userApiService.getAthlete).not.toHaveBeenCalled();
    expect(authSessionService.startSession).not.toHaveBeenCalled();
    expect(authSessionService.clearSession).not.toHaveBeenCalled();
  });

  it('loads the current user from backend and refreshes the session', async () => {
    const seededSession = buildSession();
    authSessionService.getValidSession.and.returnValue(seededSession);
    userApiService.getAthlete.and.returnValue(
      of({
        atletaUuid: 'ath-1',
        email: 'updated@atleta.cl',
        nombre: 'Jugador actualizado',
        genero: 'MASCULINO',
        createdAt: '2026-03-19T10:00:00Z',
      }),
    );

    await service.initSession();

    expect(userApiService.getAthlete).toHaveBeenCalledWith('ath-1');
    expect(authSessionService.startSession).toHaveBeenCalledWith({
      user: {
        atletaUuid: 'ath-1',
        email: 'updated@atleta.cl',
        nombre: 'Jugador actualizado',
        genero: 'MASCULINO',
        createdAt: '2026-03-19T10:00:00Z',
      },
      tokens: seededSession.tokens,
    });
  });

  it('rotates an expired access token before validating the restored user', async () => {
    const refreshed = buildSession();
    tokenStorage.getRefreshToken.and.returnValue('refresh-token');
    authSessionService.getValidSession.and.returnValues(null, refreshed, refreshed);
    sessionRefresh.refreshAccessToken.and.returnValue(of('access-2'));
    userApiService.getAthlete.and.returnValue(of({
      atletaUuid: 'ath-1', email: 'demo@atleta.cl', nombre: 'Demo',
    }));

    await service.initSession();

    expect(sessionRefresh.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(userApiService.getAthlete).toHaveBeenCalledWith('ath-1');
  });

  it('preserves the refresh token when startup refresh is temporarily unavailable', async () => {
    authSessionService.getValidSession.and.returnValue(null);
    tokenStorage.getRefreshToken.and.returnValue('refresh-token');
    sessionRefresh.refreshAccessToken.and.returnValue(throwError(() => ({ status: 503 })));

    await service.initSession();

    expect(authSessionService.clearSession).not.toHaveBeenCalled();
    expect(service.recoveryReason).toBe('server');

    const refreshed = buildSession();
    sessionRefresh.refreshAccessToken.and.returnValue(of('access-2'));
    authSessionService.getValidSession.and.returnValues(null, refreshed, refreshed);
    userApiService.getAthlete.and.returnValue(of(refreshed.user));
    await service.initSession();

    expect(sessionRefresh.refreshAccessToken).toHaveBeenCalledTimes(2);
    expect(service.recoveryReason).toBeNull();
    expect(userApiService.getAthlete).toHaveBeenCalledWith('ath-1');
  });

  it('clears the session when backend rejects the token', async () => {
    authSessionService.getValidSession.and.returnValue(buildSession());
    userApiService.getAthlete.and.returnValue(
      throwError(() => ({
        status: 401,
        message: 'expired',
      } satisfies ApiError)),
    );

    await service.initSession();

    expect(authSessionService.clearSession).toHaveBeenCalled();
    expect(authSessionService.startSession).not.toHaveBeenCalled();
  });

  it('keeps the seeded session when backend validation fails for network reasons', async () => {
    const seededSession = buildSession();
    authSessionService.getValidSession.and.returnValue(seededSession);
    userApiService.getAthlete.and.returnValue(
      throwError(() => ({
        status: 500,
        message: 'temporary failure',
      } satisfies ApiError)),
    );

    await service.initSession();

    expect(authSessionService.clearSession).not.toHaveBeenCalled();
    expect(authSessionService.startSession).not.toHaveBeenCalled();
  });
});

function buildSession(): AuthSession {
  return {
    user: {
      atletaUuid: 'ath-1',
      email: 'demo@atleta.cl',
      nombre: 'Demo',
    },
    tokens: {
      accessToken: 'token',
      refreshToken: 'refresh-token',
    },
  };
}
