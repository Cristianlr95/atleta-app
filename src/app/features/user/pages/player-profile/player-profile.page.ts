import { GameSignalDirective } from 'src/app/shared/ui/game-signal/game-signal.directive';
import { MetricHelpComponent } from 'src/app/shared/ui/metric-help/metric-help.component';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Observable, Subject, Subscription, firstValueFrom, forkJoin, interval, of, throwError, defer, map } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { DisplayReadCache } from 'src/app/core/services/display-read-cache.service';
import { APP_CONFIG } from 'src/app/core/config/app-config.token';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { MatchHistoryService, MatchHistoryViewItem } from 'src/app/features/matches/services/match-history.service';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { OverallRating, RatingByRole, RoleType } from 'src/app/features/ratings/models/rating.models';
import { RatingsApiService } from 'src/app/features/ratings/services/ratings-api.service';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { PlayerPositionDisplay } from 'src/app/shared/ui/metallic-player-positions/metallic-player-positions.component';
import {
  HexagonRole,
  HexagonRoleStat,
  MetallicRoleHexagonComponent,
} from 'src/app/shared/ui/metallic-role-hexagon/metallic-role-hexagon.component';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import { PlayerAssignedPosition } from '../../models/position.models';
import { PlayerAchievement, PlayerProfile } from '../../models/user.models';
import { PlayerPositionStateService } from '../../services/player-position-state.service';
import { ProfileAchievementsComponent } from './profile-achievements/profile-achievements.component';
import { UserApiService } from '../../services/user-api.service';

interface ProfileDisplaySnapshot {
  profile: PlayerProfile | null;
  achievements: PlayerAchievement[];
  overall: OverallRating | null;
  ratings: RatingByRole[];
  history: MatchHistoryViewItem[];
  positions: PlayerAssignedPosition[];
  failed: boolean;
  historyUnavailable: boolean;
}

interface OutcomeSummary {
  wins: number;
  draws: number;
  losses: number;
  total: number;
}

interface CompetitionSummary extends OutcomeSummary {
  matches: number;
  goals: number | null;
  assists: number | null;
}
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-player-profile',
  standalone: true,
  templateUrl: './player-profile.page.html',
  styleUrls: ['./player-profile.page.scss'],
  imports: [GameSignalDirective,MetricHelpComponent,
    PageNavComponent,
    CommonModule,
    IonicModule,
    ProfileAchievementsComponent,
    MetallicRoleHexagonComponent,
    MetallicBottomNavComponent,
  ],
})
export class PlayerProfilePage implements OnDestroy {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly appConfig = inject(APP_CONFIG);
  readonly uploadsEnabled = this.appConfig.uploadsEnabled !== false;
  private readonly userApiService = inject(UserApiService);
  private readonly displayReadCache = inject(DisplayReadCache);
  private readonly ratingsApiService = inject(RatingsApiService);
  private readonly matchHistoryService = inject(MatchHistoryService);
  private readonly playerPositionStateService = inject(PlayerPositionStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly navigationService = inject(NavigationService);
  private readonly router = inject(Router);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly appToastService = inject(AppToastService);
  private readonly errorMapper = inject(ErrorMapperService);

  private readonly destroy$ = new Subject<void>();
  private readonly leave$ = new Subject<void>();
  private readonly autoRefreshMs = 45000;
  private readonly isDemoMode: boolean;
  private autoRefreshSub: Subscription | null = null;

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly profileTitleIconAsset = `${this.iconBase}/ic_nav_profile_96.png`;
  readonly settingsIconAsset = `${this.iconBase}/ic_auth_security_96.png`;
  readonly achievementsSectionIconAsset = `${this.iconBase}/ic_comp_medal_96.png`;


  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('profile', this.notificationBadgeService.totalPending());
  }

  get currentPlayerUuid(): string | null {
    return this.authSessionService.currentSession?.user.atletaUuid ?? null;
  }

  isLoading = false;
  isRefreshing = false;
  hasSnapshot = false;
  snapshotStale = false;
  private profileLoadedScope: string | null = null;
  private profileLoadedGeneration = -1;
  private profileRequestInFlight = false;
  historyUnavailable = false;
  errorMessage: string | null = null;

