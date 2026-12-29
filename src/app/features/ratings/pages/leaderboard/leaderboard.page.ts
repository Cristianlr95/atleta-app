import { RankingPodiumComponent } from 'src/app/shared/ui/ranking-podium/ranking-podium.component';
import { GameSignalDirective } from 'src/app/shared/ui/game-signal/game-signal.directive';
import { MetricHelpComponent } from 'src/app/shared/ui/metric-help/metric-help.component';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { DisplayReadCache, DisplaySnapshot } from 'src/app/core/services/display-read-cache.service';
import { APP_CONFIG } from 'src/app/core/config/app-config.token';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { TeamExternalRecord, TeamSummary } from 'src/app/features/teams/models/team.models';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import {
  LeaderboardDisplayRow,
  MetallicLeaderboardComponent,
} from 'src/app/shared/ui/metallic-leaderboard/metallic-leaderboard.component';
import { LeaderboardPosition, RoleType } from '../../models/rating.models';
import { LeaderboardService, LeaderboardViewSnapshot } from '../../services/leaderboard.service';
import {
  RANKING_DEMO_RECORD,
  RANKING_DEMO_ROWS,
  RANKING_DEMO_TEAM,
} from './leaderboard-demo.data';

type RankingScope = 'PLATFORM' | 'TEAM';
type RankingMode = 'OVERALL' | 'ROLE';
type RankingSort = 'RANK' | 'OVR' | 'MATCHES' | 'NAME';
type SnapshotKind = 'overall' | 'team';
type RoleSnapshot = { value: LeaderboardViewSnapshot; at: number };
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-leaderboard-page',
  standalone: true,
  templateUrl: './leaderboard.page.html',
  styleUrls: ['./leaderboard.page.scss'],
  imports: [GameSignalDirective, RankingPodiumComponent,MetricHelpComponent,
    PageNavComponent,
    CommonModule,
    FormsModule,
    IonicModule,
    MetallicCardComponent,
    MetallicLeaderboardComponent,
    MetallicBottomNavComponent,
  ],
})
export class LeaderboardPage implements OnDestroy {
  private readonly leaderboardService = inject(LeaderboardService);
  private readonly displayReadCache = inject(DisplayReadCache);
  private readonly teamApiService = inject(TeamApiService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly appConfig = inject(APP_CONFIG);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly titleIconAsset = `${this.iconBase}/ic_nav_ranking_96.png`;
  readonly overallSectionIconAsset = `${this.iconBase}/ic_comp_trophy_96.png`;
  readonly roleSectionIconAsset = `${this.iconBase}/ic_comp_stats_96.png`;

  readonly roleOptions: ReadonlyArray<{ role: RoleType; label: string; iconAsset: string }> = [
    { role: 'ATAQUE', label: 'Ataque', iconAsset: `${this.iconBase}/ic_role_attack_96.png` },
    { role: 'MEDIOCAMPO', label: 'Mediocampo', iconAsset: `${this.iconBase}/ic_role_midfield_96.png` },
    { role: 'CARRILERO', label: 'Carrilero', iconAsset: `${this.iconBase}/ic_role_wingback_96.png` },
    { role: 'DEFENSA', label: 'Defensa', iconAsset: `${this.iconBase}/ic_role_defense_96.png` },
    { role: 'ARQUERO', label: 'Arquero', iconAsset: `${this.iconBase}/ic_role_goalkeeper_96.png` },
    { role: 'DT', label: 'DT', iconAsset: `${this.iconBase}/ic_role_coach_96.png` },
  ];

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('ranking', this.notificationBadgeService.totalPending());
  }

