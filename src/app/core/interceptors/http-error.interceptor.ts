import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpContextToken,
  HttpRequest,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, throwError, TimeoutError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { API_ENDPOINTS } from '../constants/api-endpoints';
import { createLoginRedirect } from '../guards/auth.guard';
import { SESSION_CLEANUP_REQUEST } from '../services/api.service';
import { AuthSessionService } from '../services/auth-session.service';
import { HttpErrorService } from '../services/http-error.service';
import { NavigationService } from '../services/navigation.service';
import { SessionRefreshService } from '../services/session-refresh.service';

const AUTH_RETRY = new HttpContextToken<boolean>(() => false);

@Injectable()
export class HttpErrorInterceptor implements HttpInterceptor {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly httpErrorService = inject(HttpErrorService);
  private readonly navigationService = inject(NavigationService);
  private readonly router = inject(Router);
  private readonly sessionRefreshService = inject(SessionRefreshService);

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(req).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status !== 401 || this.isPublicEndpoint(req) || req.context.get(SESSION_CLEANUP_REQUEST)) {
          return throwError(() => this.httpErrorService.map(error));
        }

        if (!req.context.get(AUTH_RETRY)) {
          return this.sessionRefreshService.refreshAccessToken().pipe(
            catchError((refreshError: unknown) => {
              if (refreshError instanceof TimeoutError) return throwError(() => refreshError);
              if (refreshError instanceof HttpErrorResponse && ![400, 401, 403].includes(refreshError.status)) {
                return throwError(() => this.httpErrorService.map(refreshError));
              }
              return this.expireSession(refreshError);
            }),
            switchMap((accessToken) => next.handle(req.clone({
              context: req.context.set(AUTH_RETRY, true),
              setHeaders: { Authorization: `Bearer ${accessToken}` },
            })).pipe(
              catchError((retryError: HttpErrorResponse) => retryError.status === 401
                ? this.expireSession(retryError)
                : throwError(() => this.httpErrorService.map(retryError))),
            )),
          );
        }

        return this.expireSession(error);
      }),
    );
  }

  private isPublicEndpoint(req: HttpRequest<unknown>): boolean {
    const publicPaths = [
      API_ENDPOINTS.auth.login,
      API_ENDPOINTS.auth.registerAthlete,
      API_ENDPOINTS.auth.googleLogin,
      API_ENDPOINTS.auth.refresh,
      API_ENDPOINTS.auth.logout,
      API_ENDPOINTS.auth.passwordResetRequest,
      API_ENDPOINTS.auth.passwordResetConfirm,
    ];
    return publicPaths.some((path) => req.url.includes(path));
  }

  private expireSession(error: unknown): Observable<never> {
    const destination = this.router.getCurrentNavigation()?.finalUrl;
    const next = destination ? this.router.serializeUrl(destination) : this.router.url;
    const loginUrl = this.router.serializeUrl(createLoginRedirect(this.router, { url: next }));
    const revision = this.authSessionService.sessionRevision;
    // Let the request deliver its 401 before cancelling the remaining requests.
    queueMicrotask(() => {
      if (revision !== this.authSessionService.sessionRevision) return;
      this.authSessionService.clearSession();
      void this.navigationService.goToLoginAfterLogout(loginUrl);
    });
    return throwError(() => error instanceof HttpErrorResponse ? this.httpErrorService.map(error) : error);
  }
}