  displayName = 'Jugador';
  displayAlias = 'Sin alias';
  displayEmail = '';
  overallText = 'Intermedio';
  overallHybridOvr: number | null = null;
  overallVersatilityPercent: number | null = null;
  overallBestRole: HexagonRole | null = null;
  overallBestRoleRating: number | null = null;
  profilePictureUrl: string | null = null;
  isPictureUploading = false;
  competition: CompetitionSummary = { matches: 0, goals: 0, assists: 0, wins: 0, draws: 0, losses: 0, total: 0 };

  roleStats: HexagonRoleStat[] = [];
  get roleStatValues() {
    return this.orderedRoles().map(role => ({ role, rating: this.roleStats.find(stat => stat.role === role)?.rating ?? null }));
  }

  get hasStatistics(): boolean {
    return this.roleStats.length > 0 || this.overallHybridOvr !== null || this.competition.matches > 0;
  }
  achievements: PlayerAchievement[] = [];
  playerPositions: PlayerPositionDisplay[] = [];
  constructor() {
    this.isDemoMode = this.route.snapshot.queryParamMap.get('demo') === '1';
  }

  ionViewWillEnter(): void {
    void this.notificationBadgeService.refresh();
    if (this.isDemoMode) {
      this.applyDemo('Jugador demo', 'demo@atleta.app');
      return;
    }

    this.loadProfile();
    this.startAutoRefresh();
  }

  ionViewWillLeave(): void {
    this.leave$.next();
    this.stopAutoRefresh();
  }