  private profileSession: string | null = null;
  private loadedUserId: string | null = null;
  private loadedRevision: number | null = null;
  private loadedGeneration = -1;
  private readonly snapshotTtl = 15_000;
  private readonly roleSnapshots = new Map<RoleType, RoleSnapshot>();
  private overallLoadedAt = 0;
  private teamsLoadedAt = 0;
  private visibleTeamId: number | null = null;
  private teamLoadedAt = 0;
  private readonly overallChange$ = new Subject<void>();
  private readonly leave$ = new Subject<void>();
  private readonly roleChange$ = new Subject<void>();
  private readonly teamChange$ = new Subject<void>();

  selectedScope: RankingScope = 'PLATFORM';
  selectedMode: RankingMode = 'OVERALL';
  selectedRole: RoleType = 'ATAQUE';

  isLoadingOverall = false;
  isLoadingByRole = false;
  isLoadingTeams = false;
  isLoadingTeamRows = false;
  isLoadingTeamRecord = false;

  overallError: string | null = null;
  roleError: string | null = null;
  teamsError: string | null = null;
  teamRowsError: string | null = null;
  teamRecordError: string | null = null;

  overallRows: LeaderboardDisplayRow[] = [];
  byRoleRows: LeaderboardDisplayRow[] = [];
  teamRows: LeaderboardDisplayRow[] = [];

  teams: TeamSummary[] = [];
  selectedTeamId: number | null = null;
  overallPosition: LeaderboardPosition | null = null;
  rolePosition: LeaderboardPosition | null = null;
  teamPosition: LeaderboardPosition | null = null;
  teamRecord: TeamExternalRecord | null = null;
  searchTerm = '';
  selectedSort: RankingSort = 'RANK';

  get currentUserId(): string | null {
    return this.authSessionService.currentSession?.user.atletaUuid ?? null;
  }

  get modeRows(): LeaderboardDisplayRow[] {
    if (this.selectedScope === 'TEAM') {
      return this.teamRows;
    }
    return this.selectedMode === 'ROLE' ? this.byRoleRows : this.overallRows;
  }

  get modeTitle(): string {
    if (this.selectedScope === 'TEAM') {
      return 'Ranking de Mi Equipo';
    }
    if (this.selectedMode === 'ROLE') {
      const selected = this.roleOptions.find((item) => item.role === this.selectedRole);
      return `Ranking ${selected?.label ?? this.selectedRole}`;
    }
    return 'Ranking OVR Global';
  }

  get usesDevelopmentDemo(): boolean {
    return (
      this.modeRows.some((row) => RANKING_DEMO_ROWS.includes(row)) ||
      (this.selectedScope === 'TEAM' && this.teamRecord === RANKING_DEMO_RECORD)
    );
  }

  get filteredRows(): LeaderboardDisplayRow[] {
    const query = this.searchTerm.trim().toLocaleLowerCase();
    const rows = query
      ? this.modeRows.filter((row) => `${row.alias} ${row.roleText ?? ''}`.toLocaleLowerCase().includes(query))
      : [...this.modeRows];
    return rows.sort((left, right) => {
      switch (this.selectedSort) {
        case 'NAME':
          return left.alias.localeCompare(right.alias, 'es');
        case 'OVR':
          return this.ovrValue(right) - this.ovrValue(left);
        case 'MATCHES':
          return (right.matchesPlayed ?? 0) - (left.matchesPlayed ?? 0);
        default:
          return left.rank - right.rank;
      }
    });
  }

  get modeLoading(): boolean {
    if (this.selectedScope === 'TEAM') {
      return this.isLoadingTeams || this.isLoadingTeamRows;
    }
    return this.selectedMode === 'ROLE' ? this.isLoadingByRole : this.isLoadingOverall;
  }

  get modeError(): string | null {
    if (this.selectedScope === 'TEAM') {
      return this.teamRowsError || this.teamsError;
    }
    return this.selectedMode === 'ROLE' ? this.roleError : this.overallError;
  }

