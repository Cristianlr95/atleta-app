import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, takeUntil } from 'rxjs';
import { API_ENDPOINTS } from '../constants/api-endpoints';
import { TokenStorageService } from '../services/token-storage.service';
import { AuthSessionService } from '../services/auth-session.service';
import { SESSION_CLEANUP_REQUEST } from '../services/api.service';

@Injectable()
export class AuthTokenInterceptor implements HttpInterceptor {
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly authSession = inject(AuthSessionService);


  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (this.isPublicEndpoint(req.url)) {
      return next.handle(req);
    }

    const token = this.tokenStorage.getAccessToken();
    if (!token) {
      return next.handle(req);
    }

    const request = next.handle(
      req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
        },
      }),
    );
    return req.context.get(SESSION_CLEANUP_REQUEST)
      ? request
      : request.pipe(takeUntil(this.authSession.sessionEnded$));
  }

  private isPublicEndpoint(url: string): boolean {
    return (
      url.includes(API_ENDPOINTS.auth.login) ||
      url.includes(API_ENDPOINTS.auth.registerAthlete) ||
      url.includes(API_ENDPOINTS.auth.googleLogin) ||
      url.includes(API_ENDPOINTS.auth.refresh) ||
      url.includes(API_ENDPOINTS.auth.logout) ||
      url.includes(API_ENDPOINTS.auth.passwordResetRequest) ||
      url.includes(API_ENDPOINTS.auth.passwordResetConfirm)
    );
  }
}