  ngOnDestroy(): void {
    this.leave$.next();
    this.leave$.complete();
    this.stopAutoRefresh();
    this.destroy$.next();
    this.destroy$.complete();
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  openSettings(): void {
    void this.router.navigate(['/player/settings']).catch(() => false);
  }

  openHistory(): void {
    void this.navigationService.safeNavigate(['/matches/history']);
  }

  retryStatistics(): void {
    this.loadProfile(true);
  }

  async onPictureSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!file) {
      return;
    }
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type) || file.size > 3 * 1024 * 1024) {
      await this.appToastService.error('Selecciona una imagen PNG, JPG o WebP de hasta 3 MB.');
      return;
    }
    const athleteUuid = this.authSessionService.currentSession?.user.atletaUuid;
    if (!athleteUuid) {
      await this.appToastService.error('Inicia sesión para guardar tu foto.');
      return;
    }
    try {
      this.isPictureUploading = true;
      const profile = await firstValueFrom(this.userApiService.uploadPlayerPicture(athleteUuid, file));
      this.profilePictureUrl = this.resolvePictureUrl(profile.pictureUrl);
      await this.appToastService.success('Foto de perfil actualizada.');
    } catch (error) {
      await this.appToastService.error(this.errorMapper.toUserMessage(error));
    } finally {
      this.isPictureUploading = false;
    }
  }

  private loadProfile(force = false): void {
    const session = this.authSessionService.currentSession;
    if (!session) {
      this.resetVisibleProfile();
      this.errorMessage = 'Inicia sesión para ver tus estadísticas.';
      return;
    }

    const atletaUuid = session.user.atletaUuid;
    const revision = this.authSessionService.sessionRevision;
    const scope = `${revision}:${atletaUuid}`;
    const cached = this.displayReadCache.peek<ProfileDisplaySnapshot>(scope, 'profile');
    const generation = this.displayReadCache.generation;
    if (this.profileRequestInFlight) return;
    if (this.profileLoadedScope !== scope || this.profileLoadedGeneration !== generation || (this.hasSnapshot && !cached)) this.resetVisibleProfile();
    if (cached) this.applySnapshot(session.user.nombre, session.user.email, cached.value, scope, generation);
    this.profileRequestInFlight = true;
    this.isLoading = !this.hasSnapshot;
    this.isRefreshing = this.hasSnapshot && (force || !cached || cached.stale);
    this.snapshotStale = this.hasSnapshot && (!cached || cached.stale);
    this.errorMessage = null;

    this.displayReadCache.read(scope, 'profile', () => this.fetchProfile(atletaUuid), {
      force,
      cacheable: snapshot => !snapshot.failed,
    }).pipe(
      takeUntil(this.leave$),
      finalize(() => {
        this.isLoading = false; this.isRefreshing = false; this.profileRequestInFlight = false;
        if (this.authSessionService.sessionRevision === revision && this.authSessionService.currentSession?.user.atletaUuid === atletaUuid && this.displayReadCache.generation !== generation) {
          this.snapshotStale = this.hasSnapshot;
          this.errorMessage = 'Los datos cambiaron. Reintenta para actualizar.';
        }
      }),
    ).subscribe({
      next: snapshot => {
        if (this.authSessionService.sessionRevision !== revision || this.authSessionService.currentSession?.user.atletaUuid !== atletaUuid || this.displayReadCache.generation !== generation) return;
        if (!snapshot.failed || !this.hasSnapshot) this.applySnapshot(session.user.nombre, session.user.email, snapshot, scope, generation);
        if (snapshot.failed) {
          this.snapshotStale = this.hasSnapshot;
          this.errorMessage = 'No pudimos cargar las estadísticas.';
        } else {
          this.snapshotStale = false;
        }
      },
      error: error => {
        if (this.authSessionService.sessionRevision !== revision || this.authSessionService.currentSession?.user.atletaUuid !== atletaUuid) return;
        if (error?.status === 401 || error?.status === 403) {
          this.displayReadCache.invalidate();
          this.resetVisibleProfile();
        }
        this.snapshotStale = this.hasSnapshot;
        this.errorMessage = 'No pudimos cargar las estadísticas.';
      },
    });
  }

  private fetchProfile(atletaUuid: string): Observable<ProfileDisplaySnapshot> {
    return defer(() => {
      let failed = false;
      let historyUnavailable = false;
      const recover = <T>(fallback: T, allow404 = false, history = false) => (error: { status?: number } | undefined) => {
        if (error?.status === 401 || error?.status === 403) return throwError(() => error);
        if (!allow404 || error?.status !== 404) {
          failed = true;
          if (history) historyUnavailable = true;
        }
        return of(fallback);
      };
      return forkJoin({
        profile: this.userApiService.getPlayerProfile(atletaUuid).pipe(catchError(recover<PlayerProfile | null>(null))),
        achievements: this.userApiService.getPlayerAchievements(atletaUuid).pipe(catchError(recover<PlayerAchievement[]>([]))),
        overall: this.ratingsApiService.getOverall(atletaUuid).pipe(catchError(recover<OverallRating | null>(null, true))),
        ratings: this.ratingsApiService.getByRole(atletaUuid).pipe(catchError(recover<RatingByRole[]>([], true))),
        history: this.matchHistoryService.getPlayerHistory(atletaUuid, { requireRatings: true }).pipe(catchError(recover<MatchHistoryViewItem[]>([], false, true))),
        positions: this.userApiService.getPlayerPositions(atletaUuid).pipe(catchError(recover(this.playerPositionStateService.getByPlayer(atletaUuid)))),
      }).pipe(map(result => ({ ...result, failed, historyUnavailable })));
    });
  }

  private applySnapshot(name: string, email: string, snapshot: ProfileDisplaySnapshot, scope: string, generation: number): void {
    this.applyProfileData(name, email, snapshot.profile, snapshot.overall, snapshot.ratings, snapshot.history, snapshot.positions);
    this.achievements = snapshot.achievements;
    this.historyUnavailable = snapshot.historyUnavailable;
    this.hasSnapshot = !snapshot.failed;
    this.profileLoadedScope = scope;
    this.profileLoadedGeneration = generation;
  }

  private resetVisibleProfile(): void {
    this.profileLoadedScope = null;
    this.profileLoadedGeneration = -1;
    this.hasSnapshot = false;
    this.snapshotStale = false;
    this.historyUnavailable = false;
    this.displayName = 'Jugador';
    this.displayAlias = 'Sin alias';
    this.displayEmail = '';
    this.profilePictureUrl = null;
    this.competition = { matches: 0, goals: 0, assists: 0, wins: 0, draws: 0, losses: 0, total: 0 };
    this.overallText = 'Intermedio';
    this.overallHybridOvr = null;
    this.overallVersatilityPercent = null;
    this.overallBestRole = null;
    this.overallBestRoleRating = null;
    this.roleStats = [];
    this.achievements = [];
    this.playerPositions = [];
  }

  private startAutoRefresh(): void {
    if (this.autoRefreshSub) {
      return;
    }

    this.autoRefreshSub = interval(this.autoRefreshMs)
      .pipe(takeUntil(this.leave$), takeUntil(this.destroy$))
      .subscribe(() => this.loadProfile(true));
  }

  private stopAutoRefresh(): void {
    if (!this.autoRefreshSub) {
      return;
    }
    this.autoRefreshSub.unsubscribe();
    this.autoRefreshSub = null;
  }

  private applyProfileData(
    sessionName: string,
    sessionEmail: string,
    profile: PlayerProfile | null,
    overall: OverallRating | null,
    ratings: RatingByRole[],
    history: MatchHistoryViewItem[],
    positions: PlayerAssignedPosition[],
  ): void {
    this.displayName = sessionName || 'Jugador';
    this.displayAlias = profile?.alias || overall?.alias || 'Sin alias';
    this.displayEmail = sessionEmail;
    this.profilePictureUrl = this.resolvePictureUrl(profile?.pictureUrl);

    const mappedHexagon = this.mapRoleStats(overall, ratings);
    this.roleStats = mappedHexagon;

    this.overallText = overall?.classification || 'Intermedio';
    this.overallHybridOvr = overall?.hybridOVR ?? null;
    this.overallVersatilityPercent =
      overall?.versatilityIndex !== undefined && overall?.versatilityIndex !== null
        ? Math.round(overall.versatilityIndex * 100)
        : null;
    this.overallBestRole = (overall?.bestRole as HexagonRole | undefined) ?? null;
    this.overallBestRoleRating = overall?.bestRoleRating ?? null;
    const outcomeSummary = this.summarizeOutcomes(history);

    const played = history.filter(item => item.played);
    this.competition = {
      ...outcomeSummary,
      matches: outcomeSummary.total,
      goals: played.every(item => item.goals !== null) ? played.reduce((total, item) => total + (item.goals ?? 0), 0) : null,
      assists: played.every(item => item.assists !== null) ? played.reduce((total, item) => total + (item.assists ?? 0), 0) : null,
    };
    this.playerPositions = this.toPositionDisplay(positions);
  }

  roleDisplay(role: HexagonRole | null): string {
    const labels: Record<HexagonRole, string> = {
      ATAQUE: 'Ataque',
      MEDIOCAMPO: 'Mediocampo',
      CARRILERO: 'Carrilero',
      DEFENSA: 'Defensa',
      ARQUERO: 'Arquero',
      DT: 'DT',
    };
    return role ? labels[role] : '--';
  }

  private summarizeOutcomes(history: MatchHistoryViewItem[]): OutcomeSummary {
    const outcomes = history.map((item) => item.outcome).filter((value): value is NonNullable<typeof value> => value !== null);
    const wins = outcomes.filter((outcome) => outcome === 'GANADO').length;
    const draws = outcomes.filter((outcome) => outcome === 'EMPATADO').length;
    const losses = outcomes.filter((outcome) => outcome === 'PERDIDO').length;

    return {
      wins,
      draws,
      losses,
      total: wins + draws + losses,
    };
  }

  private applyDemo(name?: string, email?: string): void {
    this.displayName = name || 'Jugador demo';
    this.displayAlias = 'El Todoterreno';
    this.displayEmail = email || 'demo@atleta.app';
    this.profilePictureUrl = 'assets/fixtures/player-profile-demo.png';
    this.roleStats = this.demoHexagon();
    this.competition = { matches: 18, goals: 12, assists: 6, wins: 11, draws: 3, losses: 4, total: 18 };
    this.achievements = this.demoAchievements();
    this.playerPositions = [
      { name: 'Delantero', priorityLabel: 'Principal' },
      { name: 'Mediocampista', priorityLabel: 'Secundaria' },
      { name: 'Defensa', priorityLabel: 'Terciaria' },
    ];
    this.overallText = 'Experto';
    this.overallHybridOvr = 83.8;
    this.overallVersatilityPercent = 67;
    this.overallBestRole = 'ATAQUE';
    this.overallBestRoleRating = 85;
  }

  private demoAchievements(): PlayerAchievement[] {
    return [
      { code: 'TOP_SCORER', title: 'Goleador', description: 'Marca goles en partidos finalizados.', metricLabel: 'goles', currentValue: 12, nextThreshold: 15, progressPercent: 80, tier: 'BRONZE', unlocked: true },
      { code: 'TOP_ASSIST', title: 'Asistente máximo', description: 'Genera goles para tu equipo.', metricLabel: 'asistencias', currentValue: 6, nextThreshold: 12, progressPercent: 50, tier: 'BRONZE', unlocked: true },
      { code: 'MATCH_VETERAN', title: 'Partidos jugados', description: 'Compite y confirma presencia en partidos finalizados.', metricLabel: 'partidos', currentValue: 18, nextThreshold: 30, progressPercent: 60, tier: 'BRONZE', unlocked: true },
      { code: 'MATCH_CREATOR', title: 'Creador de partidos', description: 'Organiza encuentros válidos para la comunidad.', metricLabel: 'partidos creados', currentValue: 3, nextThreshold: 10, progressPercent: 30, tier: 'BRONZE', unlocked: true },
      { code: 'MATCH_WINNER', title: 'Partidos ganados', description: 'Acumula victorias en partidos finalizados.', metricLabel: 'victorias', currentValue: 4, nextThreshold: 5, progressPercent: 80, tier: null, unlocked: false },
    ];
  }


  private toPositionDisplay(positions: PlayerAssignedPosition[]): PlayerPositionDisplay[] {
    return positions.map((position) => ({
      name: position.positionName,
      priorityLabel: this.priorityLabel(position.prioridad),
    }));
  }

  private resolvePictureUrl(pictureUrl?: string): string | null {
    if (!pictureUrl) {
      return null;
    }
    if (/^https?:\/\//i.test(pictureUrl)) {
      return pictureUrl;
    }
    const apiOrigin = this.appConfig.apiBaseUrl.replace(/\/api\/v1\/?$/, '');
    return `${apiOrigin}${pictureUrl.startsWith('/') ? pictureUrl : `/${pictureUrl}`}`;
  }

  private priorityLabel(prioridad: number): string {
    if (prioridad === 1) {
      return 'Principal';
    }

    if (prioridad === 2) {
      return 'Secundaria';
    }

    return 'Terciaria';
  }

  private mapRoleStats(overall: OverallRating | null, ratings: RatingByRole[]): HexagonRoleStat[] {
    const fromBreakdown = this.mapFromRoleBreakdown(overall?.roleBreakdown ?? null);
    if (fromBreakdown.length > 0) {
      return fromBreakdown;
    }

    if (ratings.length === 0) {
      return [];
    }

    const byRole = new Map<RoleType, number>();
    for (const rating of ratings) {
      if (!Number.isFinite(rating.currentRating)) continue;
      const previous = byRole.get(rating.roleType);
      if (previous === undefined || rating.currentRating > previous) {
        byRole.set(rating.roleType, rating.currentRating);
      }
    }

    const stats: HexagonRoleStat[] = [];
    for (const role of this.orderedRoles()) {
      const value = byRole.get(role);
      if (value !== undefined) stats.push({ role, rating: Math.round(value * 10) / 10 });
    }
    return stats;
  }

  private mapFromRoleBreakdown(
    roleBreakdown: OverallRating['roleBreakdown'] | null,
  ): HexagonRoleStat[] {
    if (!roleBreakdown) {
      return [];
    }

    const stats: HexagonRoleStat[] = [];
    for (const role of this.orderedRoles()) {
      const value = roleBreakdown[role];
      if (typeof value === 'number' && Number.isFinite(value)) stats.push({ role, rating: Math.round(value * 10) / 10 });
    }
    return stats;
  }

  private orderedRoles(): RoleType[] {
    return ['ATAQUE', 'MEDIOCAMPO', 'CARRILERO', 'DEFENSA', 'ARQUERO', 'DT'];
  }

  private averageFromRoles(stats: HexagonRoleStat[]): number {
    const sum = stats.reduce((acc, item) => acc + item.rating, 0);
    return sum / stats.length;
  }

  private versatilityPercent(stats: HexagonRoleStat[]): number {
    const over65 = stats.filter((item) => item.rating >= 65).length;
    return Math.round((over65 / stats.length) * 100);
  }

  private bestRole(stats: HexagonRoleStat[]): string {
    return stats.reduce((best, current) =>
      current.rating > best.rating ? current : best,
    ).role;
  }

  private toRoleAbbreviation(role: string | null | undefined): string {
    if (!role) {
      return '--';
    }

    const normalizedRole = role.toUpperCase();
    const abbreviations: Record<string, string> = {
      ATAQUE: 'ATQ',
      MEDIOCAMPO: 'MED',
      CARRILERO: 'CAR',
      DEFENSA: 'DEF',
      ARQUERO: 'ARQ',
      DT: 'DT',
    };

    return abbreviations[normalizedRole] ?? normalizedRole.slice(0, 3);
  }

  private demoHexagon(): HexagonRoleStat[] {
    return [
      { role: 'ATAQUE', rating: 85 },
      { role: 'MEDIOCAMPO', rating: 78 },
      { role: 'CARRILERO', rating: 72 },
      { role: 'DEFENSA', rating: 65 },
      { role: 'ARQUERO', rating: 55 },
      { role: 'DT', rating: 60 },
    ];
  }

}

