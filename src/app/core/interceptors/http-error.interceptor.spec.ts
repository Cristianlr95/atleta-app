import { HttpErrorResponse, HttpHandler, HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthSessionService } from '../services/auth-session.service';
import { HttpErrorService } from '../services/http-error.service';
import { NavigationService } from '../services/navigation.service';
import { SessionRefreshService } from '../services/session-refresh.service';
import { HttpErrorInterceptor } from './http-error.interceptor';

describe('HttpErrorInterceptor refresh', () => {
  it('preserves the session when a refresh returns 503', (done) => {
    const session = jasmine.createSpyObj<AuthSessionService>('AuthSessionService', ['clearSession']);
    const navigation = jasmine.createSpyObj<NavigationService>('NavigationService', ['goToLoginAfterLogout']);
    TestBed.configureTestingModule({ providers: [
      HttpErrorInterceptor,
      HttpErrorService,
      { provide: SessionRefreshService, useValue: {
        refreshAccessToken: () => throwError(() => new HttpErrorResponse({ status: 503 })),
      } },
      { provide: AuthSessionService, useValue: session },
      { provide: NavigationService, useValue: navigation },
      { provide: Router, useValue: {} },
    ] });

    const handler: HttpHandler = {
      handle: () => throwError(() => new HttpErrorResponse({ status: 401 })),
    };
    TestBed.inject(HttpErrorInterceptor).intercept(new HttpRequest('GET', '/matches'), handler).subscribe({
      next: () => done.fail('Expected HTTP 503'),
      error: (error) => {
        expect(error.status).toBe(503);
        expect(session.clearSession).not.toHaveBeenCalled();
        expect(navigation.goToLoginAfterLogout).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('expires on a second 401 and retains the pending destination', async () => {
    const refresh = jasmine.createSpyObj<SessionRefreshService>('SessionRefreshService', ['refreshAccessToken']);
    refresh.refreshAccessToken.and.returnValue(of('access-2'));
    const session = jasmine.createSpyObj<AuthSessionService>('AuthSessionService', ['clearSession']);
    const navigation = jasmine.createSpyObj<NavigationService>('NavigationService', ['goToLoginAfterLogout']);
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      HttpErrorInterceptor,
      HttpErrorService,
      { provide: SessionRefreshService, useValue: refresh },
      { provide: AuthSessionService, useValue: session },
      { provide: NavigationService, useValue: navigation },
    ] });

    const router = TestBed.inject(Router);
    spyOn(router, 'getCurrentNavigation').and.returnValue({
      finalUrl: router.parseUrl('/matches/42'),
    } as ReturnType<Router['getCurrentNavigation']>);
    const handler = jasmine.createSpyObj<HttpHandler>('HttpHandler', ['handle']);
    handler.handle.and.callFake(() => throwError(() => new HttpErrorResponse({ status: 401 })));

    const request = TestBed.inject(HttpErrorInterceptor).intercept(new HttpRequest('GET', '/matches'), handler);
    await expectAsync(firstValueFrom(request)).toBeRejectedWith(jasmine.objectContaining({ status: 401 }));
    expect(handler.handle).toHaveBeenCalledTimes(2);
    expect(refresh.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(session.clearSession).toHaveBeenCalledTimes(1);
    expect(navigation.goToLoginAfterLogout).toHaveBeenCalledOnceWith('/login?next=%2Fmatches%2F42');
  });

  it('rotates once on 401 and retries the protected request with the new access token', (done) => {
    const refresh = jasmine.createSpyObj<SessionRefreshService>('SessionRefreshService', ['refreshAccessToken']);
    refresh.refreshAccessToken.and.returnValue(of('access-2'));
    const handler = jasmine.createSpyObj<HttpHandler>('HttpHandler', ['handle']);
    handler.handle.and.returnValues(
      throwError(() => new HttpErrorResponse({ status: 401 })),
      of(new HttpResponse({ status: 200 })),
    );
    const router = jasmine.createSpyObj<Router>('Router', ['serializeUrl'], { url: '/matches' });

    TestBed.configureTestingModule({ providers: [
      HttpErrorInterceptor,
      { provide: SessionRefreshService, useValue: refresh },
      { provide: AuthSessionService, useValue: jasmine.createSpyObj('AuthSessionService', ['clearSession']) },
      { provide: HttpErrorService, useValue: jasmine.createSpyObj('HttpErrorService', ['map']) },
      { provide: NavigationService, useValue: jasmine.createSpyObj('NavigationService', ['safeNavigateByUrl']) },
      { provide: Router, useValue: router },
    ] });

    const interceptor = TestBed.inject(HttpErrorInterceptor);
    interceptor.intercept(new HttpRequest('GET', 'http://localhost:8080/api/v1/matches'), handler).subscribe({
      next: () => {
        const retried = handler.handle.calls.mostRecent().args[0] as HttpRequest<unknown>;
        expect(retried.headers.get('Authorization')).toBe('Bearer access-2');
        expect(refresh.refreshAccessToken).toHaveBeenCalledTimes(1);
        done();
      },
      error: done.fail,
    });
  });
});
