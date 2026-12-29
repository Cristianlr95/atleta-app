import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, defer, filter, finalize, map, of, shareReplay, startWith, take, tap, timeout } from 'rxjs';
import { UserApiService } from 'src/app/features/user/services/user-api.service';
import { AuthSessionService } from './auth-session.service';

/**
 * Navigation-only UX gate. A confirmed completed onboarding needn't add two
 * round trips to each main-tab transition. The backend still authorizes every
 * protected request; errors and incomplete onboarding are never cached.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingStatusService {
  private readonly auth = inject(AuthSessionService);
  private readonly users = inject(UserApiService);
  private readonly ttlMs = 15_000;
  private verified: { key: string; until: number } | null = null;
  private loading: { key: string; result$: Observable<boolean> } | null = null;

  completed(uuid: string): Observable<boolean> {
    return defer(() => {
      const key = this.key(uuid);
      if (this.verified?.key === key && this.verified.until > Date.now()) {
        return of(true);
      }
      if (this.loading?.key === key) {
        return this.loading.result$;
      }

      // Both reads are independent and cheap. Parallel execution bounds the
      // cold guard by the slower endpoint, not their combined latency.
      const positions$ = this.users.getPlayerPositions(uuid).pipe(
        map(items => ({ kind: 'ready' as const, count: items.length })),
        catchError((error: unknown) => of({ kind: 'error' as const, error })),
        startWith({ kind: 'pending' as const }),
      );
      const result$ = combineLatest([this.users.getPlayerProfile(uuid), positions$]).pipe(
        // Preserve the original incomplete-profile path even if the positions
        // endpoint is slow or unavailable. Only consult positions for aliases.
        map(([profile, positions]) => {
          if (!profile.alias?.trim()) return false;
          if (positions.kind === 'pending') return undefined;
          if (positions.kind === 'error') throw positions.error;
          return positions.count >= 3;
        }),
        filter((result): result is boolean => result !== undefined),
        take(1),
        timeout({ first: 15_000 }),
        tap(completed => {
          if (completed && this.key(uuid) === key && this.auth.getValidSession()?.user.atletaUuid === uuid) {
            this.verified = { key, until: Date.now() + this.ttlMs };
          }
        }),
        finalize(() => {
          if (this.loading?.result$ === result$) this.loading = null;
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.loading = { key, result$ };
      return result$;
    });
  }

  private key(uuid: string): string {
    return JSON.stringify([uuid, this.auth.sessionRevision, this.users.onboardingRevision]);
  }
}
