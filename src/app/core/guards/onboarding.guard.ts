import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, timeout } from 'rxjs/operators';
import { UserApiService } from 'src/app/features/user/services/user-api.service';
import { ApiError } from '../models/api-error.model';
import { AuthSessionService } from '../services/auth-session.service';
import { createLoginRedirect, createOnboardingRecoveryRedirect } from './auth.guard';

export const onboardingCompletedGuard: CanActivateFn = (_route, state): Observable<boolean | UrlTree> => {
  const router = inject(Router);
  const authSessionService = inject(AuthSessionService);
  const userApiService = inject(UserApiService);

  const session = authSessionService.getValidSession();
  if (!session) {
    return of(createLoginRedirect(router, state));
  }

  return userApiService.getPlayerProfile(session.user.atletaUuid).pipe(
    switchMap((profile) => !profile.alias?.trim()
      ? of(router.createUrlTree(['/player/onboarding']))
      : userApiService.getPlayerPositions(session.user.atletaUuid).pipe(
        map((positions) =>
          positions.length >= 3 ? true : router.createUrlTree(['/player/onboarding']),
        ),
      ),
    ),
    timeout({ first: 15_000 }),
    catchError((error: Partial<ApiError>) => {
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
  const userApiService = inject(UserApiService);

  if (route.queryParamMap?.get('demo') === '1') {
    return of(true);
  }

  const session = authSessionService.getValidSession();
  if (!session) {
    return of(createLoginRedirect(router, state));
  }

  return userApiService.getPlayerProfile(session.user.atletaUuid).pipe(
    switchMap((profile) => !profile.alias?.trim()
      ? of(true)
      : userApiService.getPlayerPositions(session.user.atletaUuid).pipe(
        map((positions) => (positions.length >= 3 ? router.createUrlTree(['/home']) : true)),
      ),
    ),
    timeout({ first: 15_000 }),
    catchError((error: Partial<ApiError>) => {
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
