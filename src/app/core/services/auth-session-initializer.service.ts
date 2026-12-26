import { Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { UserApiService } from '../../features/user/services/user-api.service';
import { ApiError } from '../models/api-error.model';
import { AuthSessionService } from './auth-session.service';
import { SessionRefreshService } from './session-refresh.service';
import { TokenStorageService } from './token-storage.service';

@Injectable({ providedIn: 'root' })
export class AuthSessionInitializerService {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly injector = inject(Injector);
  private readonly tokenStorage = inject(TokenStorageService);

  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private refreshFailure: 'offline' | 'server' | null = null;

  get recoveryReason(): 'offline' | 'server' | null {
    return this.tokenStorage.getRefreshToken() ? this.refreshFailure : null;
  }

  initSession(): Promise<void> {
    if (this.initialized) {
      return Promise.resolve();
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.runInit().finally(() => {
      this.initialized = this.recoveryReason === null;
      this.initPromise = null;
    });

    return this.initPromise;
  }

  private async runInit(): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    let seededSession = this.authSessionService.getValidSession();
    if (!seededSession && this.tokenStorage.getRefreshToken()) {
      try {
        await firstValueFrom(this.injector.get(SessionRefreshService).refreshAccessToken());
        if (revision !== this.authSessionService.sessionRevision) return;
        this.refreshFailure = null;
        seededSession = this.authSessionService.getValidSession();
      } catch (error) {
        if (revision !== this.authSessionService.sessionRevision) return;
        const status = (error as Partial<ApiError> | undefined)?.status;
        if (status === 400 || status === 401 || status === 403) {
          this.refreshFailure = null;
          this.authSessionService.clearSession();
        } else {
          this.refreshFailure = status === 0 ? 'offline' : 'server';
        }
      }
    }
    if (!seededSession) {
      return;
    }

    this.refreshFailure = null;
    const userApiService = this.injector.get(UserApiService);

    try {
      const athlete = await firstValueFrom(
        userApiService.getAthlete(seededSession.user.atletaUuid).pipe(timeout({ first: 15_000 })),
      );
      if (revision !== this.authSessionService.sessionRevision) return;
      const session = this.authSessionService.getValidSession();
      if (session?.user.atletaUuid !== seededSession.user.atletaUuid) return;

      this.authSessionService.startSession({
        user: {
          atletaUuid: athlete.atletaUuid,
          email: athlete.email,
          nombre: athlete.nombre,
          genero: athlete.genero,
          createdAt: athlete.createdAt,
        },
        tokens: session.tokens,
      });
    } catch (error) {
      if (revision !== this.authSessionService.sessionRevision) return;
      const apiError = error as Partial<ApiError> | undefined;

      if (apiError?.status === 401 || apiError?.status === 403 || apiError?.status === 404) {
        this.authSessionService.clearSession();
      }
    }
  }
}
