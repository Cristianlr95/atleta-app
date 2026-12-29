import { CommonModule } from '@angular/common';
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

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly titleIconAsset = `${this.iconBase}/ic_status_finished_96.png`;
  readonly adjustIconAsset = `${this.iconBase}/ic_action_edit_96.png`;
  readonly rewardIconAsset = `${this.iconBase}/ic_comp_xp_96.png`;

  readonly step = signal<1 | 2 | 3>(1);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly closeBlockedReason = signal<string | null>(null);
  readonly closedSuccess = signal(false);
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
  readonly homeColor = signal('Azul');
  readonly awayColor = signal('Rojo');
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
    if (this.closeBlockedReason() || !this.canContinue() || this.step() === 3) {
      return;
    }
    const nextStep = (this.step() + 1) as 1 | 2 | 3;
    this.step.set(nextStep);
    if (nextStep === 3) {
      void this.loadClosePreview();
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
    if (nextScore < this.assignedHomeGoals()) {
      void this.appToast.error('Primero ajusta los goles asignados a jugadores locales.');
      return;
    }
    this.homeScore.set(nextScore);
  }

  onAwayScoreChange(nextScore: number): void {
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

  async onConfirmClose(): Promise<void> {
    if (this.saving() || !this.canManageResult() || this.closeBlockedReason() || !this.scoreboardMatchesAssignedGoals()) {
      return;
    }

    const localMatchId = this.localMatchId();
    if (!localMatchId) {
      return;
    }

    this.saving.set(true);
    try {
      const backendMatchId = this.matchResponse()?.id;
      if (!backendMatchId) {
        throw new Error('No se pudo resolver el partido en backend.');
      }
      const latest = await this.validateMatchForClose(backendMatchId);
      if (this.clubClose()) {
        const newBaseline = this.buildInitialGoalCounts(latest);
        if (this.players().some(player => this.getCount(newBaseline, player.userId) !== this.getCount(this.baselineGoalCounts(), player.userId))) {
          await this.appToast.error('El resultado cambió. Actualiza los datos antes de continuar.');
          await this.load();
          return;
        }
      }

      for (const player of this.players()) {
        const goalDelta = this.getCount(this.goalCounts(), player.userId) - this.getCount(this.baselineGoalCounts(), player.userId);

        if (!player.teamId) {
          continue;
        }

        for (let i = 0; i < goalDelta; i += 1) {
          await this.matchService.registerMatchEvent({
            matchId: localMatchId,
            playerUuid: player.userId,
            teamId: player.teamId,
            eventType: 'GOL',
            ...(this.clubClose() && this.assistByGoal()[player.userId]?.[i] ? { assistPlayerUuid: this.assistByGoal()[player.userId][i] } : {}),
          });
        }
      }

      if (this.clubClose()) {
        const current = await firstValueFrom(this.matchesApiService.getById(backendMatchId));
        if ((current.events ?? []).some(event => !(event.confirmedByLocal && event.confirmedByVisitante)) || !current.homeResultConfirmed || !current.awayResultConfirmed) {
          await this.matchStore.refresh(this.routeMatchId(), true);
          this.matchResponse.set(current);
          const newBaseline = this.buildInitialGoalCounts(current);
          this.baselineGoalCounts.set(newBaseline);
          this.goalCounts.set({...newBaseline});
          this.assistByGoal.set({});
          this.stageMessage.set('Resultado registrado. Debe ser validado por ambos capitanes antes de finalizar.');
          await this.appToast.info('Resultado registrado. Confirma el marcador con el otro club.');
          await this.navigationService.safeNavigate(['/matches', this.routeMatchId()]);
          return;
        }
      }
      await this.matchService.finishMatch(localMatchId);
      await this.matchStore.refresh(this.routeMatchId(), true);
      this.closedSuccess.set(true);
      await this.loadAiSummary(backendMatchId);
      await this.appToast.success('Partido finalizado y recompensas aplicadas.');
    } catch (error) {
      await this.appToast.error(this.errorMapper.toUserMessage(error, 'matches'));
    } finally {
      this.saving.set(false);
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

  private async load(): Promise<void> {
    const routeMatchId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!routeMatchId) {
      return;
    }

    this.previewRequest++;
    this.closePreview.set(null);
    this.routeMatchId.set(routeMatchId);
    this.loading.set(true);
    this.error.set(null);
    this.closeBlockedReason.set(null);
    this.stageMessage.set(null);
    this.assistByGoal.set({});
    this.closedSuccess.set(false);
    this.aiSummary.set(null);
    this.aiSummaryUnavailable.set(false);
    this.step.set(1);

    try {
      const state = await this.matchStore.refresh(routeMatchId, true);
      if (!state?.backendMatchId) {
        throw new Error('No se pudo resolver el partido en backend.');
      }

      this.localMatchId.set(state.localMatchId);
      this.homeColor.set(state.match.homeKitColor || 'Azul');
      this.awayColor.set(state.match.awayKitColor || 'Rojo');
      const currentUser = this.authSessionService.currentSession?.user?.atletaUuid ?? '';
      this.isCreator.set(!!currentUser && state.match.creatorUuid === currentUser);

      const response = await firstValueFrom(this.matchesApiService.getById(state.backendMatchId));
      if (!response) {
        throw new Error('No se pudo cargar detalle de cierre.');
      }

      this.matchResponse.set(response);
      this.canManageClub.set(!!state.clubManagement?.canManageClub);
      this.closeBlockedReason.set(this.getCloseBlockedReason(response));
      if (this.closeBlockedReason()) {
        return;
      }
      const localTeam = response.matchTeams?.find((t) => t.esLocal);
      const awayTeam = response.matchTeams?.find((t) => !t.esLocal);
      const baseTeamName = localTeam?.team?.nombre ?? awayTeam?.team?.nombre ?? state.match.team.name ?? 'Club';
      if (localTeam && awayTeam) {
        this.homeName.set(localTeam.team?.nombre ?? `${baseTeamName} Local`);
        this.awayName.set(awayTeam.team?.nombre ?? `${baseTeamName} Visita`);
      } else {
        this.homeName.set(`${baseTeamName} Local`);
        this.awayName.set(`${baseTeamName} Visita`);
      }

      const playerOptions = this.buildPlayers(response.players ?? []);
      this.players.set(playerOptions);

      const initialGoalCounts = this.buildInitialGoalCounts(response);
      this.goalCounts.set(initialGoalCounts);
      this.baselineGoalCounts.set({ ...initialGoalCounts });

      const scoreLocal = Number(response.finalScoreLocal ?? localTeam?.goles ?? 0);
      const scoreAway = Number(response.finalScoreAway ?? awayTeam?.goles ?? 0);
      this.homeScore.set(Math.max(scoreLocal, this.calculateTeamGoals(playerOptions, initialGoalCounts, 'LOCAL')));
      this.awayScore.set(Math.max(scoreAway, this.calculateTeamGoals(playerOptions, initialGoalCounts, 'VISITA')));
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
      this.aiSummary.set(await firstValueFrom(this.matchesApiService.generateAiSummary(matchId)));
    } catch {
      // The closing outcome remains valid even when an optional experience is unavailable.
      this.aiSummaryUnavailable.set(true);
    }
  }
}