  get hasModeSnapshot(): boolean {
    if (this.usesDevelopmentDemo) return false;
    if (this.selectedScope === 'TEAM') return this.visibleTeamId === this.selectedTeamId && this.teamLoadedAt > 0;
    return this.selectedMode === 'ROLE' ? this.roleSnapshots.has(this.selectedRole) : this.overallLoadedAt > 0;
  }

  get modeRefreshing(): boolean { return this.modeLoading && this.hasModeSnapshot; }
  get modeStale(): boolean { return this.hasModeSnapshot && (!!this.modeError || this.modeRefreshing); }

  private get displayScope(): string | null {
    return this.currentUserId ? `${this.authSessionService.sessionRevision}:${this.currentUserId}` : null;
  }

  get emptyMessage(): string {
    if (this.searchTerm.trim() && this.modeRows.length > 0) {
      return 'No encontramos jugadores con esa búsqueda.';
    }
    if (this.selectedScope === 'TEAM') {
      return this.selectedTeamId
        ? 'Todavía no hay jugadores clasificados en este equipo.'
        : 'Todavía no perteneces a un equipo. Puedes consultar el ranking global.';
    }
    if (this.selectedMode === 'ROLE') {
      const label = this.roleOptions.find(option => option.role === this.selectedRole)?.label;
      return `Todavía no hay jugadores clasificados en ${label}. Prueba otra posición o consulta el ranking global.`;
    }
    return 'Todavía no hay jugadores clasificados en el ranking global. Puedes consultar otra posición o volver más adelante.';
  }

  get modePosition(): LeaderboardPosition | null {
    if (this.selectedScope === 'TEAM') return this.teamPosition;
    return this.selectedMode === 'ROLE' ? this.rolePosition : this.overallPosition;
  }

  get currentUserPositionText(): string {
    const unavailable = this.positionUnavailableText();
    if (unavailable !== null) return unavailable;
    const position = this.modePosition;
    if (!position || !this.currentUserId) return 'Posición no disponible';
    if (position.rank !== null) return `#${position.rank} de ${position.totalEligible}`;
    return 'Sin clasificar';
  }

  private positionUnavailableText(): string | null {
    if (this.usesDevelopmentDemo) return 'Vista previa · Sin posición real';
    if (this.modeError && !this.hasModeSnapshot) return 'Posición no disponible';
    if (this.modeLoading && (!this.modePosition || !this.currentUserId)) return 'Consultando tu posición…';
    if (this.selectedScope === 'TEAM' && !this.selectedTeamId) return 'Sin equipo';
    return null;
  }

  get currentUserPositionDetail(): string {
    const status = this.positionDetailWhileLoadingOrError();
    if (status !== null) return status;
    if (this.selectedScope === 'TEAM' && !this.selectedTeamId) return 'Únete a un equipo para compararte.';
    const position = this.modePosition;
    if (!position || !this.currentUserId) return 'No se pudo verificar tu puesto.';
    return this.describeVerifiedPosition(position);
  }

  private positionDetailWhileLoadingOrError(): string | null {
    if (this.usesDevelopmentDemo || (this.modeError && !this.hasModeSnapshot)) return this.modeTitle;
    if (this.modeError && this.hasModeSnapshot) return `${this.modeTitle} · Último puesto comprobado; sin actualizar.`;
    if (this.modeLoading) return this.modePosition && this.currentUserId
      ? `${this.modeTitle} · Actualizando último puesto comprobado…` : this.modeTitle;
    return null;
  }

  private describeVerifiedPosition(position: LeaderboardPosition): string {
    if (position.rank !== null) {
      const scoreLabel = this.selectedScope === 'PLATFORM' && this.selectedMode === 'ROLE' ? 'valoración' : 'OVR';
      const score = position.score === null ? '' : ` · ${position.score.toFixed(1)} ${scoreLabel}`;
      return `${this.modeTitle}${score}`;
    }
    const reason = this.selectedScope === 'TEAM' ? 'Necesitas un OVR elegible en el equipo.'
      : this.selectedMode === 'ROLE' ? 'Necesitas participación registrada en esta posición.'
      : 'Completa partidos para entrar al ranking global.';
    return `${reason} ${position.totalEligible} clasificados.`;
  }

