import { MetricHelpComponent } from 'src/app/shared/ui/metric-help/metric-help.component';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import { MetallicBottomNavComponent, MetallicBottomNavItem } from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { PlayerProfile } from '../../models/user.models';
import { UserApiService } from '../../services/user-api.service';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-public-player-detail-page',
  standalone: true,
  imports: [MetricHelpComponent, PageNavComponent, CommonModule, IonicModule, MetallicBottomNavComponent],
  templateUrl: './public-player-detail.page.html',
  styleUrls: ['./public-player-detail.page.scss'],
})
export class PublicPlayerDetailPage implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly userApiService = inject(UserApiService);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly destroy$ = new Subject<void>();

  readonly titleIconAsset = 'assets/icons/atleta-raster-v1/ic_nav_profile_96.png';
  profile: PlayerProfile | null = null;
  isLoading = false;
  avatarFailed = false;
  errorMessage: string | null = null;
  notFound = false;

  ionViewWillEnter(): void {
    this.loadProfile();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onRetry(): void {
    this.loadProfile();
  }

  onNavItemSelected(itemId: string): void { void this.navigationService.goToMainBottomSection(itemId); }

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav(this.navigationService.getPublicPlayerOrigin(), this.notificationBadgeService.totalPending());
  }

  genderLabel(gender: PlayerProfile['genero']): string {
    const labels = { MASCULINO: 'Masculino', FEMENINO: 'Femenino', OTRO: 'Otro' };
    return gender ? labels[gender] : 'Sin especificar';
  }

  private loadProfile(): void {
    const uuid = this.route.snapshot.paramMap.get('uuid');
    if (!uuid) {
      this.showError('El jugador solicitado no es válido.', true);
      return;
    }

    this.isLoading = true;
    this.profile = null;
    this.avatarFailed = false;
    this.errorMessage = null;
    this.notFound = false;
    this.userApiService
      .getPublicPlayerProfile(uuid)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.isLoading = false)),
      )
      .subscribe({
        next: (profile) => (this.profile = { ...profile, positions: [...(profile.positions ?? [])].sort((a, b) => a.prioridad - b.prioridad) }),
        error: (error: HttpErrorResponse) =>
          this.showError(
            error.status === 404
              ? 'Este perfil ya no está disponible.'
              : 'No pudimos cargar el perfil. Intenta nuevamente.',
            error.status === 404,
          ),
      });
  }

  private showError(message: string, notFound: boolean): void {
    this.errorMessage = message;
    this.notFound = notFound;
    this.isLoading = false;
  }
}
