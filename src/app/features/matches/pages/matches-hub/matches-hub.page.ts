import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { catchError, distinctUntilChanged, firstValueFrom, map, Observable, of, skip, Subject, takeUntil, timer } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import {
  CompetitionHistoryDisplayItem,
  MetallicCompetitionHistoryComponent,
} from 'src/app/shared/ui/metallic-competition-history/metallic-competition-history.component';
import type { Stat } from 'src/app/shared/ui/metallic-stats/metallic-stats.component';
import { MatchHistoryViewItem, MatchHistoryService } from '../../services/match-history.service';
import { MatchResponse, PlayerMatchHistoryItem, verifiedMatchId } from '../../models/match.models';
import { confirmedPlayerUuids } from '../../models/match-roster';
import { lifecycleToUserLabel, MatchLifecycleState } from '../../models/match-state.models';
import { MatchesApiService } from '../../services/matches-api.service';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { InvitationsStore } from '../../stores/invitations.store';
import { Invitation } from '../../models/progressive-match.models';
import { PlayerInvitationStatus } from '../../models/progressive-match.models';
import { RatingHistoryEntry } from '../../../ratings/models/rating.models';
import { SocialRequestItem } from '../../../social/models/social.models';
import { MatchMvpResponse } from '../../models/match-mvp.models';
import {
  buildMatchAgenda, MatchAgendaGroup, MatchAgendaGroups, MatchAgendaInput, MatchAgendaItem, MatchAgendaSourceState,
  MatchAgendaParticipation, MatchAgendaPlayerOvr, MatchAgendaSportStatus, MatchAgendaViewModel, mayHaveActiveMvp,
} from '../../models/match-agenda.models';
import { RatingsApiService } from '../../../ratings/services/ratings-api.service';

type MatchesTab = 'upcoming' | 'history' | 'create';
type AgendaSource = keyof MatchAgendaViewModel['sources'];
type RequestState = 'loading' | 'error' | 'ready';

interface AgendaLoad {
  viewerUuid: string;
  sessionRevision: number;
  sources: Record<AgendaSource, RequestState>;
  matches: PlayerMatchHistoryItem[];
  usedFallback: boolean;
  invites: SocialRequestItem[];
  invitations: Invitation[];
  ratings: RatingHistoryEntry[];
  details: Map<number, PlayerMatchHistoryItem | null>;
  mvp: Map<number, MatchMvpResponse | null>;
  ovr: Map<string, MatchAgendaPlayerOvr>;
  pending: Set<string>;
}

