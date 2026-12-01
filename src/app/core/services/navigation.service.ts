import { Injectable, Injector, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationExtras, Router } from '@angular/router';
import { NavController } from '@ionic/angular';

export type SafeNavigationExtras = NavigationExtras & { animated?: false };
type BackFallback = string | ((route: ActivatedRouteSnapshot) => readonly string[]);

@Injectable({ providedIn: 'root' })
export class NavigationService {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly mainBottomRoutes: Record<string, readonly string[]> = {
    home: ['/home'],
    matches: ['/matches'],
    social: ['/social'],
    ranking: ['/leaderboard'],
    profile: ['/player/profile'],
  };
  private lockedUntil = 0;
  private returning = false;
  private readonly lockMs = 450;

  async safeNavigate(commands: readonly string[], extras?: SafeNavigationExtras): Promise<boolean> {
    if (!this.canNavigate()) {
      return false;
    }

    this.lock();
    try {
      if (extras?.animated === false) {
        return await this.injector.get(NavController).navigateForward([...commands], extras);
      }
      return await this.router.navigate([...commands], extras);
    } catch {
      return false;
    }
  }

  async safeNavigateByUrl(url: string): Promise<boolean> {
    if (!this.canNavigate()) {
      return false;
    }

    if (this.router.url === url) {
      return true;
    }

    this.lock();
    try {
      return await this.router.navigateByUrl(url);
    } catch {
      return false;
    }
  }

  async goToLoginAfterLogout(url: string | string[] = ['/login']): Promise<boolean> {
    this.lock();
    try {
      return await this.injector.get(NavController).navigateRoot(url, { replaceUrl: true, animated: false });
    } catch {
      return false;
    }
  }

  async goToMainBottomSection(itemId: string): Promise<boolean> {
    const commands = this.mainBottomRoutes[itemId];
    if (!commands) {
      return false;
    }

    return this.safeNavigate(commands);
  }

  async goBack(): Promise<boolean> {
    const route = this.router.routerState.snapshot.root.firstChild;
    const fallback = route?.data['backFallback'] as BackFallback | undefined;
    if (!route || !fallback || this.returning) {
      return false;
    }

    this.returning = true;
    try {
      const navigation = this.injector.get(NavController);
      if (await navigation.pop()) {
        return true;
      }
      const target = typeof fallback === 'function' ? [...fallback(route)] : fallback;
      return await navigation.navigateRoot(target, { replaceUrl: true });
    } catch {
      return false;
    } finally {
      this.returning = false;
    }
  }

  private canNavigate(): boolean {
    return Date.now() > this.lockedUntil;
  }

  private lock(): void {
    this.lockedUntil = Date.now() + this.lockMs;
  }
}
