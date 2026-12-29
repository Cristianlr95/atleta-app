import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { OnboardingStatusService } from '../services/onboarding-status.service';
import { ApiError } from '../models/api-error.model';
import { AuthSessionService } from '../services/auth-session.service';
import { createLoginRedirect, createOnboardingRecoveryRedirect } from './auth.guard';

export const onboardingCompletedGuard: CanActivateFn = (_route, state): Observable<boolean | UrlTree> => {
  const router = inject(Router);
  const authSessionService = inject(AuthSessionService);
  const onboarding = inject(OnboardingStatusService);

  const session = authSessionService.getValidSession();
  if (!session) {
    return of(createLoginRedirect(router, state));
  }

  const revision = authSessionService.sessionRevision;
  const current = () => authSessionService.getValidSession()?.user.atletaUuid === session.user.atletaUuid
    && authSessionService.sessionRevision === revision;
  return onboarding.completed(session.user.atletaUuid).pipe(
    map(completed => !current() ? createLoginRedirect(router, state)
      : completed ? true : router.createUrlTree(['/player/onboarding'])),
    catchError((error: Partial<ApiError>) => {
      if (!current()) return of(createLoginRedirect(router, state));
      if (error.status === 404) {
        return of(router.createUrlTree(['/player/onboarding']));
      }

      if (error.status === 401 || error.status === 403) {
        authSessionService.clearSession();
        return of(createLoginRedirect(router, state));
      }

      return of(createOnboardingRecoveryRedirect(router, state.url, error.status));
    }),
  );
};

export const onboardingPendingGuard: CanActivateFn = (route, state): Observable<boolean | UrlTree> => {
  const router = inject(Router);
  const authSessionService = inject(AuthSessionService);
  const onboarding = inject(OnboardingStatusService);

  if (route.queryParamMap?.get('demo') === '1') {
    return of(true);
  }

  const session = authSessionService.getValidSession();
  if (!session) {
    return of(createLoginRedirect(router, state));
  }

  const revision = authSessionService.sessionRevision;
  const current = () => authSessionService.getValidSession()?.user.atletaUuid === session.user.atletaUuid
    && authSessionService.sessionRevision === revision;
  return onboarding.completed(session.user.atletaUuid).pipe(
    map(completed => !current() ? createLoginRedirect(router, state)
      : completed ? router.createUrlTree(['/home']) : true),
    catchError((error: Partial<ApiError>) => {
      if (!current()) return of(createLoginRedirect(router, state));
      if (error.status === 404) {
        return of(true);
      }

      if (error.status === 401 || error.status === 403) {
        authSessionService.clearSession();
        return of(createLoginRedirect(router, state));
      }

      return of(createOnboardingRecoveryRedirect(router, state.url, error.status));
    }),
  );
};
