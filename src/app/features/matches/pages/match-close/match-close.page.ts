import { CommonModule } from '@angular/common';
import { ClubMatchManagementComponent } from '../../components/club-match-management/club-match-management.component';
import { GameSignalDirective } from 'src/app/shared/ui/game-signal/game-signal.directive';
import { RatingsApiService } from '../../../ratings/services/ratings-api.service';
import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { MatchSummaryCardComponent, TeamEventSummary } from '../../components/match-summary-card/match-summary-card.component';
import { ScoreEditorComponent } from '../../components/score-editor/score-editor.component';
import { XpRewardCardComponent, XpRewardItem } from '../../components/xp-reward-card/xp-reward-card.component';
import {
  MatchClosePreviewResponse,
  MatchResponse,
  MatchPlayerSummary,
  MatchAiSummaryResponse,
} from '../../models/match.models';
import { MatchService } from '../../services/match.service';
import { MatchesApiService } from '../../services/matches-api.service';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { MatchStore } from '../../stores/match.store';
import type { MatchState } from '../../models/match-state.models';
import type { MatchTeamSummary } from '../../models/match.models';
import { getMatchCloseBlockedReason } from '../../utils/match-close-window.util';

interface ClosePlayerOption {
  userId: string;
  name: string;
  teamId?: number;
  teamLabel: 'LOCAL' | 'VISITA';
  position: string;
}
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-match-close-page',
  standalone: true,
  imports: [
    PageNavComponent,
    ClubMatchManagementComponent,
    GameSignalDirective,
    CommonModule,
    IonicModule,
    MetallicBottomNavComponent,
    MetallicCardComponent,
    MetallicButtonComponent,
    MatchSummaryCardComponent,
    ScoreEditorComponent,
    XpRewardCardComponent,
  ],
  templateUrl: './match-close.page.html',
  styleUrls: ['./match-close.page.scss'],
})
export class MatchClosePage {
  private readonly route = inject(ActivatedRoute);
  private readonly navigationService = inject(NavigationService);
  private readonly matchStore = inject(MatchStore);
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly matchService = inject(MatchService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly errorMapper = inject(ErrorMapperService);
  private readonly appToast = inject(AppToastService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly ratingsApi = inject(RatingsApiService);

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly titleIconAsset = `${this.iconBase}/ic_status_finished_96.png`;
  readonly adjustIconAsset = `${this.iconBase}/ic_action_edit_96.png`;
  readonly rewardIconAsset = `${this.iconBase}/ic_comp_xp_96.png`;

  readonly step = signal<1 | 2 | 3>(1);
  readonly clubPhase = signal<'edit' | 'validate' | 'finalize'>('edit');
  readonly pendingClubEvents = computed(() => (this.matchResponse()?.events ?? []).filter(event =>
    !(event.confirmedByLocal && event.confirmedByVisitante)).length);
  readonly bothClubResultsConfirmed = computed(() => !!this.matchResponse()?.homeResultConfirmed &&
    !!this.matchResponse()?.awayResultConfirmed && this.pendingClubEvents() === 0);
  readonly hasDraftGoals = computed(() => this.players().some(player =>
    this.getCount(this.goalCounts(), player.userId) > this.getCount(this.baselineGoalCounts(), player.userId)));
  readonly clubStage = computed(() => this.clubPhase() === 'edit' ? 1 : this.clubPhase() === 'validate' ? 2 : 3);
  readonly clubStageMessage = computed(() => {
    if (this.clubPhase() === 'edit') return 'Registra el marcador y sus goles antes de solicitar la validación.';
    if (this.clubPhase() === 'finalize') return 'Los dos capitanes validaron el resultado. Ya puedes finalizar.';
    if (this.pendingClubEvents()) return 'Hay eventos pendientes. Ambos capitanes deben revisarlos antes de confirmar el marcador.';
    return 'Confirma el marcador junto al otro capitán. Actualiza para verificar su respuesta.';
  });
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly closeBlockedReason = signal<string | null>(null);
  readonly closedSuccess = signal(false);
  readonly rewardConfirmed = signal(false);
  readonly personalOvr = signal<{before: number | null; current: number} | null>(null);
  private readonly clubValidationPanel = viewChild(ClubMatchManagementComponent);
  readonly validationBusy = computed(() => this.clubValidationPanel()?.busy() ?? false);
  readonly stageMessage = signal<string | null>(null);
  readonly assistByGoal = signal<Record<string, string[]>>({});
  readonly clubClose = computed(() => !!this.matchResponse()?.clubChallengeStatus);
  readonly aiSummary = signal<MatchAiSummaryResponse | null>(null);
  readonly aiSummaryUnavailable = signal(false);

  readonly routeMatchId = signal('');
  readonly localMatchId = signal('');
  readonly matchResponse = signal<MatchResponse | null>(null);
  private readonly playersTableWrap = viewChild<HTMLElement>('playersTableWrap');

  readonly homeName = signal('Local');
  readonly awayName = signal('Visita');
  readonly homeColor = signal('Sin color');
  readonly awayColor = signal('Sin color');
  readonly homeScore = signal(0);
  readonly awayScore = signal(0);

  readonly players = signal<ClosePlayerOption[]>([]);
  readonly isCreator = signal(false);
  readonly canManageClub = signal(false);
  readonly canManageResult = computed(() => this.clubClose() ? this.canManageClub() : this.isCreator());

  readonly goalCounts = signal<Record<string, number>>({});
  readonly baselineGoalCounts = signal<Record<string, number>>({});
  private previewRequest = 0;
  readonly closePreview = signal<MatchClosePreviewResponse | null>(null);

  readonly assignedHomeGoals = computed(() =>
    this.players()
      .filter((player) => player.teamLabel === 'LOCAL')
      .reduce((acc, player) => acc + this.getCount(this.goalCounts(), player.userId), 0),
  );

  readonly assignedAwayGoals = computed(() =>
    this.players()
      .filter((player) => player.teamLabel === 'VISITA')
      .reduce((acc, player) => acc + this.getCount(this.goalCounts(), player.userId), 0),
  );

  readonly localPlayers = computed(() =>
    this.players().filter((player) => player.teamLabel === 'LOCAL'),
  );

  readonly awayPlayers = computed(() =>
    this.players().filter((player) => player.teamLabel === 'VISITA'),
  );

  readonly homeEvents = computed<TeamEventSummary[]>(() =>
    this.players()
      .filter((player) => player.teamLabel === 'LOCAL')
      .map((player) => {
        const goals = this.getCount(this.goalCounts(), player.userId);
        return {
          iconAsset: `${this.iconBase}/ic_event_goal_96.png`,
          text: `${player.name}${goals > 0 ? ` (${goals} gol${goals > 1 ? 'es' : ''})` : ''}`,
          goals,
        };
      })
      .filter((item) => item.goals > 0)
      .map((item) => ({ iconAsset: item.iconAsset, text: item.text })),
  );

  readonly awayEvents = computed<TeamEventSummary[]>(() =>
    this.players()
      .filter((player) => player.teamLabel === 'VISITA')
      .map((player) => {
        const goals = this.getCount(this.goalCounts(), player.userId);
        return {
          iconAsset: `${this.iconBase}/ic_event_goal_96.png`,
          text: `${player.name}${goals > 0 ? ` (${goals} gol${goals > 1 ? 'es' : ''})` : ''}`,
          goals,
        };
      })
      .filter((item) => item.goals > 0)
      .map((item) => ({ iconAsset: item.iconAsset, text: item.text })),
  );

  readonly xpRewards = computed<XpRewardItem[]>(() => {
    const previews = new Map(this.closePreview()?.players.map((item) => [item.playerUuid, item]));
    return this.players().map((player) => {
      const preview = previews.get(player.userId);
      return {
        id: player.userId,
        playerName: player.name,
        position: player.position,
        teamLabel: player.teamLabel === 'LOCAL' ? this.homeName() : this.awayName(),
        goals: this.getCount(this.goalCounts(), player.userId),
        xp: preview?.estimatedXp ?? null,
        currentOvr: preview?.currentHybridOvr ?? null,
      };
    });
  });

  readonly assistRows = computed(() => this.clubClose() ? this.players().map(player =>
    Array.from({ length: Math.max(0, this.getCount(this.goalCounts(), player.userId) - this.getCount(this.baselineGoalCounts(), player.userId)) }, (_, index) => ({
      scorer: player,
      index,
      options: this.players().filter(option => option.teamLabel === player.teamLabel && option.userId !== player.userId),
    }))).reduce((rows, group) => [...rows, ...group], []) : []);

  setAssist(scorerUuid: string, index: number, value: string): void {
    if (!this.canManageResult()) return;
    const row = this.assistRows().find(item => item.scorer.userId === scorerUuid && item.index === index);
    if (!row || (value && !row.options.some(option => option.userId === value))) return;
    this.assistByGoal.update(assists => {
      const next = [...(assists[scorerUuid] ?? [])];
      next[index] = value;
      return {...assists, [scorerUuid]: next};
    });
  }

  readonly canContinue = computed(() => {
    if (this.closeBlockedReason()) {
      return false;
    }
    if (this.step() === 1) {
      return this.players().length > 0 && this.scoreboardMatchesAssignedGoals();
    }
    return true;
  });

  readonly scoreboardMatchesAssignedGoals = computed(() =>
    this.assignedHomeGoals() === this.homeScore() && this.assignedAwayGoals() === this.awayScore(),
  );

  constructor() {
    effect(() => {
      const currentStep = this.step();
      const playerCount = this.players().length;
      const wrap = this.playersTableWrap();
      if (currentStep !== 1 || playerCount === 0 || !wrap) {
        return;
      }

      queueMicrotask(() => {
        const currentWrap = this.playersTableWrap();
        if (currentWrap) {
          currentWrap.scrollTop = 0;
        }
      });
    });
  }

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('matches', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    void this.notificationBadgeService.refresh();
    void this.load();
  }

  onBackStep(): void {
    this.previewRequest++;
    this.closePreview.set(null);
    this.step.set((this.step() - 1) as 1 | 2 | 3);
  }

  onNextStep(): void {
    if (this.saving() || this.closeBlockedReason() || !this.canContinue() || this.step() === 3 || (this.clubClose() && this.step() === 2)) {
      return;
    }
    const nextStep = (this.step() + 1) as 1 | 2 | 3;
    this.step.set(nextStep);
    if (nextStep === 3 || (this.clubClose() && nextStep === 2)) {
      void this.loadClosePreview();
    }
  }

  onEditClubScore(): void {
    if (this.saving() || this.validationBusy() || this.pendingClubEvents() || !this.canManageResult()) return;
    this.previewRequest++;
    this.closePreview.set(null);
    this.stageMessage.set(null);
    this.clubPhase.set('edit');
    this.step.set(1);
  }

  onClubValidationChanged(response: MatchResponse): void {
    if (response.id !== this.matchResponse()?.id || this.saving()) return;
    this.applyClubSnapshot(response, true);
  }

  async refreshClubValidation(): Promise<void> {
    const id = this.matchResponse()?.id;
    if (!id || this.saving() || this.validationBusy()) return;
    this.saving.set(true);
    try {
      const current = await firstValueFrom(this.matchesApiService.getClubManagement(id));
      if (current.id !== id) return;
      this.applyClubSnapshot(current, true);
    } catch (error) {
      await this.appToast.error(this.errorMapper.toUserMessage(error, 'matches'));
    } finally {
      this.saving.set(false);
    }
  }

  private applyClubSnapshot(response: MatchResponse, forceReview: boolean): void {
    this.matchResponse.set(response);
    this.stageMessage.set(null);
    this.canManageClub.set(!!response.canManageClub);
    const alreadyFinalized = response.estado === 'FINALIZADO' && (!response.validationStatus || response.validationStatus === 'VALID');
    this.closeBlockedReason.set(alreadyFinalized ? null : this.getCloseBlockedReason(response));
    if (this.closeBlockedReason()) return;
    const baseline = this.buildInitialGoalCounts(response);
    const players = this.buildPlayers(response.players ?? []);
    this.players.set(players);
    this.baselineGoalCounts.set(baseline);
    this.goalCounts.set({...baseline});
    this.assistByGoal.set({});
    const local = this.calculateTeamGoals(players, baseline, 'LOCAL');
    const away = this.calculateTeamGoals(players, baseline, 'VISITA');
    this.homeScore.set(this.bothClubResultsConfirmed() ? response.finalScoreLocal ?? local : local);
    this.awayScore.set(this.bothClubResultsConfirmed() ? response.finalScoreAway ?? away : away);
    this.previewRequest++;
    this.closePreview.set(null);
    if (alreadyFinalized) {
      this.acceptFinalizedMatch(response);
      void this.loadPersonalOvr(response.id, this.authSessionService.sessionRevision);
      return;
    }
    if (this.bothClubResultsConfirmed()) {
      this.clubPhase.set('finalize');
      this.step.set(3);
      void this.loadClosePreview();
    } else {
      this.clubPhase.set(forceReview || (response.events ?? []).length > 0 || response.homeResultConfirmed || response.awayResultConfirmed ? 'validate' : 'edit');
      this.step.set(1);
    }
  }

  onRetry(): void {
    void this.load();
  }

  onOpenMvp(): void {
    const routeMatchId = this.routeMatchId();
    if (!routeMatchId) {
      return;
    }
    void this.navigationService.safeNavigate(['/matches', routeMatchId, 'mvp-vote']);
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  onHomeScoreChange(nextScore: number): void {
    if (!this.canManageResult() || this.saving()) return;
    if (nextScore < this.assignedHomeGoals()) {
      void this.appToast.error('Primero ajusta los goles asignados a jugadores locales.');
      return;
    }
    this.homeScore.set(nextScore);
  }

  onAwayScoreChange(nextScore: number): void {
    if (!this.canManageResult() || this.saving()) return;
    if (nextScore < this.assignedAwayGoals()) {
      void this.appToast.error('Primero ajusta los goles asignados a jugadores visitantes.');
      return;
    }
    this.awayScore.set(nextScore);
  }

  incrementGoal(playerId: string): void {
    if (!this.canManageResult()) {
      return;
    }

    const player = this.players().find((item) => item.userId === playerId);
    if (!player) {
      return;
    }

    const assigned = player.teamLabel === 'LOCAL' ? this.assignedHomeGoals() : this.assignedAwayGoals();
    const limit = player.teamLabel === 'LOCAL' ? this.homeScore() : this.awayScore();

    if (assigned >= limit) {
      void this.appToast.error('Aumenta primero el marcador global de ese equipo.');
      return;
    }

    this.goalCounts.update((state) => ({
      ...state,
      [playerId]: this.getCount(state, playerId) + 1,
    }));
  }

  decrementGoal(playerId: string): void {
    if (!this.canManageResult()) {
      return;
    }

    const count = this.getCount(this.goalCounts(), playerId);
    const baseline = this.getCount(this.baselineGoalCounts(), playerId);
    if (this.clubClose() && count > baseline) this.assistByGoal.update(assists => ({...assists, [playerId]: (assists[playerId] ?? []).slice(0, count - baseline - 1)}));
    this.goalCounts.update((state) => {
      const current = this.getCount(state, playerId);
      if (current <= (this.clubClose() ? this.getCount(this.baselineGoalCounts(), playerId) : 0)) {
        return state;
      }

      return {
        ...state,
        [playerId]: current - 1,
      };
    });
  }

  private canStartSubmission(): boolean {
    return !this.saving() && this.canManageResult() && !this.closeBlockedReason() &&
      this.scoreboardMatchesAssignedGoals() && !(this.clubClose() && this.clubPhase() === 'validate');
  }

  private requireBackendMatchId(): number {
    const backendMatchId = this.matchResponse()?.id;
    if (!backendMatchId) throw new Error('No se pudo resolver el partido en backend.');
    return backendMatchId;
  }

  private hasUnconfirmedEvents(response: MatchResponse): boolean {
    return (response.events ?? []).some(event => !(event.confirmedByLocal && event.confirmedByVisitante));
  }

  private clubSubmissionIssue(latest: MatchResponse, finalizing: boolean): 'REVALIDATE' | 'PENDING' | 'CHANGED' | null {
    if (finalizing && (this.hasDraftGoals() || !latest.homeResultConfirmed ||
      !latest.awayResultConfirmed || this.hasUnconfirmedEvents(latest))) return 'REVALIDATE';
    if (!finalizing && this.hasUnconfirmedEvents(latest)) return 'PENDING';

    const baseline = this.buildInitialGoalCounts(latest);
    if (this.players().some(player =>
      this.getCount(baseline, player.userId) !== this.getCount(this.baselineGoalCounts(), player.userId))) return 'CHANGED';
    return null;
  }

  private async reviewClubSnapshot(backendMatchId: number): Promise<void> {
    const current = await firstValueFrom(this.matchesApiService.getClubManagement(backendMatchId));
    this.applyClubSnapshot(current, true);
  }

  private async handleClubSubmissionIssue(backendMatchId: number, issue: 'REVALIDATE' | 'PENDING' | 'CHANGED'): Promise<void> {
    if (issue === 'CHANGED') {
      await this.appToast.error('El resultado cambió. Actualiza los datos antes de continuar.');
      await this.reviewClubSnapshot(backendMatchId);
      return;
    }
    await this.reviewClubSnapshot(backendMatchId);
    const message = issue === 'REVALIDATE'
      ? 'El resultado ya no está validado por ambos clubes. Revisa el marcador.'
      : 'Hay eventos pendientes. Valídalos antes de registrar nuevos goles.';
    await this.appToast.info(message);
  }

  private goalAssist(playerId: string, index: number): { assistPlayerUuid?: string } {
    return this.clubClose() && this.assistByGoal()[playerId]?.[index]
      ? { assistPlayerUuid: this.assistByGoal()[playerId][index] } : {};
  }

  private async registerGoalDeltas(localMatchId: string): Promise<void> {
    for (const player of this.players()) {
      const goalDelta = this.getCount(this.goalCounts(), player.userId) - this.getCount(this.baselineGoalCounts(), player.userId);
      if (!player.teamId) continue;
      // Sequential registration is intentional; each goal is acknowledged before the next one.
      for (let index = 0; index < goalDelta; index += 1) {
        await this.matchService.registerMatchEvent({
          matchId: localMatchId, playerUuid: player.userId, teamId: player.teamId,
          eventType: 'GOL', ...this.goalAssist(player.userId, index),
        });
      }
    }
  }

  private isFinalResult(response: MatchResponse): boolean {
    return response.estado === 'FINALIZADO' && (!response.validationStatus || response.validationStatus === 'VALID');
  }

  private async finalizeVerifiedMatch(localMatchId: string, backendMatchId: number): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    await this.matchService.finishMatch(localMatchId);
    const closed = await firstValueFrom(this.matchesApiService.getById(backendMatchId));
    if (revision !== this.authSessionService.sessionRevision) return;
    if (!this.isFinalResult(closed)) {
      throw new Error(closed.validationReason || 'El servidor todavía no confirmó un cierre válido.');
    }
    this.acceptFinalizedMatch(closed);
    await this.matchStore.refresh(this.routeMatchId(), true).catch(() => null);
    await Promise.all([this.loadAiSummary(backendMatchId), this.loadPersonalOvr(backendMatchId, revision)]);
    // The completed acta announces success without covering the bottom navigation.
  }

  private async recoverClubSubmission(): Promise<void> {
    // A transport failure may happen after a goal was saved. Refresh before retrying.
    const id = this.matchResponse()?.id;
    try {
      if (!id) return;
      const current = await firstValueFrom(this.matchesApiService.getClubManagement(id));
      if (this.isFinalResult(current)) this.acceptFinalizedMatch(current);
      else this.applyClubSnapshot(current, true);
    } catch {
      this.error.set('No se pudo verificar el resultado después del intento. Actualiza antes de continuar.');
    }
  }

  private async performCloseSubmission(localMatchId: string): Promise<void> {
    const backendMatchId = this.requireBackendMatchId();
    const latest = await this.validateMatchForClose(backendMatchId);
    const finalizingClub = this.clubClose() && this.clubPhase() === 'finalize';
    if (this.clubClose()) {
      const issue = this.clubSubmissionIssue(latest, finalizingClub);
      if (issue) {
        await this.handleClubSubmissionIssue(backendMatchId, issue);
        return;
      }
    }
    await this.registerGoalDeltas(localMatchId);

    if (this.clubClose() && !finalizingClub) {
      await this.reviewClubSnapshot(backendMatchId);
      // The status card already announces the next action; avoid duplicate toasts.
      return;
    }
    await this.finalizeVerifiedMatch(localMatchId, backendMatchId);
  }

  async onConfirmClose(): Promise<void> {
    if (!this.canStartSubmission()) return;
    const localMatchId = this.localMatchId();
    if (!localMatchId) return;

    this.saving.set(true);
    try {
      await this.performCloseSubmission(localMatchId);
    } catch (error) {
      await this.appToast.error(this.errorMapper.toUserMessage(error, 'matches'));
      if (this.clubClose() && !this.closedSuccess()) await this.recoverClubSubmission();
    } finally {
      this.saving.set(false);
    }
  }

  private acceptFinalizedMatch(response: MatchResponse): void {
    this.matchResponse.set(response);
    this.stageMessage.set(null);
    this.closeBlockedReason.set(null);
    this.rewardConfirmed.set(response.validationStatus === 'VALID');
    if (typeof response.finalScoreLocal === 'number') this.homeScore.set(response.finalScoreLocal);
    if (typeof response.finalScoreAway === 'number') this.awayScore.set(response.finalScoreAway);
    this.closedSuccess.set(true);
  }

  private async loadPersonalOvr(matchId: number, revision: number): Promise<void> {
    const playerId = this.authSessionService.currentSession?.user?.atletaUuid;
    if (!playerId || !this.rewardConfirmed() || !this.players().some(player => player.userId === playerId)) return;
    const before = this.closePreview()?.players.find(player => player.playerUuid === playerId)?.currentHybridOvr ?? null;
    try {
      const own = await firstValueFrom(this.ratingsApi.getOverall(playerId));
      if (revision !== this.authSessionService.sessionRevision || this.matchResponse()?.id !== matchId ||
          !this.closedSuccess() || own.playerProfileId !== playerId || !Number.isFinite(own.hybridOVR)) return;
      this.personalOvr.set({before: before !== null && Number.isFinite(before) ? before : null, current: own.hybridOVR});
    } catch {
      // The verified finalization does not depend on optional post-match readouts.
    }
  }

  private async validateMatchForClose(backendMatchId: number): Promise<MatchResponse> {
    const latest = await firstValueFrom(this.matchesApiService.getById(backendMatchId));
    const reason = getMatchCloseBlockedReason(latest);
    if (reason) {
      throw new Error(reason);
    }
    return latest;
  }

  trackByPlayerId(_index: number, item: ClosePlayerOption): string {
    return item.userId;
  }

  private resetCloseLoad(routeMatchId: string): void {
    this.previewRequest++;
    this.closePreview.set(null);
    this.routeMatchId.set(routeMatchId);
    this.loading.set(true);
    this.error.set(null);
    this.closeBlockedReason.set(null);
    this.stageMessage.set(null);
    this.assistByGoal.set({});
    this.closedSuccess.set(false);
    this.rewardConfirmed.set(false);
    this.personalOvr.set(null);
    this.aiSummary.set(null);
    this.aiSummaryUnavailable.set(false);
    this.step.set(1);
    this.clubPhase.set('edit');
  }

  private applyCloseIdentity(state: MatchState): void {
    this.localMatchId.set(state.localMatchId);
    this.homeColor.set(state.match.homeKitColor || 'Sin color');
    this.awayColor.set(state.match.awayKitColor || 'Sin color');
    const currentUser = this.authSessionService.currentSession?.user?.atletaUuid ?? '';
    this.isCreator.set(!!currentUser && state.match.creatorUuid === currentUser);
  }

  private matchingClubSnapshot(state: MatchState, backendId: number): MatchResponse | null {
    return state.clubManagement?.id === backendId ? state.clubManagement : null;
  }

  private baseTeamName(local: MatchTeamSummary | undefined, away: MatchTeamSummary | undefined, fallback: string): string {
    return local?.team?.nombre ?? away?.team?.nombre ?? fallback ?? 'Club';
  }

  private applyCloseNames(local: MatchTeamSummary | undefined, away: MatchTeamSummary | undefined, fallback: string): void {
    const baseName = this.baseTeamName(local, away, fallback);
    if (local && away) {
      this.homeName.set(local.team?.nombre ?? `${baseName} Local`);
      this.awayName.set(away.team?.nombre ?? `${baseName} Visita`);
    } else {
      this.homeName.set(`${baseName} Local`);
      this.awayName.set(`${baseName} Visita`);
    }
  }

  private initialTeamScore(serverScore: number | null | undefined, team: MatchTeamSummary | undefined,
    players: ClosePlayerOption[], goals: Record<string, number>, side: 'LOCAL' | 'VISITA'): number {
    return Math.max(Number(serverScore ?? team?.goles ?? 0), this.calculateTeamGoals(players, goals, side));
  }

  private initializeCloseScore(response: MatchResponse, fallback: string): void {
    const local = response.matchTeams?.find(team => team.esLocal);
    const away = response.matchTeams?.find(team => !team.esLocal);
    this.applyCloseNames(local, away, fallback);

    const players = this.buildPlayers(response.players ?? []);
    this.players.set(players);
    const goals = this.buildInitialGoalCounts(response);
    this.goalCounts.set(goals);
    this.baselineGoalCounts.set({ ...goals });
    this.homeScore.set(this.initialTeamScore(response.finalScoreLocal, local, players, goals, 'LOCAL'));
    this.awayScore.set(this.initialTeamScore(response.finalScoreAway, away, players, goals, 'VISITA'));
  }

  private async loadCloseSnapshot(state: MatchState, backendId: number): Promise<void> {
    const response = this.matchingClubSnapshot(state, backendId) ?? await firstValueFrom(this.matchesApiService.getById(backendId));
    if (!response) throw new Error('No se pudo cargar detalle de cierre.');

    this.matchResponse.set(response);
    this.canManageClub.set(!!state.clubManagement?.canManageClub);
    const alreadyFinalized = !!response.clubChallengeStatus && this.isFinalResult(response);
    this.closeBlockedReason.set(alreadyFinalized ? null : this.getCloseBlockedReason(response));
    if (this.closeBlockedReason()) return;

    this.initializeCloseScore(response, state.match.team.name);
    if (alreadyFinalized) {
      this.acceptFinalizedMatch(response);
      void this.loadPersonalOvr(response.id, this.authSessionService.sessionRevision);
      return;
    }
    if (response.clubChallengeStatus) await this.loadClubSnapshot(state, backendId);
  }

  private async loadClubSnapshot(state: MatchState, backendId: number): Promise<void> {
    const club = this.matchingClubSnapshot(state, backendId) ?? await firstValueFrom(this.matchesApiService.getClubManagement(backendId));
    this.applyClubSnapshot(club, false);
  }

  private async load(): Promise<void> {
    const routeMatchId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!routeMatchId) return;
    this.resetCloseLoad(routeMatchId);

    try {
      const state = await this.matchStore.refresh(routeMatchId, true);
      if (!state?.backendMatchId) throw new Error('No se pudo resolver el partido en backend.');
      this.applyCloseIdentity(state);
      await this.loadCloseSnapshot(state, state.backendMatchId);
    } catch (error) {
      this.error.set(this.errorMapper.toUserMessage(error, 'matches'));
    } finally {
      this.loading.set(false);
    }
  }

  private buildPlayers(players: MatchPlayerSummary[]): ClosePlayerOption[] {
    const teams = this.matchResponse()?.matchTeams ?? [];
    const seen = new Set<string>();
    return players.filter(player => {
      const uuid = player.player?.atletaUuid;
      if (!player.confirmado || (this.matchResponse()?.clubChallengeStatus && player.played !== true) || !uuid || seen.has(uuid)) {
        return false;
      }
      seen.add(uuid);
      return true;
    }).map(player => ({
      userId: player.player!.atletaUuid,
      name: player.player!.alias || 'Jugador',
      teamId: player.team?.id,
      teamLabel: player.teamSide ?? (teams.find(team => team.team?.id === player.team?.id)?.esLocal === false ? 'VISITA' : 'LOCAL'),
      position: player.position?.nombre ?? 'Sin posicion',
    }));
  }
  private buildInitialGoalCounts(response: MatchResponse): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const event of response.events ?? []) {
      if (event.eventType !== 'GOL') {
        continue;
      }
      const scorer = event.player?.atletaUuid;
      if (!scorer) {
        continue;
      }
      counts[scorer] = this.getCount(counts, scorer) + 1;
    }
    return counts;
  }

  private calculateTeamGoals(players: ClosePlayerOption[], goals: Record<string, number>, teamLabel: 'LOCAL' | 'VISITA'): number {
    return players
      .filter((player) => player.teamLabel === teamLabel)
      .reduce((acc, player) => acc + this.getCount(goals, player.userId), 0);
  }

  private getCount(source: Record<string, number>, userId: string): number {
    return source[userId] ?? 0;
  }

  private async loadClosePreview(): Promise<void> {
    const request = ++this.previewRequest;
    this.closePreview.set(null);
    if (this.closeBlockedReason()) {
      return;
    }
    const backendMatchId = this.matchResponse()?.id;
    if (!backendMatchId) {
      return;
    }

    const goalsByPlayer = this.players().reduce<Record<string, number>>((acc, player) => {
      acc[player.userId] = this.getCount(this.goalCounts(), player.userId);
      return acc;
    }, {});

    try {
      const preview = await firstValueFrom(
        this.matchesApiService.getClosePreview(backendMatchId, {
          goalsByPlayer,
          finalScoreLocal: this.homeScore(),
          finalScoreAway: this.awayScore(),
        }),
      );
      if (request === this.previewRequest) {
        this.closePreview.set(preview);
      }
    } catch {
      // Keep the estimate unavailable when the server cannot provide it.
    }
  }

  private getCloseBlockedReason(response: MatchResponse): string | null {
    return getMatchCloseBlockedReason(response);
  }

  private async loadAiSummary(matchId: number): Promise<void> {
    try {
      const summary = await firstValueFrom(this.matchesApiService.generateAiSummary(matchId));
      if (summary?.title?.trim() && summary?.summary?.trim()) this.aiSummary.set(summary);
      else this.aiSummaryUnavailable.set(true);
    } catch {
      // The closing outcome remains valid even when an optional experience is unavailable.
      this.aiSummaryUnavailable.set(true);
    }
  }
}

