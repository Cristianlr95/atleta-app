import { GameSignalDirective } from 'src/app/shared/ui/game-signal/game-signal.directive';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TeamApiService } from '../../../teams/services/team-api.service';
import { SocialApiService } from '../../../social/services/social-api.service';
import { MatchInviteDeliveryResult } from '../../../social/models/social.models';
import { convocationCandidates } from '../../utils/convocation-candidates.util';
import { IonicModule } from '@ionic/angular';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { PageLoadGuard } from 'src/app/core/utils/page-load-guard';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { ClubMatchManagementComponent } from '../../components/club-match-management/club-match-management.component';
import { MatchConfirmationProgressComponent } from '../../components/match-confirmation-progress/match-confirmation-progress.component';
import { MatchHeaderCardComponent } from '../../components/match-header-card/match-header-card.component';
import { ParticipantListComponent } from '../../components/participant-list/participant-list.component';
import {
  ParticipantSegment,
  ParticipantSegmentComponent,
} from '../../components/participant-segment/participant-segment.component';
import { TeamsBoardChange, TeamsBoardComponent } from '../../components/teams-board/teams-board.component';
import { VenueSelectedCardComponent } from '../../components/venue-selected-card/venue-selected-card.component';
import { DEFAULT_MATCH_THEME_ID, MATCH_THEMES } from '../../models/match-theme.constants';
import { MatchViewState, toMatchViewState } from '../../models/match-view-state.models';
import { MatchLifecycleState, MatchState, lifecycleToUserLabel } from '../../models/match-state.models';
import {
  InvitationDeliveryStatus,
  MatchStatus,
  MatchType,
  Player,
  PlayerInvitationStatus,
} from '../../models/progressive-match.models';
import { MatchLiveService } from '../../services/match-live.service';
import { MatchesApiService } from '../../services/matches-api.service';
import { MatchService } from '../../services/match.service';
import { NotificationService } from '../../services/notification.service';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { MatchStore } from '../../stores/match.store';
import { InvitationsStore } from '../../stores/invitations.store';
import { MvpVoteStore } from '../../stores/mvp-vote.store';
import { buildBalancedTeams } from '../../utils/team-balance.util';
import { hasDistinctExternalTeams } from '../../utils/match-team-side.util';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';
import { resolveFinalizedMvpStatus } from '../../models/finalized-mvp-status';

