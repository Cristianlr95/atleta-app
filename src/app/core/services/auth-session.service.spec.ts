import { TestBed } from '@angular/core/testing';
import { provideAppConfigMock } from '../../../test/testbed-providers';
import { AuthSession } from '../models/auth-session.model';
import { AuthSessionService } from './auth-session.service';

describe('AuthSessionService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('rehydrates a stored session when the token is still valid', () => {
    TestBed.configureTestingModule({
      providers: [AuthSessionService, provideAppConfigMock()],
    });

    const service = TestBed.inject(AuthSessionService);
    service.startSession(buildSession(buildJwt({ sub: 'ath-1', email: 'demo@atleta.cl', nombre: 'Demo', exp: futureExp() })));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [AuthSessionService, provideAppConfigMock()],
    });

    const restored = TestBed.inject(AuthSessionService);

    expect(restored.currentSession?.user.atletaUuid).toBe('ath-1');
    expect(restored.currentSession?.user.nombre).toBe('Demo');
    expect(restored.isAuthenticated).toBeTrue();
  });

  it('clears the session when the stored token is expired', () => {
    TestBed.configureTestingModule({
      providers: [AuthSessionService, provideAppConfigMock()],
    });

    const service = TestBed.inject(AuthSessionService);
    service.startSession(buildSession(buildJwt({ sub: 'ath-2', exp: pastExp() })));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [AuthSessionService, provideAppConfigMock()],
    });

    const restored = TestBed.inject(AuthSessionService);

    expect(restored.currentSession).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('updates and persists the current user without replacing authentication tokens', () => {
    TestBed.configureTestingModule({
      providers: [AuthSessionService, provideAppConfigMock()],
    });
    const service = TestBed.inject(AuthSessionService);
    const token = buildJwt({ sub: 'ath-1', exp: futureExp() });
    service.startSession(buildSession(token));

    const updated = service.updateCurrentUser({ nombre: 'Nombre editado' });

    expect(updated?.user.nombre).toBe('Nombre editado');
    expect(updated?.tokens.accessToken).toBe(token);
    expect(service.currentSession?.user.nombre).toBe('Nombre editado');
  });

  it('keeps an expired session recoverable when a refresh token exists', () => {
    TestBed.configureTestingModule({ providers: [AuthSessionService, provideAppConfigMock()] });
    const service = TestBed.inject(AuthSessionService);
    const expired = buildSession(buildJwt({ sub: 'ath-2', exp: pastExp() }));
    expired.tokens.refreshToken = 'refresh-token';
    service.startSession(expired);

    expect(service.currentSession).toBeNull();
    expect(localStorage.length).toBeGreaterThan(0);
  });

  it('replaces rotated tokens while preserving the authenticated user', () => {
    TestBed.configureTestingModule({ providers: [AuthSessionService, provideAppConfigMock()] });
    const service = TestBed.inject(AuthSessionService);
    service.startSession(buildSession(buildJwt({ sub: 'ath-1', exp: futureExp() })));

    const updated = service.replaceTokens(buildJwt({ sub: 'ath-1', exp: futureExp() }), 'refresh-2');

    expect(updated?.user.atletaUuid).toBe('ath-1');
    expect(updated?.tokens.refreshToken).toBe('refresh-2');
  });

  it('clears the previous refresh token when a new account starts without one', () => {
    TestBed.configureTestingModule({ providers: [AuthSessionService, provideAppConfigMock()] });
    const service = TestBed.inject(AuthSessionService);
    const first = buildSession(buildJwt({ sub: 'ath-1', exp: futureExp() }));
    const ended: Array<string | undefined> = [];
    service.sessionEnded$.subscribe(uuid => ended.push(uuid));
    service.startSession({ ...first, tokens: { ...first.tokens, refreshToken: 'old-refresh' } });
    service.startSession({ ...first, user: { ...first.user, atletaUuid: 'ath-2' } });
    expect(service.currentSession?.user.atletaUuid).toBe('ath-2');
    expect(service.currentSession?.tokens.refreshToken).toBeUndefined();
    expect(ended).toEqual(['ath-1']);
    expect(Object.values(localStorage)).not.toContain('old-refresh');
  });
});

function buildSession(accessToken: string): AuthSession {
  return {
    user: {
      atletaUuid: 'ath-1',
      email: 'demo@atleta.cl',
      nombre: 'Demo',
    },
    tokens: {
      accessToken,
    },
  };
}

function buildJwt(payload: Record<string, unknown>): string {
  return `${toBase64Url({ alg: 'HS256', typ: 'JWT' })}.${toBase64Url(payload)}.signature`;
}

function toBase64Url(value: Record<string, unknown>): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function futureExp(): number {
  return Math.floor(Date.now() / 1000) + 60 * 60;
}

function pastExp(): number {
  return Math.floor(Date.now() / 1000) - 60;
}