const EMPTY_GROUPS: MatchAgendaGroups = { live: [], attention: [], upcoming: [], history: [] };
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-matches-hub-page',
  standalone: true,
  templateUrl: './matches-hub.page.html',
  styleUrls: ['./matches-hub.page.scss'],
  imports: [
    PageNavComponent,
    CommonModule,
    FormsModule,
    IonicModule,
    MetallicBottomNavComponent,
    MetallicCompetitionHistoryComponent,
  ],
})
export class MatchesHubPage implements OnDestroy {
  @ViewChild('compactCreate') private compactCreate?: ElementRef<HTMLButtonElement>;
  @ViewChild('emptyCreate') private emptyCreate?: ElementRef<HTMLButtonElement>;
  @ViewChild('upcomingTab') private upcomingTab?: ElementRef<HTMLButtonElement>;
  @ViewChild('historyTab') private historyTab?: ElementRef<HTMLButtonElement>;
  private restoreCreateFocus: 'compact' | 'empty' | null = null;
  private readonly authSessionService = inject(AuthSessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly matchHistoryService = inject(MatchHistoryService);
  private readonly ratingsApiService = inject(RatingsApiService);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly invitationsStore = inject(InvitationsStore);
  private readonly leave$ = new Subject<void>();
  private readonly cancelLoad$ = new Subject<void>();
  private active: AgendaLoad | null = null;

  clubChallenges: MatchResponse[] = [];
  clubChallengesError = false;
  clubChallengesLoading = false;
  readonly agendaSections: ReadonlyArray<{ key: Exclude<MatchAgendaGroup, 'history'>; label: string }> = [
    { key: 'live', label: 'En juego' },
    { key: 'attention', label: 'Requieren atención' },
    { key: 'upcoming', label: 'Próximos encuentros' },
  ];

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly titleIconAsset = `${this.iconBase}/ic_nav_matches_96.png`;
  readonly upcomingIconAsset = `${this.iconBase}/ic_status_in_assembly_96.png`;
  readonly historyIconAsset = `${this.iconBase}/ic_match_calendar_96.png`;
  readonly createIconAsset = `${this.iconBase}/ic_match_create_96.png`;
  readonly filterIconAsset = `${this.iconBase}/ic_action_filter_96.png`;
  readonly openIconAsset = `${this.iconBase}/ic_action_open_match_96.png`;

  selectedTab: MatchesTab = 'upcoming';
  private lastRequestedTab: string | undefined;
  sessionError: string | null = null;
  viewModel: MatchAgendaViewModel = {
    groups: EMPTY_GROUPS,
    sources: { agenda: 'loading', invitations: 'loading', history: 'loading' },
  };
  unlinkedHistory: readonly MatchAgendaItem[] = [];

  historyFiltersOpen = false;
  expandedHistoryId: number | null = null;
  private historyViewerUuid: string | undefined;
  private historySessionRevision: number | undefined;
  selectedOutcomeFilter = 'ALL';
  selectedModalityFilter = 'ALL';
  selectedStatusFilter = 'FINALIZADO';
  allMatchHistoryItems: CompetitionHistoryDisplayItem[] = [];
  matchHistoryItems: CompetitionHistoryDisplayItem[] = [];
  outcomeStats: Stat[] = [];

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('matches', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    this.ionViewWillLeave();
    this.applyRequestedTab();
    this.startLoad(this.authSessionService.currentSession?.user.atletaUuid);
    this.authSessionService.session$.pipe(
      map(session => session?.user.atletaUuid),
      distinctUntilChanged(),
      skip(1),
      takeUntil(this.leave$),
    ).subscribe(uuid => this.startLoad(uuid));
    timer(30_000, 30_000).pipe(takeUntil(this.leave$)).subscribe(() => {
      if (this.active) {
        this.updateAgenda(this.active);
      }
    });
  }

  ionViewDidEnter(): void {
    const origin = this.restoreCreateFocus;
    this.restoreCreateFocus = null;
    if (!origin) return;
    // Do not focus a transient CTA while the agenda is reloading. The active
    // tab is a stable fallback; otherwise restore the original visible control.
    const settled = this.viewModel.sources.agenda !== 'loading' && this.viewModel.sources.invitations !== 'loading';
    const original = origin === 'empty' ? this.emptyCreate : this.compactCreate;
    const alternate = origin === 'empty' ? this.compactCreate : this.emptyCreate;
    const activeTab = this.selectedTab === 'history' ? this.historyTab : this.upcomingTab;
    const target = (settled ? [original, alternate, activeTab] : [activeTab])
      .map(ref => ref?.nativeElement).find(el => el?.isConnected && el.getClientRects().length > 0);
    target?.focus({ preventScroll: true });
  }

  ionViewWillLeave(): void {
    this.active = null;
    this.leave$.next();
    this.cancelLoad$.next();
  }

  ngOnDestroy(): void {
    this.ionViewWillLeave();
    this.leave$.complete();
    this.cancelLoad$.complete();
  }

  onTabChange(tab: MatchesTab): void {
    this.selectedTab = tab;
  }

  private applyRequestedTab(): void {
    const requestedTab = this.route.snapshot.queryParamMap.get('tab') ?? this.route.snapshot.data['defaultMatchesTab'];
    if (requestedTab === this.lastRequestedTab) return;
    this.lastRequestedTab = requestedTab;
    if (requestedTab === 'upcoming' || requestedTab === 'history' || requestedTab === 'create') {
      this.selectedTab = requestedTab;
    }
  }

  async onGoToCreate(origin: 'compact' | 'empty' = 'compact'): Promise<void> {
    if (this.restoreCreateFocus) return;
    this.restoreCreateFocus = origin;
    if (!await this.navigationService.safeNavigate(['/matches/create'])) {
      this.restoreCreateFocus = null;
    }
  }

  onAgendaAction(item: MatchAgendaItem): void {
    const run = this.active;
    if (!run || !this.isCurrent(run)) {
      return;
    }
    this.updateAgenda(run);
    const { live, attention, upcoming, history } = this.viewModel.groups;
    const action = [...live, ...attention, ...upcoming, ...history].find(entry => entry.key === item.key)?.action;
    if (!action || action.kind === 'NONE') {
      return;
    }
    if (action.kind === 'OPEN_INVITATIONS') {
      void this.navigationService.safeNavigate(['/social'], { queryParams: { tab: 'matches' } });
      return;
    }
    if ('matchId' in action) {
      const route = ['/matches', String(action.matchId)];
      if (action.kind === 'CLOSE') {
        route.push('close');
      } else if (action.kind === 'OPEN_MVP') {
        route.push('mvp-vote');
      }
      void this.navigationService.safeNavigate(route);
    }
  }

  get hasHistoryFilters(): boolean {
    return this.selectedOutcomeFilter !== 'ALL' || this.selectedModalityFilter !== 'ALL' ||
      this.selectedStatusFilter !== 'ALL';
  }

  get visibleHistoryCount(): number {
    return this.matchHistoryItems.length + (this.hasHistoryFilters ? 0 : this.unlinkedHistory.length);
  }

  onHistoryFilterChange(): void {
    this.applyHistoryFilters();
  }

  resetHistoryFilters(): void {
    this.selectedOutcomeFilter = 'ALL';
    this.selectedModalityFilter = 'ALL';
    this.selectedStatusFilter = 'FINALIZADO';
    this.applyHistoryFilters();
  }

  onRetryLoad(source: AgendaSource): void {
    const run = this.active;
    if (!run || !this.isCurrent(run) || run.sources[source] === 'loading') {
      return;
    }

    if (source === 'agenda' || source === 'invitations') {
      for (const [id, value] of run.details) {
        if (!value) {
          run.details.delete(id);
        }
      }
    }

    if (source === 'agenda') {
      for (const [id, value] of run.mvp) {
        if (!value) {
          run.mvp.delete(id);
        }
      }
      for (const [uuid, value] of run.ovr) {
        if (value === 'ERROR') {
          run.ovr.delete(uuid);
        }
      }
      this.loadMatches(run);
    } else if (source === 'invitations') {
      this.loadInvitations(run);
    } else {
      if (run.sources.agenda === 'error') {
        this.loadMatches(run);
      }
      this.loadHistory(run);
    }
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  trackAgendaItem(_index: number, item: MatchAgendaItem): string {
    return item.key;
  }

  get visibleClubChallenges(): MatchResponse[] {
    const known = new Set(this.agendaSections.reduce<Array<number | null>>((ids, section) => [...ids, ...this.viewModel.groups[section.key].map(item => item.backendId)], []));
    return this.clubChallenges.filter(match => match.estado !== 'FINALIZADO' && match.estado !== 'INVALIDO' &&
      match.clubChallengeStatus !== 'DECLINED' && !known.has(match.id));
  }

  openClubChallenge(match: MatchResponse): void {
    if (verifiedMatchId(match.id)) void this.navigationService.safeNavigate(['/matches', String(match.id)]);
  }

  retryClubChallenges(): void {
    if (this.active) this.loadClubChallenges(this.active);
  }

  challengeTitle(match: MatchResponse): string {
    return (match.matchTeams ?? []).map(team => team.team?.nombre).filter(Boolean).join(' vs ') || 'Desafío de clubes';
  }

  get activeCount(): number {
    return this.visibleClubChallenges.length + this.agendaSections.reduce((total, section) => total + this.viewModel.groups[section.key].length, 0);
  }

  get isAgendaEmpty(): boolean {
    const agendaReady = this.viewModel.sources.agenda === 'empty' || this.viewModel.sources.agenda === 'ready';
    const invitationsReady = this.viewModel.sources.invitations === 'empty' || this.viewModel.sources.invitations === 'ready';
    return this.activeCount === 0 && agendaReady && invitationsReady && !this.clubChallengesLoading && !this.clubChallengesError;
  }

  participationLabel(participation: MatchAgendaParticipation): string {
    switch (participation) {
      case 'CONFIRMED': return 'Confirmada';
      case 'UNCONFIRMED': return 'Sin confirmar';
      case 'PENDING': return 'Respuesta pendiente';
      case 'WAITLIST': return 'Lista de espera';
      case 'DECLINED': return 'Rechazada';
      case 'ACCEPTED': return 'Aceptada';
      case 'UNKNOWN': return 'No disponible';
    }
  }

  participationVisualClass(participation: MatchAgendaParticipation): string {
    if (participation === 'CONFIRMED') {
      return 'matches-participation--confirmed';
    }
    if (participation === 'PENDING' || participation === 'WAITLIST') {
      return 'matches-participation--pending';
    }
    return 'matches-participation--neutral';
  }

  getStatusIconAsset(status: MatchAgendaSportStatus): string {
    if (status === 'CONFIRMED') {
      return `${this.iconBase}/ic_status_confirmed_96.png`;
    }
    if (status === 'LIVE') {
      return `${this.iconBase}/ic_status_in_progress_96.png`;
    }
    if (status === 'FINISHED') {
      return `${this.iconBase}/ic_status_finished_96.png`;
    }
    if (status === 'INVALID') {
      return `${this.iconBase}/ic_status_canceled_96.png`;
    }
    return `${this.iconBase}/ic_status_pending_96.png`;
  }

  getStatusVisualClass(status: MatchAgendaSportStatus): string {
    if (status === 'FINISHED' || status === 'CONFIRMED') {
      return 'matches-status--success';
    }
    if (status === 'INVALID') {
      return 'matches-status--danger';
    }
    if (status === 'LIVE' || status === 'CLOSE_PENDING') {
      return 'matches-status--warning';
    }
    return 'matches-status--neutral';
  }

  statusLabel(status: MatchAgendaSportStatus): string {
    switch (status) {
      case 'CONFIRMED': return 'Confirmado';
      case 'LIVE': return 'En juego';
      case 'CLOSE_PENDING': return lifecycleToUserLabel(MatchLifecycleState.CLOSE_PENDING);
      case 'FINISHED': return 'Finalizado';
      case 'INVALID': return 'Cancelado';
      case 'CREATED': return 'En armado';
      case 'UNKNOWN': return 'Estado no disponible';
    }
  }

  actionLabel(item: MatchAgendaItem): string {
    switch (item.action.kind) {
      case 'CLOSE': return 'Cerrar partido';
      case 'RESPOND': return 'Responder invitación';
      case 'OPEN_MVP': return item.mvp.myVote ? 'Ver votación MVP' : 'Votar MVP';
      case 'OPEN_INVITATIONS': return 'Ver invitaciones';
      default: return 'Ver estado';
    }
  }

  matchTitle(item: MatchAgendaItem): string {
    if (item.teams.length > 1) {
      return item.teams.join(' vs ');
    }
    const modality = item.modality === 'SEIS_VS_SEIS' ? '6 vs 6' : item.modality === 'SIETE_VS_SIETE' ? '7 vs 7' : '5 vs 5';
    if (item.teams.length === 1) {
      return `${item.teams[0]} · ${modality}`;
    }
    if (item.modality) {
      return `Partido ${modality}`;
    }
    return item.backendId === null ? 'Invitación de partido' : `Partido #${item.backendId}`;
  }

  modalityLabel(modality: MatchAgendaItem['modality']): string {
    switch (modality) {
      case 'CINCO_VS_CINCO': return '5 vs 5';
      case 'SEIS_VS_SEIS': return '6 vs 6';
      case 'SIETE_VS_SIETE': return '7 vs 7';
      default: return 'Modalidad no disponible';
    }
  }

  formatDate(epoch: number | null): string {
    return epoch === null ? 'Fecha por confirmar' : new Date(epoch).toLocaleDateString('es-CL', {
      weekday: 'short', day: '2-digit', month: 'short',
    });
  }

  formatTime(epoch: number | null): string {
    return epoch === null ? 'Hora por confirmar' : new Date(epoch).toLocaleTimeString('es-CL', {
      hour: '2-digit', minute: '2-digit',
    });
  }

  convocationProgress(item: MatchAgendaItem): number {
    if (item.confirmedCount === null || item.requiredCount === null || item.requiredCount <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, (item.confirmedCount / item.requiredCount) * 100));
  }

  private startLoad(viewerUuid: string | undefined): void {
    const sameHistory = !!viewerUuid && viewerUuid === this.historyViewerUuid && this.historySessionRevision === this.authSessionService.sessionRevision;
    if (!sameHistory) {
      this.historyViewerUuid = viewerUuid;
      this.historySessionRevision = this.authSessionService.sessionRevision;
      this.historyFiltersOpen = false;
      this.expandedHistoryId = null;
      this.resetHistoryFilters();
    }
    this.active = null;
    this.cancelLoad$.next();
    this.clubChallenges = [];
    this.clubChallengesError = false;
    this.clubChallengesLoading = false;
    this.sessionError = viewerUuid ? null : 'Inicia sesión para ver tus partidos.';
    this.viewModel = {
      groups: EMPTY_GROUPS,
      sources: viewerUuid
        ? { agenda: 'loading', invitations: 'loading', history: 'loading' }
        : { agenda: 'error', invitations: 'error', history: 'error' },
    };
    if (!sameHistory) {
      this.setHistoryItems([]);
      this.unlinkedHistory = [];
      this.outcomeStats = [];
    }
    if (!viewerUuid) {
      return;
    }

    const run: AgendaLoad = {
      viewerUuid, sessionRevision: this.authSessionService.sessionRevision,
      sources: { agenda: 'loading', invitations: 'loading', history: 'loading' },
      matches: [], usedFallback: false, invites: [], invitations: [], ratings: [],
      details: new Map(), mvp: new Map(), ovr: new Map(), pending: new Set(),
    };
    this.active = run;
    this.loadMatches(run);
    this.loadClubChallenges(run);
    this.loadInvitations(run);
    this.loadHistory(run);
  }

  private isCurrent(run: AgendaLoad): boolean {
    return this.active === run && this.authSessionService.sessionRevision === run.sessionRevision;
  }

  private loadClubChallenges(run: AgendaLoad): void {
    this.clubChallengesLoading = true;
    this.clubChallengesError = false;
    void this.request(this.matchesApiService.getClubChallenges()).then(challenges => {
      if (!this.isCurrent(run)) return;
      this.clubChallenges = Array.isArray(challenges) ? challenges.filter(match => verifiedMatchId(match.id)) : [];
      this.clubChallengesLoading = false;
      this.updateAgenda(run);
    }, () => {
      if (!this.isCurrent(run)) return;
      this.clubChallengesError = true;
      this.clubChallengesLoading = false;
    });
  }

  private loadMatches(run: AgendaLoad): void {
    this.loadSource(run, 'agenda', this.request(this.matchHistoryService.getPlayerMatchList(run.viewerUuid)), result => {
      run.matches = result.matches;
      run.usedFallback = result.usedFallback;
    });
  }

  private loadInvitations(run: AgendaLoad): void {
    const result = this.invitationsStore.loadInvitationsForAgenda().then(invites => {
      if (invites === null) {
        throw new Error('No se pudieron cargar las invitaciones.');
      }
      return invites;
    });
    void this.notificationBadgeService.refresh();
    this.loadSource(run, 'invitations', result, invites => {
      run.invites = invites;
      run.invitations = this.invitationsStore.invitations().filter(invite => invite.targetUuid === run.viewerUuid);
    });
  }

  private loadHistory(run: AgendaLoad): void {
    this.loadSource(run, 'history', this.request(this.matchHistoryService.getHistoryRatings(run.viewerUuid)), ratings => {
      run.ratings = ratings;
    });
  }

  private loadSource<T>(run: AgendaLoad, source: AgendaSource, request: Promise<T>, apply: (data: T) => void): void {
    run.sources[source] = 'loading';
    this.updateAgenda(run);
    void request.then(data => {
      if (this.isCurrent(run)) {
        apply(data);
        run.sources[source] = 'ready';
        this.updateAgenda(run);
      }
    }, () => {
      if (this.isCurrent(run)) {
        run.sources[source] = 'error';
        this.updateAgenda(run);
      }
    });
  }

  private request<T>(source: Observable<T>): Promise<T> {
    return firstValueFrom(source.pipe(takeUntil(this.cancelLoad$)));
  }

  private loadValue<K, T>(
    run: AgendaLoad, prefix: string, key: K, cache: Map<K, T | null>, source: () => Observable<T | null>,
  ): void {
    const pendingKey = prefix + String(key);
    if (cache.has(key) || run.pending.has(pendingKey)) {
      return;
    }

    run.pending.add(pendingKey);
    void this.request(source()).catch(() => null).then(value => {
      if (this.isCurrent(run)) {
        run.pending.delete(pendingKey);
        cache.set(key, value);
        this.updateAgenda(run);
      }
    });
  }

  private updateAgenda(run: AgendaLoad): void {
    if (!this.isCurrent(run)) {
      return;
    }

    const now = Date.now();
    const details = [...run.details.values()].filter(item => item !== null);
    const matches = this.matchHistoryService.mergeMatches(run.matches, details).map(match => {
      const challenge = this.clubChallenges.find(item => item.id === match.id);
      return challenge ? {...match, ...challenge} : match;
    });
    const byId = new Map(matches.map(match => [match.id, match]));
    if (run.sources.agenda !== 'loading' && run.sources.invitations !== 'loading') {
      const received = run.invitations.filter(invite => invite.status !== PlayerInvitationStatus.DECLINED)
        .map(invite => invite.backendMatchId).filter(verifiedMatchId);
      const sent = this.matchHistoryService.matchIdsFromSentInvites(run.invites, run.viewerUuid)
        .filter(id => !byId.has(id)).slice(0, 20);
      for (const id of new Set([...received, ...sent])) {
        if (!byId.has(id)) {
          this.loadValue(run, 'match:', id, run.details, () => this.matchesApiService.getById(id).pipe(
            map(item => item.id === id ? item : null),
          ));
        }
      }
    }

    for (const match of matches) {
      if (verifiedMatchId(match.id) && mayHaveActiveMvp(match, run.viewerUuid, now)) {
        this.loadValue(run, 'mvp:', match.id, run.mvp, () => this.matchesApiService.getMatchMvp(match.id).pipe(
          map(response => response.matchId === match.id ? response : null),
        ));
      }
    }

    const history = this.matchHistoryService.buildHistory(matches, run.viewerUuid, run.ratings);
    const input: MatchAgendaInput = {
      matches, invitations: run.invitations, history, mvp: run.mvp, ovr: run.ovr, viewerUuid: run.viewerUuid, now,
    };
    const groups = buildMatchAgenda(input);
    for (const item of [...groups.attention, ...groups.upcoming]) {
      const match = item.backendId === null ? undefined : byId.get(item.backendId);
      if (match && item.ovr.state === 'LOADING') {
        for (const uuid of confirmedPlayerUuids(match)) {
          this.loadValue(run, 'ovr:', uuid, run.ovr, () => this.ratingsApiService.getOverall(uuid).pipe(
            map(overall => overall?.hybridOVR != null && Number.isFinite(overall.hybridOVR) ? overall.hybridOVR : null),
            catchError(error => of(error?.status === 404 ? null : 'ERROR' as const)),
          ));
        }
      }
    }

    const pendingDetails = [...run.pending].some(key => key.startsWith('match:'));
    const unavailableMatch = [...run.details].some(([id, item]) => !item && !byId.has(id));
    const incompleteInvitation = run.invitations.some(invite => invite.status !== PlayerInvitationStatus.DECLINED &&
      verifiedMatchId(invite.backendMatchId) && !byId.has(invite.backendMatchId));
    const unavailableMvp = matches.some(match => mayHaveActiveMvp(match, run.viewerUuid, now) && !run.mvp.get(match.id));
    const agendaIncomplete = run.usedFallback || pendingDetails || unavailableMatch || unavailableMvp ||
      [...run.ovr.values()].includes('ERROR');
    const historyIncomplete = run.sources.agenda !== 'ready' || run.usedFallback || pendingDetails || unavailableMatch;
    const historyItems = history.filter(item =>
      item.displayStatusKey === 'FINISHED' || item.displayStatusKey === 'INVALID'
    );
    const historyCount = groups.history.length;
    this.viewModel = {
      groups,
      sources: {
        agenda: this.sourceState(run.sources.agenda, matches.length, agendaIncomplete),
        invitations: this.sourceState(run.sources.invitations, run.invitations.length, incompleteInvitation),
        history: run.sources.agenda === 'error' && historyCount === 0
          ? 'error'
          : this.sourceState(run.sources.history, historyCount, historyIncomplete),
      },
    };
    if (run.sources.agenda !== 'loading' && run.sources.history !== 'loading') {
      this.outcomeStats = matches.length ? this.buildOutcomeStats(history) : [];
      this.unlinkedHistory = groups.history.filter(item => item.history === null);
      this.setHistoryItems(this.toHistoryDisplay(historyItems));
    }
  }

  private sourceState(state: RequestState, count: number, incomplete: boolean): MatchAgendaSourceState {
    if (state === 'loading') {
      return 'loading';
    }
    if (state === 'error') {
      return count ? 'partial' : 'error';
    }
    return incomplete ? 'partial' : count ? 'ready' : 'empty';
  }

  private buildOutcomeStats(history: MatchHistoryViewItem[]): Stat[] {
    const outcomes = history
      .map((item) => item.outcome)
      .filter((value): value is NonNullable<typeof value> => value !== null);

    return [
      {
        label: 'Victorias',
        value: outcomes.filter((outcome) => outcome === 'GANADO').length,
        icon: 'win',
      },
      {
        label: 'Empates',
        value: outcomes.filter((outcome) => outcome === 'EMPATADO').length,
        icon: 'draw',
      },
      {
        label: 'Derrotas',
        value: outcomes.filter((outcome) => outcome === 'PERDIDO').length,
        icon: 'loss',
      },
    ];
  }

  private toHistoryDisplay(history: MatchHistoryViewItem[]): CompetitionHistoryDisplayItem[] {
    return history.map((item) => ({
      id: item.id,
      dateEpoch: item.scheduledAtEpoch,
      modalityKey: item.modality,
      statusKey: item.displayStatusKey === 'CLOSE_PENDING' ? 'CLOSE_PENDING' : item.status,
      outcomeKey: item.outcome ?? 'NONE',
      modalityLabel: `${item.typeLabel} · ${item.modalityLabel}`,
      dateLabel: item.dateLabel,
      statusLabel: item.statusLabel,
      outcomeLabel: this.outcomeLabel(item.outcome),
      outcomeVariant: this.outcomeVariant(item.outcome),
      teamLabel: item.teamLabel,
      opponentLabel: item.opponentLabel,
      positionLabel: item.positionLabel,
      minutesPlayedLabel: item.minutesPlayedLabel,
      goals: item.goals,
      assists: item.assists,
      matchRatingLabel: item.matchRatingLabel,
      mvpLabel: item.mvpLabel,
      scoreLabel: item.scoreLabel,
      scoreOrderLabel: item.scoreOrderLabel,
    }));
  }

  private setHistoryItems(items: CompetitionHistoryDisplayItem[]): void {
    this.allMatchHistoryItems = [...items].sort((a, b) => (b.dateEpoch ?? -Infinity) - (a.dateEpoch ?? -Infinity) || b.id - a.id);
    this.applyHistoryFilters();
  }

  private applyHistoryFilters(): void {
    this.matchHistoryItems = this.allMatchHistoryItems.filter((item) => {
      const outcomeMatches = this.selectedOutcomeFilter === 'ALL' || item.outcomeKey === this.selectedOutcomeFilter;
      const modalityMatches = this.selectedModalityFilter === 'ALL' || item.modalityKey === this.selectedModalityFilter;
      const statusMatches = this.selectedStatusFilter === 'ALL' || item.statusKey === this.selectedStatusFilter;
      return outcomeMatches && modalityMatches && statusMatches;
    });
  }

  private outcomeLabel(outcome: MatchHistoryViewItem['outcome']): string {
    if (outcome === 'GANADO') {
      return 'Victoria';
    }
    if (outcome === 'EMPATADO') {
      return 'Empate';
    }
    if (outcome === 'PERDIDO') {
      return 'Derrota';
    }
    return 'Sin dato';
  }

  private outcomeVariant(outcome: MatchHistoryViewItem['outcome']): CompetitionHistoryDisplayItem['outcomeVariant'] {
    if (outcome === 'GANADO') {
      return 'win';
    }
    if (outcome === 'EMPATADO') {
      return 'draw';
    }
    if (outcome === 'PERDIDO') {
      return 'loss';
    }
    return 'neutral';
  }
}
