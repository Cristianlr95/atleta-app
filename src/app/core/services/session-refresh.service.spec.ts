import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject, TimeoutError } from 'rxjs';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { APP_CONFIG } from '../config/app-config.token';
import { AuthSessionService } from './auth-session.service';
import { SessionRefreshService } from './session-refresh.service';
import { TokenStorageService } from './token-storage.service';

describe('SessionRefreshService', () => {
  let service: SessionRefreshService;
  let http: HttpTestingController;
  let authSession: jasmine.SpyObj<AuthSessionService>;
  let sessionEnded: Subject<string | undefined>;

  beforeEach(() => {
    sessionEnded = new Subject();
    authSession = jasmine.createSpyObj<AuthSessionService>('AuthSessionService', ['replaceTokens', 'startSession'],
      { sessionEnded$: sessionEnded.asObservable(), sessionRevision: 0 });
    authSession.replaceTokens.and.returnValue({
      user: { atletaUuid: 'ath-1', email: 'demo@atleta.cl', nombre: 'Demo' },
      tokens: { accessToken: 'access-2', refreshToken: 'refresh-2' },
    });
    TestBed.configureTestingModule({ providers: [
      SessionRefreshService,
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: APP_CONFIG, useValue: { apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'test' } },
      { provide: TokenStorageService, useValue: { getRefreshToken: () => 'refresh-1' } },
      { provide: AuthSessionService, useValue: authSession },
    ] });
    service = TestBed.inject(SessionRefreshService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('aborts an in-flight rotation at the session boundary', () => {
    const value = jasmine.createSpy('refresh destination');
    service.refreshAccessToken().subscribe(value);
    const request = http.expectOne('http://localhost:8080/api/v1/athletes/auth/refresh');
    sessionEnded.next('ath-1');
    expect(request.cancelled).toBeTrue();
    expect(value).not.toHaveBeenCalled();
    expect(authSession.replaceTokens).not.toHaveBeenCalled();
    expect(authSession.startSession).not.toHaveBeenCalled();
  });

  it('cancels a timed-out rotation and allows exactly one new request on retry', fakeAsync(() => {
    const url = 'http://localhost:8080/api/v1/athletes/auth/refresh';
    const errors: unknown[] = [];
    service.refreshAccessToken().subscribe({ error: (error) => errors.push(error) });
    service.refreshAccessToken().subscribe({ error: (error) => errors.push(error) });
    const request = http.expectOne(url);
    tick(15_000);

    expect(request.cancelled).toBeTrue();
    expect(errors.length).toBe(2);
    expect(errors[0]).toBeInstanceOf(TimeoutError);
    expect(authSession.replaceTokens).not.toHaveBeenCalled();

    service.refreshAccessToken().subscribe();
    service.refreshAccessToken().subscribe();
    http.expectOne(url).flush({ accessToken: 'access-2', refreshToken: 'refresh-2' });
    expect(authSession.replaceTokens).toHaveBeenCalledOnceWith('access-2', 'refresh-2');
  }));

  it('shares one rotation request and persists the new token pair', () => {
    const values: string[] = [];
    service.refreshAccessToken().subscribe((value) => values.push(value));
    service.refreshAccessToken().subscribe((value) => values.push(value));

    const request = http.expectOne('http://localhost:8080/api/v1/athletes/auth/refresh');
    expect(request.request.body).toEqual({ refreshToken: 'refresh-1' });
    request.flush({
      atletaUuid: 'ath-1', email: 'demo@atleta.cl', nombre: 'Demo',
      accessToken: 'access-2', refreshToken: 'refresh-2',
    });

    expect(values).toEqual(['access-2', 'access-2']);
    expect(authSession.replaceTokens).toHaveBeenCalledOnceWith('access-2', 'refresh-2');
  });
});