  ionViewWillEnter(): void {
    void this.notificationBadgeService.refresh();
    this.syncDisplayContext();
    this.profileSession = null;
    // Team membership itself is not taken from a display snapshot.
    if (this.selectedScope === 'TEAM') this.loadTeams(true);
    else this.loadActive();
  }

  private syncDisplayContext(): boolean {
    const scope = this.displayScope;
    this.displayReadCache.peek(scope, 'ranking:overall');
    const generation = this.displayReadCache.generation;
    const changed = this.loadedUserId !== this.currentUserId || this.loadedRevision !== this.authSessionService.sessionRevision || this.loadedGeneration !== generation;
    if (changed) {
      this.overallChange$.next(); this.roleChange$.next(); this.teamChange$.next(); this.leave$.next();
      this.overallRows = []; this.byRoleRows = []; this.teamRows = [];
      this.overallPosition = null; this.rolePosition = null; this.teamPosition = null;
      this.teams = []; this.selectedTeamId = null; this.teamRecord = null;
      this.roleSnapshots.clear();
      this.overallLoadedAt = this.teamsLoadedAt = this.teamLoadedAt = 0;
      this.visibleTeamId = null;
      this.overallError = this.roleError = this.teamsError = this.teamRowsError = this.teamRecordError = null;
      this.loadedUserId = this.currentUserId;
      this.loadedRevision = this.authSessionService.sessionRevision;
      this.loadedGeneration = generation;
    }
    return changed;
  }

  ionViewWillLeave(): void {
    if (!this.profileSession) this.leave$.next();
  }

  ngOnDestroy(): void {
    this.leave$.next();
    this.leave$.complete();
    this.overallChange$.complete();
    this.roleChange$.complete();
    this.teamChange$.complete();
  }

  onSelectRole(role: RoleType): void {
    if (this.loadedGeneration >= 0) this.syncDisplayContext();
    if (this.selectedRole === role) {
      return;
    }
    this.selectedRole = role;
    this.loadByRole();
  }

  onScopeChange(scope: RankingScope): void {
    if (this.loadedGeneration >= 0) this.syncDisplayContext();
    if (this.selectedScope === scope) {
      return;
    }
    this.selectedScope = scope;
    this.loadActive();
  }

  onModeChange(mode: RankingMode): void {
    if (this.loadedGeneration >= 0) this.syncDisplayContext();
    if (this.selectedMode === mode) {
      return;
    }
    this.selectedMode = mode;
    this.loadActive();
  }