@Component({
  selector: 'app-match-detail-page',
  standalone: true,
  imports: [GameSignalDirective,
    PageNavComponent,
    CommonModule,
    IonicModule,
    MetallicCardComponent,
    MetallicBottomNavComponent,
    MetallicButtonComponent,
    MatchHeaderCardComponent,
    MatchConfirmationProgressComponent,
    ClubMatchManagementComponent,
    ParticipantSegmentComponent,
    ParticipantListComponent,
    TeamsBoardComponent,
    VenueSelectedCardComponent,
  ],
  templateUrl: './match-detail.page.html',
  styleUrls: ['./match-detail.page.scss'],
})
export class MatchDetailPage implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly navigationService = inject(NavigationService);
  private readonly matchStore = inject(MatchStore);
  private readonly matchService = inject(MatchService);
  private readonly matchLiveService = inject(MatchLiveService);
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly notificationService = inject(NotificationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly invitationsStore = inject(InvitationsStore);
  private readonly mvpVoteStore = inject(MvpVoteStore);
  private readonly appToastService = inject(AppToastService);
  private readonly errorMapper = inject(ErrorMapperService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly teamApiService = inject(TeamApiService);
  private readonly socialApiService = inject(SocialApiService);

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly titleIconAsset = `${this.iconBase}/ic_nav_matches_96.png`;
  readonly progressIconAsset = `${this.iconBase}/ic_status_in_progress_96.png`;
  readonly participantsIconAsset = `${this.iconBase}/ic_match_participants_96.png`;
  readonly rankingIconAsset = `${this.iconBase}/ic_comp_stats_96.png`;
  readonly actionsIconAsset = `${this.iconBase}/ic_action_edit_96.png`;

  readonly themes = MATCH_THEMES;
  readonly selectedParticipantSegment = signal<ParticipantSegment>('CONFIRMED');
  readonly statusFeedback = signal<string | null>(null);
  readonly teamBalanceFeedback = signal<string | null>(null);
  readonly teamAssignmentError = signal<string | null>(null);
  readonly inviteActionLoading = signal(false);
  readonly inviteRetryLoading = signal(false);
  readonly moreInvitesOpen = signal(false);
  readonly additionalInviteLoading = signal(false);
  readonly additionalInviteError = signal<string | null>(null);
  readonly additionalCandidates = signal<Player[]>([]);
  readonly additionalSelected = signal<string[]>([]);
  readonly canInviteMore = computed(() => {
    const match = this.match();
    return !this.isClubChallenge() && !!match?.backendMatchId && !!match.team.id && !this.externalWithoutRival() && this.isCreator() && !this.hasMatchStarted() &&
      [MatchStatus.CREATED, MatchStatus.PARTIAL_CONFIRMATIONS, MatchStatus.CONFIRMED].includes(match.status);
  });
  readonly startMatchLoading = signal(false);
  readonly flowSteps = ['Convocar', 'Listo', 'En juego', 'Cerrar', 'Resultados'];

  private readonly routeMatchId = signal('');
  private readonly localMatchId = signal('');
  private readonly now = signal(Date.now());
  private feedbackTimer?: number;
  private teamBalanceFeedbackTimer?: number;
  private teamAssignmentErrorTimer?: number;
  private nowTimer?: number;
  private lastTeamDistributionSnapshot: { confirmed: number; home: number; away: number } | null = null;
  private autoPersistedTeamsSignature: string | null = null;
  private autoPersistTeamsInFlight = false;
  private lastLoadedMvpRouteMatchId: string | null = null;
  private readonly enterLoadGuard = new PageLoadGuard();

  readonly resource = computed(() => this.matchStore.getStateSnapshot(this.routeMatchId()));
  readonly loadingMatch = computed(() => this.resource().loading && !this.resource().data);
  readonly loadError = computed(() => this.resource().error);
  readonly state = computed<MatchState | null>(() => this.resource().data);
  readonly viewState = computed<MatchViewState | null>(() => {
    const state = this.state();
    return state ? toMatchViewState(state) : null;
  });
  readonly match = computed(() => this.state()?.match ?? null);
  readonly clubManagement = computed(() => this.state()?.clubManagement ?? null);
  readonly isClubChallenge = computed(() => !!this.match()?.clubChallengeStatus);
  readonly clubReady = computed(() => this.match()?.clubChallengeStatus === 'ACCEPTED' && !!this.clubManagement()?.homeLineupReady && !!this.clubManagement()?.awayLineupReady);
  readonly participationReady = computed(() => !this.isClubChallenge() || !!this.clubManagement()?.homeParticipationConfirmed && !!this.clubManagement()?.awayParticipationConfirmed);
  readonly progress = computed(() => this.state()?.progress ?? null);
  readonly selectedVenue = computed(() => this.state()?.venue ?? null);
  readonly mvpVoteResource = computed(() => this.mvpVoteStore.getStateSnapshot(this.routeMatchId()));
  readonly mvpVoteState = computed(() => this.mvpVoteResource().data ?? null);

  readonly confirmedParticipants = computed(() => this.state()?.confirmedParticipants ?? []);
  readonly pendingParticipants = computed(() => this.state()?.pendingParticipants ?? []);
  readonly waitlistedParticipants = computed(() => this.state()?.waitlistedParticipants ?? []);
  readonly declinedParticipants = computed(() => this.state()?.declinedParticipants ?? []);
  readonly participants = computed(() => this.state()?.participants ?? []);
  readonly confirmedPlayers = computed(() => this.state()?.confirmedPlayers ?? []);

  readonly visibleParticipants = computed(() => {
    if (this.selectedParticipantSegment() === 'PENDING') {
      return this.pendingParticipants();
    }
    if (this.selectedParticipantSegment() === 'DECLINED') {
      return this.declinedParticipants();
    }
    if (this.selectedParticipantSegment() === 'WAITLIST') {
      return this.waitlistedParticipants();
    }
    return this.confirmedParticipants();
  });

  readonly isCreator = computed(() => {
    const currentUser = this.authSessionService.currentSession?.user?.atletaUuid?.trim().toLowerCase();
    const creatorUuid = this.match()?.creatorUuid?.trim().toLowerCase();
    return !!currentUser && !!creatorUuid && creatorUuid === currentUser;
  });

  readonly deliveryInvitations = computed(() => {
    const match = this.match();
    if (!match) {
      return [];
    }
    return this.invitationsStore
      .getMatchInvitations(match.id)
      .filter((invitation) => invitation.targetUuid !== match.creatorUuid);
  });
  readonly failedDeliveryInvitations = computed(() =>
    this.deliveryInvitations().filter(
      (invitation) => invitation.deliveryStatus === InvitationDeliveryStatus.FAILED,
    ),
  );
  readonly deliverySummary = computed(() => {
    const invitations = this.deliveryInvitations();
    const sent = invitations.filter(
      (invitation) => invitation.deliveryStatus === InvitationDeliveryStatus.SENT,
    ).length;
    const failed = this.failedDeliveryInvitations().length;
    const pending = invitations.length - sent - failed;
    return `${sent} enviadas · ${pending} pendientes · ${failed} fallidas`;
  });

  readonly canShowTeams = computed(() => {
    const status = this.match()?.status;
    return !this.isClubChallenge() && (
      status === MatchStatus.CONFIRMED ||
      status === MatchStatus.LIVE ||
      status === MatchStatus.FINISHED ||
      this.confirmedParticipants().length >= 2
    );
  });

  readonly hasMatchStarted = computed(() => {
    const match = this.match();
    if (!match) {
      return false;
    }

    if (match.startedAt || match.status === MatchStatus.LIVE || match.status === MatchStatus.FINISHED) {
      return true;
    }

    return false;
  });

  readonly externalWithoutRival = computed(() => {
    const match = this.match();
    return !!match && match.type !== MatchType.INTERNAL && !hasDistinctExternalTeams(match.type, match.team.id, match.awayTeamId);
  });

  readonly externalSidesReady = computed(() => {
    const match = this.match();
    if (!match || match.type === MatchType.INTERNAL) return true;
    if (this.isClubChallenge()) return this.clubReady();
    return !this.externalWithoutRival() && this.assignedHomePlayers().length === match.minRequired / 2 && this.assignedAwayPlayers().length === match.minRequired / 2;
  });

  readonly canStartMatch = computed(
    () => (this.isClubChallenge() ? !!this.clubManagement()?.canManageClub : this.isCreator())
      && (this.isClubChallenge() ? this.clubReady() : this.match()?.status === MatchStatus.CONFIRMED)
      && !this.hasMatchStarted()
      && this.confirmedParticipants().length >= (this.match()?.minRequired ?? Infinity)
      && this.externalSidesReady()
      && (this.isClubChallenge() || this.hasFullAssignment()),
  );

  readonly canEditTeams = computed(
    () => {
      const match = this.match();
      return this.isCreator() && this.confirmedParticipants().length >= 2 && !this.hasMatchStarted() &&
        (!match || !hasDistinctExternalTeams(match.type, match.team.id, match.awayTeamId));
    },
  );

  readonly assignedHomePlayers = computed(() => {
    const confirmed = new Set(this.confirmedPlayers().map((player) => player.uuid));
    return (this.match()?.homePlayers ?? []).filter((player) => confirmed.has(player.uuid));
  });

  readonly assignedAwayPlayers = computed(() => {
    const confirmed = new Set(this.confirmedPlayers().map((player) => player.uuid));
    return (this.match()?.awayPlayers ?? []).filter((player) => confirmed.has(player.uuid));
  });

  readonly hasFullAssignment = computed(() => {
    const home = this.assignedHomePlayers();
    const away = this.assignedAwayPlayers();
    const confirmed = this.confirmedPlayers();
    const assigned = new Set([...home, ...away].map(player => player.uuid));
    return home.length > 0 && away.length > 0 && home.length + away.length === confirmed.length
      && assigned.size === confirmed.length && confirmed.every(player => assigned.has(player.uuid));
  });

  readonly teamsReadOnlyMessage = computed(() => {
    if (this.canEditTeams()) {
      return '';
    }
    if (this.isFinalized()) {
      return this.match()?.homeFormationId && this.match()?.awayFormationId
        ? 'Partido finalizado. La formación guardada se muestra en modo consulta.'
        : 'Vista ilustrativa: no hay una formación histórica guardada. Consulta las posiciones registradas en la lista.';
    }
    if (this.hasMatchStarted()) {
      return 'Los equipos se bloquean al comenzar el partido.';
    }
    const match = this.match();
    if (match && hasDistinctExternalTeams(match.type, match.team.id, match.awayTeamId)) {
      return 'Los planteles de cada club definen los equipos local y visitante.';
    }
    return 'Solo el creador puede reorganizar los equipos.';
  });
  readonly isFinalized = computed(() => this.match()?.status === MatchStatus.FINISHED);
  readonly closeAvailableAt = computed(() => {
    const match = this.match();
    if (!match) {
      return null;
    }

    const kickoffRaw = match.startedAt;
    if (!kickoffRaw) {
      return null;
    }
    const kickoffAt = new Date(kickoffRaw).getTime();
    if (!Number.isFinite(kickoffAt)) {
      return null;
    }

    return kickoffAt + 60 * 60 * 1000;
  });
  readonly clubClosingWindow = computed(() => {
    const at = this.closeAvailableAt();
    return at !== null && this.now() >= at && this.now() <= at + 2 * 60 * 60 * 1000;
  });
  readonly canManageResult = computed(() => this.isClubChallenge() ? !!this.clubManagement()?.canManageClub : this.isCreator());
  readonly canCloseMatch = computed(() => {
    if (!this.canManageResult() || this.isFinalized() || !this.hasMatchStarted()) {
      return false;
    }

    const closeAvailableAt = this.closeAvailableAt();
    return this.participationReady() && closeAvailableAt !== null && this.now() >= closeAvailableAt && this.now() <= closeAvailableAt + 2 * 60 * 60 * 1000;
  });
  readonly closeMatchMessage = computed(() => {
    if (!this.canManageResult() || this.isFinalized()) {
      return '';
    }

    if (!this.hasMatchStarted()) {
      return 'El cierre se habilita 1 hora después del inicio del partido.';
    }

    if (this.isClubChallenge() && this.clubClosingWindow() && !this.participationReady()) {
      return 'Antes de ingresar el resultado, ambos capitanes deben confirmar quienes jugaron.';
    }
    if (this.canCloseMatch()) {
      return this.isClubChallenge() ? 'Registra el resultado y coordina la validación de ambos clubes para finalizar.' : 'Ya puedes cerrar el partido y cargar el resultado final.';
    }

    const closeAvailableAt = this.closeAvailableAt();
    if (closeAvailableAt === null) {
      return 'El cierre se habilita 1 hora después del inicio del partido.';
    }

    if (this.now() > closeAvailableAt + 2 * 60 * 60 * 1000) {
      return 'La ventana de cierre de 3 horas ha vencido.';
    }
    return `Podrás cerrar el partido desde ${this.formatCloseTime(closeAvailableAt)}.`;
  });
  readonly finalizedMvpStatus = computed(() => resolveFinalizedMvpStatus(
    this.match(), this.mvpVoteResource().error ? null : this.mvpVoteState(), this.now(),
  ));
  readonly canOpenMvpVote = computed(() => this.finalizedMvpStatus() === 'OPEN');
  readonly mvpTotalEligibleVotes = computed(() => this.mvpVoteState()?.candidates.length ?? 0);
  readonly mvpTotalRecordedVotes = computed(() =>
    this.mvpVoteState()?.totalRecordedVotes ??
      (this.mvpVoteState()?.tally ?? []).reduce((acc, item) => acc + (Number(item.votes) || 0), 0),
  );
  readonly mvpVotesProgressLabel = computed(() => {
    const eligible = this.mvpTotalEligibleVotes();
    if (eligible <= 0) {
      return '';
    }
    return `${this.mvpTotalRecordedVotes()}/${eligible} votos MVP`;
  });
  readonly mvpProgressHint = computed(() => {
    const eligible = this.mvpTotalEligibleVotes();
    const recorded = this.mvpTotalRecordedVotes();
    if (eligible <= 0 || this.finalizedMvpStatus() === 'UNKNOWN') {
      return '';
    }
    if (this.finalizedMvpStatus() === 'OPEN') {
      return `Votos registrados: ${recorded}/${eligible}. Cuando se complete el ${eligible}/${eligible}, la votación se cerrará automáticamente.`;
    }
    return `Votos registrados al cierre: ${recorded}/${eligible}.`;
  });
  readonly finalizedScoreLabel = computed(() => {
    const match = this.match();
    const local = match?.finalScoreLocal;
    const away = match?.finalScoreAway;
    return typeof local === 'number' && Number.isInteger(local) && local >= 0 &&
      typeof away === 'number' && Number.isInteger(away) && away >= 0
      ? `${local} - ${away}` : 'N/D';
  });
  readonly finalizedResolutionLabel = computed(() => {
    const match = this.match();
    if (!match || !this.isFinalized()) {
      return '';
    }

    const vote = this.mvpVoteState();
    const winnerAlias = match.mvpUserAlias ||
      (vote && vote.backendMatchId === match.backendMatchId ? vote.winnerAlias : null);
    return winnerAlias ? `MVP confirmado: ${winnerAlias}.` : '';
  });
  readonly currentUserUuid = computed(() => this.authSessionService.currentSession?.user?.atletaUuid ?? '');
  readonly currentUserParticipantStatus = computed(() => {
    const me = this.currentUserUuid();
    if (!me) {
      return null;
    }
    return this.participants().find((item) => item.userId === me)?.status ?? null;
  });
  readonly currentUserInvitation = computed(() => {
    const me = this.currentUserUuid();
    const backendMatchId = this.match()?.backendMatchId;
    if (!me || !backendMatchId) {
      return null;
    }

    return (
      this.invitationsStore
        .invitations()
        .find((item) => item.backendMatchId === backendMatchId && item.targetUuid === me) ?? null
    );
  });
  readonly canRespondInvitationInMatch = computed(() => {
    if (this.isCreator() || this.isFinalized()) {
      return false;
    }
    const participantStatus = this.currentUserParticipantStatus();
    if (participantStatus === PlayerInvitationStatus.PENDING || participantStatus === PlayerInvitationStatus.INVITED) {
      return true;
    }

    const inviteStatus = this.currentUserInvitation()?.status;
    return inviteStatus === PlayerInvitationStatus.PENDING || inviteStatus === PlayerInvitationStatus.INVITED;
  });
  readonly canWithdrawFromMatch = computed(() => {
    if (this.isCreator() || this.isFinalized() || this.hasMatchStarted()) {
      return false;
    }
    const status = this.currentUserInvitation()?.status;
    return status === PlayerInvitationStatus.ACCEPTED || status === PlayerInvitationStatus.WAITLIST;
  });
  readonly flowStepIndex = computed(() => {
    if (this.isClubChallenge() && !this.hasMatchStarted() && !this.isFinalized()) return this.clubReady() ? 1 : 0;
    switch (this.state()?.lifecycleState) {
      case MatchLifecycleState.CREATED_CONFIRMED:
        return this.isClubChallenge() && !this.clubReady() ? 0 : 1;
      case MatchLifecycleState.LIVE:
        return 2;
      case MatchLifecycleState.CLOSE_PENDING:
        return 3;
      case MatchLifecycleState.FINISHED:
        return 4;
      default:
        return 0;
    }
  });

  readonly selectedTheme = computed(() => {
    const themeId = this.match()?.themeId || DEFAULT_MATCH_THEME_ID;
    return this.themes.find((theme) => theme.id === themeId) ?? this.themes[0];
  });

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('matches', this.notificationBadgeService.totalPending());
  }

  constructor() {
    this.nowTimer = window.setInterval(() => this.now.set(Date.now()), 60000);

    effect(() => {
      const lifecycle = this.state()?.lifecycleState;
      if (!lifecycle) {
        return;
      }

      const message = lifecycleToUserLabel(lifecycle);
      this.statusFeedback.set(message);
      if (this.feedbackTimer) {
        window.clearTimeout(this.feedbackTimer);
      }
      this.feedbackTimer = window.setTimeout(() => this.statusFeedback.set(null), 2500);
    });

    effect(() => {
      if (this.isClubChallenge()) return;
      const canShowTeams = this.canShowTeams();
      const confirmed = this.confirmedParticipants().length;
      const home = this.assignedHomePlayers().length;
      const away = this.assignedAwayPlayers().length;

      const previous = this.lastTeamDistributionSnapshot;
      this.lastTeamDistributionSnapshot = { confirmed, home, away };

      if (!canShowTeams || !previous) {
        return;
      }

      const confirmedIncreased = confirmed > previous.confirmed;
      const distributionChanged = home !== previous.home || away !== previous.away;
      const hasBothSides = home > 0 && away > 0;

      if (!confirmedIncreased || !distributionChanged || !hasBothSides) {
        return;
      }

      this.teamBalanceFeedback.set('Equipos balanceados automaticamente tras la nueva confirmacion.');
      if (this.teamBalanceFeedbackTimer) {
        window.clearTimeout(this.teamBalanceFeedbackTimer);
      }
      this.teamBalanceFeedbackTimer = window.setTimeout(() => this.teamBalanceFeedback.set(null), 3000);
    });

    effect(() => {
      const match = this.match();
      const confirmedPlayers = this.confirmedPlayers();
      const hasStarted = this.hasMatchStarted();
      const isCreator = this.isCreator();

      if (!match || !isCreator || confirmedPlayers.length < 2 || hasStarted ||
          hasDistinctExternalTeams(match.type, match.team.id, match.awayTeamId)) {
        this.autoPersistedTeamsSignature = null;
        return;
      }

      const signature = this.buildAutoPersistTeamsSignature(match.id, confirmedPlayers);
      if (this.hasFullAssignment()) {
        this.autoPersistedTeamsSignature = signature;
        return;
      }

      if (this.autoPersistTeamsInFlight || this.autoPersistedTeamsSignature === signature) {
        return;
      }

      this.autoPersistedTeamsSignature = signature;
      void this.autoPersistBalancedTeams(match.id, confirmedPlayers);
    });

    effect(() => {
      const routeMatchId = this.routeMatchId();
      const match = this.match();

      if (!routeMatchId || match?.status !== MatchStatus.FINISHED || !match.backendMatchId) {
        this.lastLoadedMvpRouteMatchId = null;
        return;
      }

      if (this.lastLoadedMvpRouteMatchId === routeMatchId) {
        return;
      }

      this.lastLoadedMvpRouteMatchId = routeMatchId;
      void this.mvpVoteStore.refresh(routeMatchId, true);
    });
  }

  ionViewWillEnter(): void {
    void this.loadOnEnter();
  }

  private async loadOnEnter(): Promise<void> {
    await this.enterLoadGuard.runSingle(async () => {
      await Promise.all([
        this.notificationBadgeService.refresh(),
        this.invitationsStore.loadPendingInvitations(),
        this.loadRouteMatch(true),
      ]);
    });
  }

  ionViewWillLeave(): void {
    this.moreInvitesOpen.set(false);
    const localId = this.localMatchId();
    if (localId) {
      this.matchLiveService.stopWatching(localId);
    }
  }

  ngOnDestroy(): void {
    if (this.nowTimer) {
      window.clearInterval(this.nowTimer);
    }
    if (this.feedbackTimer) {
      window.clearTimeout(this.feedbackTimer);
    }
    if (this.teamBalanceFeedbackTimer) {
      window.clearTimeout(this.teamBalanceFeedbackTimer);
    }
    if (this.teamAssignmentErrorTimer) {
      window.clearTimeout(this.teamAssignmentErrorTimer);
    }

    const localId = this.localMatchId();
    if (localId) {
      this.matchLiveService.stopWatching(localId);
    }
  }

  onSegmentChange(segment: ParticipantSegment): void {
    this.selectedParticipantSegment.set(segment);
  }

  async onTeamsChange(payload: TeamsBoardChange): Promise<void> {
    if (!this.canEditTeams()) {
      return;
    }

    const match = this.match();
    if (!match) {
      return;
    }

    try {
      await this.matchService.setTeams(match.id, payload.home, payload.away, {
        homeFormationId: payload.homeFormationId,
        awayFormationId: payload.awayFormationId,
      });
      this.teamAssignmentError.set(null);
      await this.matchStore.refresh(this.routeMatchId(), true);
    } catch (error) {
      const message = this.errorMapper.toUserMessage(error, 'matches');
      this.teamAssignmentError.set(message);
      if (this.teamAssignmentErrorTimer) {
        window.clearTimeout(this.teamAssignmentErrorTimer);
      }
      this.teamAssignmentErrorTimer = window.setTimeout(() => this.teamAssignmentError.set(null), 5000);
      await this.appToastService.error(message);
    }
  }

  async onRemindPending(): Promise<void> {
    const missing = this.progress()?.missing ?? 0;
    try {
      await this.notificationService.notifyAlmostReady(missing);
      await this.appToastService.success('Recordatorio enviado a pendientes.');
    } catch (error) {
      await this.appToastService.error(this.errorMapper.toUserMessage(error, 'matches'));
    }
  }

  async onRetryFailedInvitations(): Promise<void> {
    const match = this.match();
    if (!match || this.inviteRetryLoading() || this.failedDeliveryInvitations().length === 0) {
      return;
    }

    this.inviteRetryLoading.set(true);
    try {
      const result = await this.matchService.retryFailedInvitations(match.id);
      if (result.failed > 0) {
        await this.appToastService.error(
          `Se reenviaron ${result.sent}; ${result.failed} invitaciones siguen fallando.`,
        );
      } else {
        await this.appToastService.success(`Reintento completado: ${result.sent} invitaciones enviadas.`);
      }
    } catch (error) {
      await this.appToastService.error(this.errorMapper.toUserMessage(error, 'invitations'));
    } finally {
      this.inviteRetryLoading.set(false);
    }
  }

  async onInviteMore(): Promise<void> {
    const match = this.match();
    const actor = this.authSessionService.currentSession?.user.atletaUuid;
    if (!match || !actor || !this.canInviteMore() || this.additionalInviteLoading()) return;
    const revision = this.authSessionService.sessionRevision;
    const routeId = this.routeMatchId();
    const isCurrent = () => this.authSessionService.sessionRevision === revision && this.routeMatchId() === routeId && this.canInviteMore();
    this.moreInvitesOpen.set(true);
    this.additionalInviteError.set(null);
    this.additionalInviteLoading.set(true);
    this.additionalCandidates.set([]);
    this.additionalSelected.set([]);
    try {
      const [members, friendships, existing, rivalMembers] = await Promise.all([
        firstValueFrom(this.teamApiService.getActiveMembers(match.team.id)),
        match.type === MatchType.FRIENDLY ? firstValueFrom(this.socialApiService.getFriendships(actor)) : Promise.resolve([]),
        firstValueFrom(this.socialApiService.getMatchInvitesByMatch(match.backendMatchId!)),
        match.type !== MatchType.INTERNAL && match.awayTeamId ? firstValueFrom(this.teamApiService.getActiveMembers(match.awayTeamId)) : Promise.resolve([]),
      ]);
      if (!isCurrent()) return;
      const excluded = new Set([actor, ...this.participants().map(player => player.userId), ...existing.map(item => item.targetUuid)]);
      const away = convocationCandidates(rivalMembers, [], actor).filter(player => !excluded.has(player.uuid)).map(player => ({ ...player, teamId: match.awayTeamId }));
      const awayIds = new Set(away.map(player => player.uuid));
      const home = convocationCandidates(members, friendships, actor).filter(player => !excluded.has(player.uuid) && !awayIds.has(player.uuid)).map(player => ({ ...player, teamId: match.team.id }));
      this.additionalCandidates.set([...home, ...away]);
    } catch {
      if (isCurrent()) this.additionalInviteError.set('No se pudieron cargar los jugadores disponibles. Reintenta.');
    } finally {
      this.additionalInviteLoading.set(false);
    }
  }

  toggleAdditionalInvite(uuid: string): void {
    if (this.additionalInviteLoading() || !this.additionalCandidates().some(player => player.uuid === uuid)) return;
    this.additionalSelected.update(ids => ids.includes(uuid) ? ids.filter(id => id !== uuid) : [...ids, uuid]);
  }

  async sendAdditionalInvites(): Promise<void> {
    const match = this.match();
    const actor = this.authSessionService.currentSession?.user.atletaUuid;
    if (!match?.backendMatchId || !actor || !this.canInviteMore() || this.additionalInviteLoading()) return;
    const ids = [...new Set(this.additionalSelected())].filter(id => id !== actor && this.additionalCandidates().some(player => player.uuid === id));
    if (!ids.length) return;
    const revision = this.authSessionService.sessionRevision;
    const routeId = this.routeMatchId();
    const isCurrent = () => this.authSessionService.sessionRevision === revision && this.routeMatchId() === routeId;
    this.additionalInviteLoading.set(true);
    this.additionalInviteError.set(null);
    try {
      const groups = new Map<number, string[]>();
      for (const id of ids) {
        const candidate = this.additionalCandidates().find(player => player.uuid === id);
        const teamId = candidate?.teamId ?? match.team.id;
        groups.set(teamId, [...(groups.get(teamId) ?? []), id]);
      }
      const deliveries = await Promise.all([...groups].map(([teamId, targetUuids]) =>
        firstValueFrom(this.socialApiService.createMatchInvitesBatchDetailed({
          matchId: match.backendMatchId!, teamId, requesterUuid: actor, targetUuids,
        })).catch(() => [])));
      if (!isCurrent()) return;
      const results = deliveries.reduce<MatchInviteDeliveryResult[]>((all, part) => all.concat(part), []);
      const sent = new Set(results.filter(result => result.status !== 'FAILED').map(result => result.targetUuid));
      this.additionalCandidates.update(players => players.filter(player => !sent.has(player.uuid)));
      this.additionalSelected.update(selected => selected.filter(id => !sent.has(id)));
      await this.matchStore.refresh(routeId, true);
      if (!isCurrent()) return;
      if (sent.size !== ids.length) {
        this.additionalInviteError.set('Algunas invitaciones no se confirmaron. Puedes reintentar las pendientes.');
      } else {
        this.moreInvitesOpen.set(false);
        await this.appToastService.success('Convocatoria actualizada.');
      }
    } catch {
      if (isCurrent()) this.additionalInviteError.set('No pudimos confirmar el envío. Comprueba las invitaciones antes de volver a intentar.');
    } finally {
      this.additionalInviteLoading.set(false);
    }
  }

  async onAcceptFromMatchState(): Promise<void> {
    await this.respondFromMatchState(true);
  }

  async onDeclineFromMatchState(): Promise<void> {
    await this.respondFromMatchState(false);
  }

  async onWithdrawFromMatch(): Promise<void> {
    await this.respondFromMatchState(false);
  }

  async onFinishMatch(): Promise<void> {
    const routeMatchId = this.routeMatchId();
    if (!routeMatchId || !this.canCloseMatch()) {
      return;
    }
    void this.navigationService.safeNavigate(['/matches', routeMatchId, 'close']);
  }

  async onStartMatch(): Promise<void> {
    const backendMatchId = this.match()?.backendMatchId;
    if (!backendMatchId || !this.canStartMatch() || this.startMatchLoading()) {
      return;
    }

    this.startMatchLoading.set(true);
    try {
      await firstValueFrom(this.matchesApiService.updateMatchStatus(backendMatchId, 'INICIADO'));
      await this.matchStore.refresh(this.routeMatchId(), true);
      await this.appToastService.success('Partido iniciado. Los equipos quedaron bloqueados.');
    } catch (error) {
      await this.appToastService.error(this.errorMapper.toUserMessage(error, 'matches'));
    } finally {
      this.startMatchLoading.set(false);
    }
  }

  private async autoPersistBalancedTeams(matchId: string, confirmedPlayers: Player[]): Promise<void> {
    this.autoPersistTeamsInFlight = true;
    try {
      const balanced = buildBalancedTeams(confirmedPlayers);
      await this.matchService.setTeams(matchId, balanced.home, balanced.away);
    } catch {
      // Evita ruido al usuario; el siguiente cambio real de roster reintentara.
    } finally {
      this.autoPersistTeamsInFlight = false;
    }
  }

  private buildAutoPersistTeamsSignature(matchId: string, players: Player[]): string {
    const playerIds = players.map((player) => player.uuid).sort().join(',');
    return `${matchId}:${playerIds}`;
  }

  private formatCloseTime(timestamp: number): string {
    return new Date(timestamp).toLocaleString('es-CL', {
      day: 'numeric', month: 'short', hour: '2-digit',
      minute: '2-digit', hour12: false,
    });
  }

  async refreshClub(): Promise<void> {
    if (this.routeMatchId()) await this.matchStore.refresh(this.routeMatchId(), true);
  }

  onRetry(): void {
    void this.loadRouteMatch(true);
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  onRetryMvp(): void {
    const routeMatchId = this.routeMatchId();
    if (routeMatchId && this.isFinalized()) {
      void this.mvpVoteStore.refresh(routeMatchId, true);
    }
  }

  onOpenMvpVote(): void {
    const routeMatchId = this.routeMatchId();
    if (!routeMatchId || !this.canOpenMvpVote()) {
      return;
    }
    void this.navigationService.safeNavigate(['/matches', routeMatchId, 'mvp-vote']);
  }

  private async respondFromMatchState(accept: boolean): Promise<void> {
    const canAct = this.canRespondInvitationInMatch() || (!accept && this.canWithdrawFromMatch());
    if (!canAct || this.inviteActionLoading()) {
      return;
    }

    const invitation = this.currentUserInvitation();
    const backendMatchId = this.match()?.backendMatchId;
    const actorUuid = this.currentUserUuid();

    if (backendMatchId && actorUuid) {
      this.matchStore.optimisticPatchByBackendMatchId(backendMatchId, {
        actorUuid,
        status: accept ? PlayerInvitationStatus.ACCEPTED : PlayerInvitationStatus.DECLINED,
      });
    }

    this.inviteActionLoading.set(true);
    try {
      if (!invitation?.id) {
        await this.invitationsStore.loadPendingInvitations();
      }

      const current = this.currentUserInvitation();
      if (!current?.id) {
        throw new Error('No se encontró la invitación pendiente para este partido.');
      }

      const updated = await this.invitationsStore.respondInvitation(current.id, accept);
      if (!updated) {
        throw new Error('No se pudo actualizar la invitacion.');
      }

      if (updated.backendMatchId) {
        await this.matchStore.refreshByBackendMatchId(updated.backendMatchId, true);
      } else if (this.routeMatchId()) {
        await this.matchStore.refresh(this.routeMatchId(), true);
      }

      await this.notificationBadgeService.refresh();
      const wasConfirmed = invitation?.status === PlayerInvitationStatus.ACCEPTED;
      await this.appToastService.success(
        !accept
          ? wasConfirmed ? 'Cupo liberado. El primer jugador en espera sera promovido.' : 'Invitacion rechazada.'
          : updated.status === PlayerInvitationStatus.WAITLIST
            ? 'El cupo ya esta completo. Quedaste en lista de espera.'
            : 'Invitacion aceptada.',
      );
    } catch (error) {
      await this.appToastService.error(this.errorMapper.toUserMessage(error, 'invitations'));
      if (this.routeMatchId()) {
        await this.matchStore.refresh(this.routeMatchId(), true);
      }
    } finally {
      this.inviteActionLoading.set(false);
    }
  }

  private async loadRouteMatch(force: boolean): Promise<void> {
    const routeMatchId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!routeMatchId) {
      return;
    }

    const refreshExistingMvp = force && this.lastLoadedMvpRouteMatchId === routeMatchId;
    this.routeMatchId.set(routeMatchId);
    const loaded = force
      ? await this.matchStore.refresh(routeMatchId, true)
      : await this.matchStore.load(routeMatchId);

    if (!loaded) {
      return;
    }

    this.localMatchId.set(loaded.localMatchId);
    this.matchLiveService.watchMatch(loaded.localMatchId);
    if (refreshExistingMvp && this.routeMatchId() === routeMatchId && this.isFinalized()) {
      void this.mvpVoteStore.refresh(routeMatchId, true);
    }
  }
}
