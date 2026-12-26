import { CommonModule } from '@angular/common';
import { Component, OnDestroy, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { Observable, Subject, forkJoin, of, throwError } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { MatchHistoryViewItem, MatchHistoryService } from 'src/app/features/matches/services/match-history.service';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { OverallRating, RatingByRole, RoleType } from 'src/app/features/ratings/models/rating.models';
import { RatingsApiService } from 'src/app/features/ratings/services/ratings-api.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicFormSectionComponent } from 'src/app/shared/ui/metallic-form-section/metallic-form-section.component';
import { MetallicStatsComponent, Stat } from 'src/app/shared/ui/metallic-stats/metallic-stats.component';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

interface RoleStatView {
  role: RoleType;
  label: string;
  rating: number;
  matchesPlayed: number | null;
  progress: number;
}

interface RecentMatchView {
  id: number;
  title: string;
  detail: string;
  resultClass: string;
  result: string;
}

@Component({
  selector: 'app-stats-page',
  standalone: true,
  imports: [
    CommonModule,
    IonicModule,
    MetallicFormSectionComponent,
    MetallicStatsComponent,
    MetallicBottomNavComponent,
    PageNavComponent,
  ],
  templateUrl: './stats.page.html',
  styleUrls: ['./stats.page.scss'],
})
export class StatsPage implements OnDestroy {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly ratingsApiService = inject(RatingsApiService);
  private readonly matchHistoryService = inject(MatchHistoryService);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly cancelLoad$ = new Subject<void>();

  readonly titleIconAsset = 'assets/icons/atleta-raster-v1/ic_comp_stats_96.png';
  readonly summaryIconAsset = 'assets/icons/atleta-raster-v1/ic_comp_overall_96.png';
  readonly rolesIconAsset = 'assets/icons/atleta-raster-v1/ic_match_lineup_96.png';
  readonly trendIconAsset = 'assets/icons/atleta-raster-v1/ic_comp_streak_96.png';

  isLoading = false;
  errorMessage: string | null = null;
  summaryStats: Stat[] = this.emptySummaryStats();
  roleStats: RoleStatView[] = [];
  recentMatches: RecentMatchView[] = [];
  insight = 'Juega partidos finalizados para desbloquear lecturas de rendimiento.';

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('ranking', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    this.loadStats();
  }

  ngOnDestroy(): void {
    this.cancelLoad$.next();
    this.cancelLoad$.complete();
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  onRetry(): void {
    this.loadStats();
  }

  ionViewWillLeave(): void {
    this.cancelLoad$.next();
  }

  private loadStats(): void {
    this.cancelLoad$.next();
    const session = this.authSessionService.currentSession;
    if (!session) {
      this.errorMessage = 'No se encontró una sesión válida.';
      return;
    }

    const playerUuid = session.user.atletaUuid;
    this.isLoading = true;
    this.errorMessage = null;

    forkJoin({
      overall: this.emptyOnNotFound(this.ratingsApiService.getOverall(playerUuid), null),
      roles: this.emptyOnNotFound(this.ratingsApiService.getByRole(playerUuid), [] as RatingByRole[]),
      history: this.emptyOnNotFound(
        this.matchHistoryService.getPlayerHistory(playerUuid),
        [] as MatchHistoryViewItem[],
      ),
    })
      .pipe(
        takeUntil(this.cancelLoad$),
        finalize(() => (this.isLoading = false)),
      )
      .subscribe({
        next: ({ overall, roles, history }) => {
          void this.notificationBadgeService.refresh();
          this.applyStats(overall, roles, history.filter(item => item.played));
        },
        error: () => {
          this.errorMessage = 'No se pudieron cargar las estadísticas. Inténtalo de nuevo.';
          this.summaryStats = this.emptySummaryStats();
          this.roleStats = [];
          this.recentMatches = [];
        },
      });
  }

  private emptyOnNotFound<T>(request: Observable<T>, emptyValue: T): Observable<T> {
    return request.pipe(
      catchError((error: unknown) => this.isNotFoundError(error)
        ? of(emptyValue)
        : throwError(() => error)),
    );
  }

  private isNotFoundError(error: unknown): boolean {
    return typeof error === 'object'
      && error !== null
      && 'status' in error
      && error.status === 404;
  }

  private applyStats(
    overall: OverallRating | null,
    roles: RatingByRole[],
    history: MatchHistoryViewItem[],
  ): void {
    const countable = history.filter((item) => item.outcome !== null);
    const wins = countable.filter((item) => item.outcome === 'GANADO').length;
    const draws = countable.filter((item) => item.outcome === 'EMPATADO').length;
    const losses = countable.filter((item) => item.outcome === 'PERDIDO').length;
    const contributions = history.length && history.every(item => item.goals !== null && item.assists !== null)
      ? history.reduce((sum, item) => sum + (item.goals ?? 0) + (item.assists ?? 0), 0)
      : null;
    const totalMatches = countable.length;
    const winRate = countable.length > 0 ? Math.round((wins / countable.length) * 100) : 0;
    const bestRole = this.resolveBestRole(overall, roles);
    const versatility = overall?.versatilityIndex !== undefined && overall?.versatilityIndex !== null
      ? Math.round(overall.versatilityIndex * 100)
      : this.resolveVersatility(roles);

    this.summaryStats = [
      {
        label: 'OVR actual',
        value: overall ? overall.hybridOVR.toFixed(1) : '--',
        icon: 'overall',
        description: 'Promedio competitivo actual del jugador.',
      },
      {
        label: 'Rol destacado',
        value: bestRole ? `${this.roleLabel(bestRole.role)} ${bestRole.rating.toFixed(1)}` : '--',
        icon: 'best-role',
        valueClass: 'metallic-stat__value--small',
        description: 'Rol donde hoy tienes tu mejor rendimiento registrado.',
      },
      {
        label: 'Efectividad',
        value: countable.length > 0 ? `${winRate}%` : '--',
        icon: 'effectiveness',
        description: 'Porcentaje de victorias sobre partidos finalizados con resultado.',
      },
      {
        label: 'G+A',
        value: contributions ?? '--',
        icon: 'goal-contribution',
        description: 'Goles más asistencias registrados en tu historial.',
      },
    ];

    this.roleStats = this.buildRoleStats(overall, roles);
    this.recentMatches = this.buildRecentMatches(history);
    this.insight = this.buildInsight({
      totalMatches,
      wins,
      draws,
      losses,
      contributions,
      versatility,
      bestRoleLabel: bestRole ? this.roleLabel(bestRole.role) : null,
    });
  }

  private buildRoleStats(overall: OverallRating | null, roles: RatingByRole[]): RoleStatView[] {
    return this.orderedRoles().reduce<RoleStatView[]>((result, role) => {
      const record = roles.find(item => item.roleType === role);
      const rating = overall?.roleBreakdown?.[role] ?? record?.currentRating;
      if (rating == null || !Number.isFinite(rating)) return result;
      result.push({
        role,
        label: this.roleLabel(role),
        rating: Math.round(rating * 10) / 10,
        matchesPlayed: record?.matchesPlayed ?? null,
        progress: Math.max(0, Math.min(100, Math.round(rating))),
      });
      return result;
    }, []);
  }

  private buildRecentMatches(history: MatchHistoryViewItem[]): RecentMatchView[] {
    return [...history]
      .sort((a, b) => (b.scheduledAtEpoch ?? 0) - (a.scheduledAtEpoch ?? 0))
      .slice(0, 5)
      .map((item) => ({
        id: item.id,
        title: `${item.modalityLabel} - ${item.statusLabel}`,
        detail: `${item.dateLabel} | ${item.scoreLabel} | ${item.goals ?? 'N/D'}G ${item.assists ?? 'N/D'}A`,
        result: item.outcome === 'GANADO' ? 'Victoria' : item.outcome === 'PERDIDO' ? 'Derrota'
          : item.outcome === 'EMPATADO' ? 'Empate' : 'Sin resultado',
        resultClass: item.outcome === 'GANADO'
          ? 'stats-match--win'
          : item.outcome === 'PERDIDO'
            ? 'stats-match--loss'
            : item.outcome === 'EMPATADO'
              ? 'stats-match--draw'
              : 'stats-match--neutral',
      }));
  }

  private buildInsight(input: {
    totalMatches: number;
    wins: number;
    draws: number;
    losses: number;
    contributions: number | null;
    versatility: number;
    bestRoleLabel: string | null;
  }): string {
    if (input.totalMatches <= 0) {
      return 'Completa tu primer partido para activar tendencias, efectividad y lectura por roles.';
    }

    const resultLine = `${input.wins}V ${input.draws}E ${input.losses}D`;
    const roleLine = input.bestRoleLabel ? `Tu mejor rol actual es ${input.bestRoleLabel}.` : 'Aún no hay rol dominante.';
    const attack = input.contributions === null ? 'Aporte ofensivo incompleto.' : `Aporte ofensivo ${input.contributions} G+A.`;
    return `${resultLine}. ${roleLine} Versatilidad ${input.versatility}%. ${attack}`;
  }

  private resolveBestRole(overall: OverallRating | null, roles: RatingByRole[]): { role: RoleType; rating: number } | null {
    if (overall?.bestRole && Number.isFinite(Number(overall.bestRoleRating))) {
      return { role: overall.bestRole, rating: Number(overall.bestRoleRating) };
    }

    const best = [...roles].sort((a, b) => b.currentRating - a.currentRating)[0];
    return best ? { role: best.roleType, rating: best.currentRating } : null;
  }

  private resolveVersatility(roles: RatingByRole[]): number {
    if (roles.length === 0) {
      return 0;
    }
    const competitiveRoles = new Set(roles.filter((item) => item.currentRating >= 65).map((item) => item.roleType));
    return Math.round((competitiveRoles.size / this.orderedRoles().length) * 100);
  }

  private emptySummaryStats(): Stat[] {
    return [
      { label: 'OVR actual', value: '--', icon: 'overall' },
      { label: 'Rol destacado', value: '--', icon: 'best-role' },
      { label: 'Efectividad', value: '--', icon: 'effectiveness' },
      { label: 'G+A', value: '--', icon: 'goal-contribution' },
    ];
  }

  private orderedRoles(): RoleType[] {
    return ['ATAQUE', 'MEDIOCAMPO', 'CARRILERO', 'DEFENSA', 'ARQUERO', 'DT'];
  }

  private roleLabel(role: RoleType): string {
    const labels: Record<RoleType, string> = {
      ATAQUE: 'Ataque',
      MEDIOCAMPO: 'Mediocampo',
      CARRILERO: 'Carrilero',
      DEFENSA: 'Defensa',
      ARQUERO: 'Arquero',
      DT: 'DT',
    };

    return labels[role];
  }
}
