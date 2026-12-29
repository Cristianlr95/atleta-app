import { GameSignalDirective } from 'src/app/shared/ui/game-signal/game-signal.directive';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subscription, interval, startWith, firstValueFrom } from 'rxjs';
import { MatchesApiService } from '../../services/matches-api.service';
import { ClubSide, MatchPlayerSummary, MatchResponse, MatchTeamSummary } from '../../models/match.models';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { MetallicFormSectionComponent } from 'src/app/shared/ui/metallic-form-section/metallic-form-section.component';
import { MvpCountdownComponent } from '../../components/mvp-countdown/mvp-countdown.component';
import { PlayerVoteCardComponent } from '../../components/player-vote-card/player-vote-card.component';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { MvpVoteStore } from '../../stores/mvp-vote.store';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-match-mvp-vote-page',
  standalone: true,
  imports: [GameSignalDirective,
    PageNavComponent,
    CommonModule,
    IonicModule,
    MetallicBottomNavComponent,
    MetallicCardComponent,
    MetallicFormSectionComponent,
    MetallicButtonComponent,
    MvpCountdownComponent,
    PlayerVoteCardComponent,
  ],
  templateUrl: './match-mvp-vote.page.html',
  styleUrls: ['./match-mvp-vote.page.scss'],
})
export class MatchMvpVotePage implements OnDestroy {
  readonly mvpIconAsset = 'assets/icons/atleta-raster-v1/ic_comp_mvp_96.png';
  readonly timeIconAsset = 'assets/icons/atleta-raster-v1/ic_match_time_96.png';
  private readonly route = inject(ActivatedRoute);
  private readonly mvpVoteStore = inject(MvpVoteStore);
  private readonly matchesApi = inject(MatchesApiService);
  readonly candidateDetails = signal<Record<string, string>>({});
  private readonly appToastService = inject(AppToastService);
  private readonly errorMapper = inject(ErrorMapperService);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);

  private viewVersion = 0;
  private countdownSub?: Subscription;
  private readonly routeMatchId = signal('');

  readonly remainingLabel = signal('00:00:00');
  readonly votingProcessing = signal<string | null>(null);

  readonly resource = computed(() => this.mvpVoteStore.getStateSnapshot(this.routeMatchId()));
  readonly loading = computed(() => this.resource().loading && !this.resource().data);
  readonly loadError = computed(() => this.resource().error);
  readonly state = computed(() => this.resource().data);
  readonly candidates = computed(() => this.state()?.candidates ?? []);
  readonly tally = computed(() => this.isOpen() ? [] : this.state()?.tally ?? []);
  readonly isOpen = computed(() => this.state()?.isOpen ?? false);
  readonly myVote = computed(() => this.state()?.myVote ?? null);
  readonly winnerAlias = computed(() => this.state()?.winnerAlias ?? this.candidates().find(candidate => candidate.userId === this.state()?.winnerUserId)?.alias ?? null);
  readonly winnerId = computed(() => this.state()?.winnerUserId ?? null);
  readonly winnerVotes = computed(() => this.tally().find(row => row.userId === this.winnerId())?.votes ?? null);
  voteShare(votes: number): number { return this.totalRecordedVotes() > 0 ? Math.max(0, Math.min(100, votes / this.totalRecordedVotes() * 100)) : 0; }
  readonly totalEligibleVotes = computed(() => this.candidates().length);
  readonly totalRecordedVotes = computed(() =>
    this.state()?.totalRecordedVotes ?? this.tally().reduce((acc, item) => acc + (Number(item.votes) || 0), 0),
  );
  readonly votesProgressLabel = computed(() => `${this.totalRecordedVotes()}/${this.totalEligibleVotes()} votos`);
  readonly voteCards = computed(() =>
    this.candidates().map((candidate) => ({
      userId: candidate.userId,
      name: candidate.alias || candidate.userId,
      teamLabel: this.candidateDetails()[candidate.userId] ?? 'Jugador elegible para MVP',
      accent: this.myVote() === candidate.userId ? '#d6b04a' : '#4a88d6',
    })),
  );

  readonly voteHint = computed(() =>
    this.winnerAlias()
      ? 'La votacion se cerro automaticamente y el MVP ya fue definido.'
      : this.isOpen()
        ? 'Tu voto puede cambiarse durante 3 horas o hasta que voten todos los jugadores elegibles.'
        : 'La votacion termino. Ya no se puede modificar el voto.',
  );
  readonly voteProgressHint = computed(() => {
    const eligible = this.totalEligibleVotes();
    const recorded = this.totalRecordedVotes();

    if (eligible <= 0) {
      return '';
    }

    if (this.winnerAlias()) {
      return `Votacion cerrada con ${recorded}/${eligible} votos registrados.`;
    }

    if (this.isOpen()) {
      return `Votos registrados: ${recorded}/${eligible}. Cuando se complete el ${eligible}/${eligible}, la votacion se cierra automaticamente.`;
    }

    return `La votacion cerro con ${recorded}/${eligible} votos registrados.`;
  });

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('matches', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    void this.notificationBadgeService.refresh();
    void this.load(true);
  }

  ionViewWillLeave(): void {
    this.viewVersion++;
    this.stopCountdown();
  }

  ngOnDestroy(): void {
    this.ionViewWillLeave();
  }

  async onVote(candidateUserId: string): Promise<void> {
    if (!this.isOpen() || this.votingProcessing()) {
      return;
    }

    const viewVersion = this.viewVersion;
    const matchId = this.routeMatchId();
    this.votingProcessing.set(candidateUserId);
    try {
      const next = await this.mvpVoteStore.vote(matchId, candidateUserId);
      if (viewVersion !== this.viewVersion) return;
      this.startCountdown(next?.closesAt ?? null);
      await this.appToastService.success('Tu voto MVP fue registrado.');
    } catch (error) {
      if (viewVersion !== this.viewVersion) return;
      await this.appToastService.error(this.errorMapper.toUserMessage(error, 'matches'));
      if (viewVersion === this.viewVersion) await this.mvpVoteStore.refresh(matchId, true);
    } finally {
      this.votingProcessing.set(null);
    }
  }

  onRetry(): void {
    void this.load(true);
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  private async load(force: boolean): Promise<void> {
    const routeMatchId = this.route.snapshot.paramMap.get('id') ?? '';
    if (!routeMatchId) {
      return;
    }

    const viewVersion = this.viewVersion;
    this.routeMatchId.set(routeMatchId);
    this.candidateDetails.set({});
    const loaded = force
      ? await this.mvpVoteStore.refresh(routeMatchId, true)
      : await this.mvpVoteStore.load(routeMatchId);

    if (viewVersion === this.viewVersion) {
      this.startCountdown(loaded?.closesAt ?? null);
      if (loaded?.backendMatchId) void this.loadCandidateDetails(loaded.backendMatchId, viewVersion);
    }
  }

  private async loadCandidateDetails(matchId: number, viewVersion: number): Promise<void> {
    try {
      const match = await firstValueFrom(this.matchesApi.getById(matchId));
      if (viewVersion !== this.viewVersion || match.id !== matchId) return;
      this.candidateDetails.set(this.buildCandidateDetails(match));
    } catch {
      // Eligibility still comes from the canonical voting endpoint.
    }
  }

  private buildCandidateDetails(match: MatchResponse): Record<string, string> {
    const details: Record<string, string> = {};
    for (const player of match.players ?? []) {
      const uuid = player.player?.atletaUuid;
      if (!uuid || !this.isDetailCandidate(player, match)) continue;
      const label = this.candidateDetailLabel(player, match);
      if (label) details[uuid] = label;
    }
    return details;
  }

  private isDetailCandidate(player: MatchPlayerSummary, match: MatchResponse): boolean {
    // Detail hydration must not grant eligibility; the voting endpoint remains canonical.
    return !!player.confirmado && (!match.clubChallengeStatus || player.played === true);
  }

  private candidateDetailLabel(player: MatchPlayerSummary, match: MatchResponse): string {
    const team = match.matchTeams?.find(item => item.team?.id === player.team?.id);
    const side = this.candidateSide(player, team);
    return [player.team?.nombre ?? team?.team?.nombre, this.candidateSideLabel(side), player.position?.nombre]
      .filter(Boolean).join(' · ');
  }

  private candidateSide(player: MatchPlayerSummary, team: MatchTeamSummary | undefined): ClubSide | null {
    return player.teamSide ?? (team ? (team.esLocal ? 'LOCAL' : 'VISITA') : null);
  }

  private candidateSideLabel(side: ClubSide | null): string | null {
    return side === 'LOCAL' ? 'Local' : side === 'VISITA' ? 'Visita' : null;
  }

  private startCountdown(closesAt: string | null): void {
    this.stopCountdown();
    if (!closesAt) {
      this.remainingLabel.set('00:00:00');
      return;
    }

    this.countdownSub = interval(1000)
      .pipe(startWith(-1))
      .subscribe((tickIndex) => {
        if (tickIndex >= 0 && (tickIndex + 1) % 5 === 0 && this.isOpen()) {
          void this.mvpVoteStore.refresh(this.routeMatchId(), true);
        }
        const ms = new Date(closesAt).getTime() - Date.now();
        if (ms <= 0) {
          this.remainingLabel.set('00:00:00');
          this.stopCountdown();
          void this.mvpVoteStore.refresh(this.routeMatchId(), true);
          return;
        }

        const hours = Math.floor(ms / 3600000);
        const minutes = Math.floor((ms % 3600000) / 60000);
        const seconds = Math.floor((ms % 60000) / 1000);
        this.remainingLabel.set(
          `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds
            .toString()
            .padStart(2, '0')}`,
        );
      });
  }

  private stopCountdown(): void {
    this.countdownSub?.unsubscribe();
    this.countdownSub = undefined;
  }
}
