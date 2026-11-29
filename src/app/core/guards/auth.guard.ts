import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { AuthSessionInitializerService } from '../services/auth-session-initializer.service';
import { AuthSessionService } from '../services/auth-session.service';

export const authGuard: CanActivateFn = (route, state) => {
  const authSessionService = inject(AuthSessionService);

  if (authSessionService.getValidSession()) return true;

  const router = inject(Router);
  const reason = inject(AuthSessionInitializerService).recoveryReason;
  if (reason) {
    return route.routeConfig?.path === 'player/onboarding-status'
      ? true
      : createOnboardingRecoveryRedirect(router, state.url, reason === 'offline' ? 0 : undefined);
  }

  return createLoginRedirect(router, state);
};

export function createLoginRedirect(
  router: Router,
  state?: Pick<RouterStateSnapshot, 'url'>,
): UrlTree {
  const next = state?.url?.trim();

  return router.createUrlTree(['/login'], {
    queryParams: next && next !== '/login' ? { next } : undefined,
  });
}

export const guestGuard: CanActivateFn = () =>
  inject(AuthSessionService).getValidSession() || inject(AuthSessionInitializerService).recoveryReason
    ? inject(Router).createUrlTree(['/home'])
    : true;

export function createOnboardingRecoveryRedirect(router: Router, next: string, status?: number): UrlTree {
  return router.createUrlTree(['/player/onboarding-status'], {
    queryParams: { reason: status === 0 ? 'offline' : 'server', next },
  });
}