  onTeamChange(value: number | string): void {
    if (this.loadedGeneration >= 0 && this.syncDisplayContext()) { this.loadTeams(true); return; }
    const next = Number(value);
    if (this.selectedTeamId === next) return;
    this.selectedTeamId = this.teams.find((team) => team.id === next)?.id ?? null;
    if (this.selectedTeamId) {
      this.loadTeam(this.selectedTeamId);
      return;
    }
    this.teamChange$.next();
    this.teamRows = [];
    this.teamPosition = null;
    this.teamRecord = null;
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  async openProfile(playerId: string): Promise<void> {
    this.profileSession = this.currentUserId;
    if (!await this.navigationService.safeNavigate(['/players', playerId])) {
      this.profileSession = null;
    }
  }

  openTeamCreation(): void {
    void this.navigationService.safeNavigate(['/sessions/create/team']);
  }

  onRetryActive(): void {
    if (this.loadedGeneration >= 0) this.syncDisplayContext();
    this.loadActive(true);
  }

  private loadActive(force = false): void {
    if (this.selectedScope === 'TEAM') {
      if (this.selectedTeamId) {
        if (Date.now() - this.teamsLoadedAt > this.snapshotTtl && !force) this.loadTeams();
        else this.loadTeam(this.selectedTeamId, force);
      } else {
        this.loadTeams(force);
      }
      return;
    }
    if (this.selectedMode === 'ROLE') {
      this.loadByRole(force);
      return;
    }
    this.loadOverall(force);
  }

  private loadOverall(force = false): void {
    const scope = this.displayScope;
    const cached = this.displayReadCache.peek<LeaderboardViewSnapshot>(scope, 'ranking:overall');
    if (cached) this.applyRankingSnapshot('overall', cached.value, cached.at);
    else if (scope) this.clearRankingSnapshot('overall');
    if (!this.shouldRefreshOverall(force, cached, scope)) return;
    this.overallChange$.next();
    this.isLoadingOverall = true;
    this.overallError = null;
    this.displayReadCache.read(scope, 'ranking:overall', () => this.leaderboardService.getPlatformSnapshot(), { force })
      .pipe(takeUntil(this.overallChange$), takeUntil(this.leave$), finalize(() => (this.isLoadingOverall = false)))
      .subscribe({
        next: snapshot => this.applyRankingSnapshot('overall', snapshot, Date.now()),
        error: error => this.handleRankingLoadFailure('overall', error),
      });
  }

  private shouldRefreshOverall(force: boolean, cached: DisplaySnapshot<LeaderboardViewSnapshot> | null,
    scope: string | null): boolean {
    if (force) return true;
    if (this.isLoadingOverall || (cached && !cached.stale)) return false;
    const hasFreshUnscopedSnapshot = !scope && this.overallLoadedAt > 0 &&
      Date.now() - this.overallLoadedAt < this.snapshotTtl;
    return !hasFreshUnscopedSnapshot;
  }

  private applyRankingSnapshot(kind: SnapshotKind, snapshot: LeaderboardViewSnapshot, at: number): void {
    const rows = snapshot.rows.length === 0 && this.canUseDevelopmentDemo() ? [...RANKING_DEMO_ROWS] : snapshot.rows;
    if (kind === 'overall') {
      this.overallLoadedAt = at;
      this.overallPosition = snapshot.position;
      this.overallRows = rows;
    } else {
      this.teamLoadedAt = at;
      this.teamPosition = snapshot.position;
      this.teamRows = rows;
    }
  }

  private clearRankingSnapshot(kind: SnapshotKind): void {
    if (kind === 'overall') {
      this.overallRows = [];
      this.overallPosition = null;
      this.overallLoadedAt = 0;
    } else {
      this.teamRows = [];
      this.teamPosition = null;
      this.teamLoadedAt = 0;
    }
  }

  private handleRankingLoadFailure(kind: SnapshotKind, error: unknown): void {
    if (kind === 'team') this.teamRowsError = 'No se pudo cargar el ranking del equipo.';
    const accessDenied = this.isAccessDenied(error);
    const lacksSnapshot = kind === 'overall' ? this.overallLoadedAt === 0 : !this.teamLoadedAt;
    if (accessDenied || lacksSnapshot || this.usesDevelopmentDemo) {
      this.clearRankingSnapshot(kind);
      if (kind === 'team') this.teamRecord = null;
      if (accessDenied) this.displayReadCache.invalidate();
    }
    if (kind === 'overall') this.overallError = 'No se pudo cargar el ranking general.';
  }

  private cachedRoleSnapshot(role: RoleType, scope: string | null, key: string): RoleSnapshot | undefined {
    const display = this.displayReadCache.peek<LeaderboardViewSnapshot>(scope, key);
    if (display) return { value: display.value, at: display.at };
    // Authenticated views never reuse the legacy unscoped map.
    return scope ? undefined : this.roleSnapshots.get(role);
  }

  private restoreRoleSnapshot(role: RoleType, cached: RoleSnapshot | undefined): void {
    this.byRoleRows = cached?.value.rows ?? [];
    this.rolePosition = cached?.value.position ?? null;
    if (cached) this.roleSnapshots.set(role, cached);
    else this.roleSnapshots.delete(role);
    this.roleError = null;
  }

  private applyRoleSnapshot(role: RoleType, snapshot: LeaderboardViewSnapshot): void {
    const { rows, position } = snapshot;
    this.rolePosition = position;
    this.byRoleRows = rows.length === 0 && this.canUseDevelopmentDemo()
      ? RANKING_DEMO_ROWS.filter(row => this.roleForLabel(row.roleText) === role) : rows;
    this.roleSnapshots.set(role, { value: { rows: this.byRoleRows, position }, at: Date.now() });
  }

  private handleRoleLoadFailure(role: RoleType, cached: RoleSnapshot | undefined, error: unknown): void {
    const accessDenied = this.isAccessDenied(error);
    if (accessDenied || !cached || this.usesDevelopmentDemo) {
      this.byRoleRows = [];
      this.rolePosition = null;
      this.roleSnapshots.delete(role);
      if (accessDenied) this.displayReadCache.invalidate();
    }
    this.roleError = 'No se pudo cargar el ranking por posición.';
  }

  private loadByRole(force = false): void {
    this.roleChange$.next();
    const role = this.selectedRole;
    const scope = this.displayScope;
    const key = `ranking:role:${role}`;
    const cached = this.cachedRoleSnapshot(role, scope, key);
    this.restoreRoleSnapshot(role, cached);
    if (!force && cached && Date.now() - cached.at < this.snapshotTtl) return;
    this.isLoadingByRole = true;
    this.displayReadCache.read(scope, key, () => this.leaderboardService.getPlatformSnapshot(role), { force })
      .pipe(takeUntil(this.roleChange$), takeUntil(this.leave$), finalize(() => (this.isLoadingByRole = false)))
      .subscribe({
        next: snapshot => this.applyRoleSnapshot(role, snapshot),
        error: error => this.handleRoleLoadFailure(role, cached, error),
      });
  }

  private reuseTeamList(force: boolean): boolean {
    if (force) return false;
    if (this.isLoadingTeams) return true;
    if (!(Date.now() - this.teamsLoadedAt < this.snapshotTtl)) return false;
    if (this.selectedTeamId) this.loadTeam(this.selectedTeamId);
    return true;
  }

  private clearTeamRanking(clearRecord: boolean): void {
    this.teamRows = [];
    this.teamPosition = null;
    if (clearRecord) this.teamRecord = null;
  }

  private clearTeamList(clearRecord: boolean): void {
    this.teams = [];
    this.selectedTeamId = null;
    this.clearTeamRanking(clearRecord);
  }

  private applyTeamList(teams: TeamSummary[] | null | undefined, force: boolean): void {
    this.teamsLoadedAt = Date.now();
    const resolvedTeams = teams ?? [];
    this.teams = resolvedTeams.length === 0 && this.canUseDevelopmentDemo() ? [RANKING_DEMO_TEAM] : resolvedTeams;
    if (!this.selectedTeamId || !this.teams.some(item => item.id === this.selectedTeamId)) {
      this.selectedTeamId = this.teams[0]?.id ?? null;
    }
    if (this.selectedTeamId) {
      this.loadTeam(this.selectedTeamId, force);
      return;
    }
    this.clearTeamRanking(true);
  }

  private handleTeamListFailure(): void {
    this.teamsError = 'No se pudieron cargar tus equipos.';
    this.clearTeamList(true);
  }

  private loadTeams(force = false): void {
    if (this.reuseTeamList(force)) return;
    const currentUser = this.currentUserId;
    if (!currentUser) {
      // Session synchronization owns the competitive record reset.
      this.clearTeamList(false);
      return;
    }
    this.isLoadingTeams = true;
    this.teamsError = null;
    this.teamRowsError = null;
    this.teamRecordError = null;
    this.teamApiService.getByPlayer(currentUser)
      .pipe(takeUntil(this.leave$), finalize(() => (this.isLoadingTeams = false)))
      .subscribe({
        next: teams => this.applyTeamList(teams, force),
        error: () => this.handleTeamListFailure(),
      });
  }

  private loadTeam(teamId: number, force = false): void {
    if (!force && this.visibleTeamId === teamId && (this.isLoadingTeamRows || Date.now() - this.teamLoadedAt < this.snapshotTtl)) return;
    this.teamChange$.next();
    if (this.visibleTeamId !== teamId) {
      this.teamRows = [];
      this.teamPosition = null;
      this.teamRecord = null;
      this.teamLoadedAt = 0;
    }
    this.visibleTeamId = teamId;
    this.loadTeamLeaderboard(teamId, force);
    this.loadTeamExternalRecord(teamId, force);
  }

  private loadTeamLeaderboard(teamId: number, force: boolean): void {
    const scope = this.displayScope;
    const key = `ranking:team:${teamId}`;
    const cached = this.displayReadCache.peek<LeaderboardViewSnapshot>(scope, key);
    if (cached) this.applyRankingSnapshot('team', cached.value, cached.at);
    else if (scope) this.clearRankingSnapshot('team');
    if (cached && !cached.stale && !force) return;
    this.isLoadingTeamRows = true;
    this.teamRowsError = null;
    this.displayReadCache.read(scope, key, () => this.leaderboardService.getTeamSnapshot(teamId, this.currentUserId), { force })
      .pipe(takeUntil(this.teamChange$), takeUntil(this.leave$), finalize(() => (this.isLoadingTeamRows = false)))
      .subscribe({
        next: snapshot => this.applyRankingSnapshot('team', snapshot, Date.now()),
        error: error => this.handleRankingLoadFailure('team', error),
      });
  }

  private loadTeamExternalRecord(teamId: number, force: boolean): void {
    const scope = this.displayScope;
    const key = `ranking:team-record:${teamId}`;
    const cached = this.displayReadCache.peek<TeamExternalRecord>(scope, key);
    if (cached) this.teamRecord = cached.value;
    else if (scope) this.teamRecord = null;
    if (cached && !cached.stale && !force) return;
    this.isLoadingTeamRecord = true;
    this.teamRecordError = null;
    this.displayReadCache.read(scope, key, () => this.teamApiService.getExternalRecord(teamId), { force })
      .pipe(takeUntil(this.teamChange$), takeUntil(this.leave$), finalize(() => (this.isLoadingTeamRecord = false)))
      .subscribe({
        next: record => this.teamRecord = record.matchesPlayed === 0 && this.canUseDevelopmentDemo() ? RANKING_DEMO_RECORD : record,
        error: error => {
          this.teamRecordError = 'No se pudo cargar el récord competitivo del equipo.';
          if (this.isAccessDenied(error)) { this.teamRecord = null; this.displayReadCache.invalidate(); }
        },
      });
  }

  private isAccessDenied(error: unknown): boolean {
    const status = (error as { status?: number } | null)?.status;
    return status === 401 || status === 403;
  }

  private ovrValue(row: LeaderboardDisplayRow): number {
    const score = Number.parseFloat(row.scoreText);
    return Number.isFinite(score) ? score : -1;
  }

  private canUseDevelopmentDemo(): boolean {
    return this.appConfig.environmentName === 'development' &&
      this.route?.snapshot.queryParamMap.get('demo') === '1';
  }

  private roleForLabel(label: string | undefined): RoleType | null {
    const roles: Record<string, RoleType> = {
      Ataque: 'ATAQUE',
      Mediocampo: 'MEDIOCAMPO',
      Carrilero: 'CARRILERO',
      Defensa: 'DEFENSA',
      Arquero: 'ARQUERO',
      'Dirección técnica': 'DT',
    };
    return roles[label ?? ''] ?? null;
  }

}
