import { CommonModule } from '@angular/common';
import { ClubTacticalBoardComponent } from '../club-tactical-board/club-tactical-board.component';
import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { TeamApiService } from '../../../teams/services/team-api.service';
import { MatchPlayerSummary, MatchResponse } from '../../models/match.models';
import { MatchParticipant, Player, PlayerInvitationStatus } from '../../models/progressive-match.models';
import { MatchesApiService } from '../../services/matches-api.service';
import { convocationCandidates } from '../../utils/convocation-candidates.util';

@Component({
  selector: 'app-club-match-management',
  standalone: true,
  imports: [CommonModule, ClubTacticalBoardComponent],
  templateUrl: './club-match-management.component.html',
  styleUrls: ['./club-match-management.component.scss'],
})
export class ClubMatchManagementComponent {
  private readonly api = inject(MatchesApiService);
  private readonly teams = inject(TeamApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly errors = inject(ErrorMapperService);

  readonly match = signal<MatchResponse | null>(null);
  readonly knownParticipants = signal<MatchParticipant[]>([]);
  readonly candidates = signal<Player[]>([]);
  readonly invited = signal<string[]>([]);
  readonly starters = signal<string[]>([]);
  readonly played = signal<string[]>([]);
  readonly busy = signal(false);
  readonly inviteOpen = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);
  readonly canConfirmParticipation = signal(false);
  private selectionSignature = '';

  @Input() validationOnly = false;
  @Input() showValidation = true;
  @Input() parentBusy = false;
  @Input() set response(value: MatchResponse | null) {
    if (value) this.applyMatch(value);
    else this.match.set(null);
  }
  @Input() set participants(value: MatchParticipant[]) { this.knownParticipants.set(value); }
  @Input() set closingWindow(value: boolean) { this.canConfirmParticipation.set(value); }
  @Output() changed = new EventEmitter<MatchResponse>();
  @Output() refresh = new EventEmitter<void>();

  readonly managedSide = computed(() => this.match()?.canManageClub ? this.match()?.myClubSide ?? null : null);
  readonly status = computed(() => this.match()?.clubChallengeStatus);
  readonly preKickoff = computed(() => this.match()?.estado === 'CREADO');
  readonly live = computed(() => this.match()?.estado === 'INICIADO');
  readonly finalized = computed(() => this.match()?.estado === 'FINALIZADO');
  readonly canRespond = computed(() => this.preKickoff() && this.status() === 'PENDING' && this.managedSide() === 'VISITA');
  readonly canInvite = computed(() => this.preKickoff() && !!this.managedSide() &&
    (this.status() === 'ACCEPTED' || (this.managedSide() === 'LOCAL' && this.status() === 'PENDING')));
  readonly ownTeamId = computed(() => this.match()?.matchTeams?.find(team => team.esLocal === (this.managedSide() === 'LOCAL'))?.team?.id);
  readonly ownClubConfirmed = computed(() => (this.match()?.players ?? []).filter(player =>
    player.teamSide === this.managedSide() && player.confirmado === true && !!player.player?.atletaUuid));
  readonly playersPerSide = computed(() => this.match()?.modalidad === 'SIETE_VS_SIETE' ? 7 : this.match()?.modalidad === 'SEIS_VS_SEIS' ? 6 : 5);
  readonly canLineup = computed(() => this.preKickoff() && this.canInvite() && this.ownClubConfirmed().length >= this.playersPerSide());
  readonly ownLineupReady = computed(() => this.managedSide() === 'LOCAL' ? !!this.match()?.homeLineupReady : !!this.match()?.awayLineupReady);
  readonly ownParticipationSaved = computed(() => this.managedSide() === 'LOCAL' ? !!this.match()?.homeParticipationConfirmed : !!this.match()?.awayParticipationConfirmed);
  readonly awaitingEvents = computed(() => (this.match()?.events ?? []).filter(event =>
    !(event.confirmedByLocal && event.confirmedByVisitante)));
  readonly canReviewEvents = computed(() => this.live() && this.canConfirmParticipation() && !!this.managedSide() &&
    !!this.match()?.homeParticipationConfirmed && !!this.match()?.awayParticipationConfirmed);
  readonly resultScore = computed(() => {
    const localId = this.match()?.matchTeams?.find(team => team.esLocal)?.team?.id;
    const goals = (this.match()?.events ?? []).filter(event => event.eventType === 'GOL' && event.confirmedByLocal && event.confirmedByVisitante);
    const local = goals.filter(event => event.team?.id === localId).length;
    return {local, away: goals.length - local};
  });
  readonly myResultConfirmed = computed(() => this.managedSide() === 'LOCAL' ? this.match()?.homeResultConfirmed : this.match()?.awayResultConfirmed);
  confirmResult(): void {
    if (!this.canReviewEvents() || this.awaitingEvents().length || this.myResultConfirmed()) return;
    const score = this.resultScore();
    void this.mutate(id => firstValueFrom(this.api.confirmClubResult(id, score.local, score.away)), 'Marcador confirmado por tu club.');
  }
  needsMyConfirmation(event: { confirmedByLocal?: boolean; confirmedByVisitante?: boolean }): boolean {
    return this.managedSide() === 'LOCAL' ? !event.confirmedByLocal : this.managedSide() === 'VISITA' ? !event.confirmedByVisitante : false;
  }
  confirmEvent(eventId: number): void {
    if (!this.canReviewEvents() || !this.awaitingEvents().some(event => event.id === eventId && this.needsMyConfirmation(event))) return;
    const actor = this.auth.currentSession?.user.atletaUuid;
    if (!actor) return;
    void this.mutate(async id => {
      await firstValueFrom(this.api.confirmEvent({eventId, confirmingPlayerUuid: actor, isLocalTeam: this.managedSide() === 'LOCAL'}));
      return firstValueFrom(this.api.getClubManagement(id));
    }, 'Evento confirmado por tu club.');
  }
  rejectEvent(eventId: number): void {
    if (!this.live() || !this.canConfirmParticipation() || !this.managedSide() || !this.awaitingEvents().some(event => event.id === eventId)) return;
    void this.mutate(async id => {
      await firstValueFrom(this.api.rejectClubEvent(eventId));
      return firstValueFrom(this.api.getClubManagement(id));
    }, 'Evento pendiente retirado. Revisa el marcador con el otro club.');
  }
  readonly canSetPlayed = computed(() => this.live() && this.canConfirmParticipation() && !!this.managedSide());
  readonly sideCards = computed(() => {
    const response = this.match();
    return ([true, false] as const).map(local => {
      const side = local ? 'LOCAL' : 'VISITA';
      const players = (response?.players ?? []).filter(player => player.teamSide === side && player.confirmado === true);
      return {
        local,
        name: response?.matchTeams?.find(team => team.esLocal === local)?.team?.nombre ?? (local ? 'Local' : 'Visita'),
        players,
        starters: players.filter(player => player.starter === true),
        substitutes: players.filter(player => player.starter === false),
        lineupReady: local ? response?.homeLineupReady : response?.awayLineupReady,
        participationReady: local ? response?.homeParticipationConfirmed : response?.awayParticipationConfirmed,
      };
    });
  });

  playerId(player: MatchPlayerSummary): string { return player.player?.atletaUuid ?? ''; }
  playerName(player: MatchPlayerSummary): string { return player.player?.alias ?? 'Jugador'; }

  onToggleStarter(uuid: string): void {
    if (this.busy() || !this.canLineup() || !this.ownClubConfirmed().some(player => this.playerId(player) === uuid)) return;
    this.starters.update(ids => ids.includes(uuid) ? ids.filter(id => id !== uuid) :
      ids.length < this.playersPerSide() ? [...ids, uuid] : ids);
    this.feedback.set(null);
  }

  onTogglePlayed(uuid: string): void {
    if (this.busy() || !this.canSetPlayed() || !this.ownClubConfirmed().some(player => this.playerId(player) === uuid)) return;
    this.played.update(ids => ids.includes(uuid) ? ids.filter(id => id !== uuid) : [...ids, uuid]);
    this.feedback.set(null);
  }

  toggleInvite(uuid: string): void {
    if (this.busy() || !this.candidates().some(player => player.uuid === uuid)) return;
    this.invited.update(ids => ids.includes(uuid) ? ids.filter(id => id !== uuid) : [...ids, uuid]);
  }

  respond(accept: boolean): void {
    if (!this.canRespond()) return;
    void this.mutate(id => firstValueFrom(this.api.respondClubChallenge(id, accept)),
      accept ? 'Desafío aceptado. Ya puedes convocar a tu club.' : 'Desafío rechazado.');
  }

  async openInvites(): Promise<void> {
    const team = this.ownTeamId();
    const matchId = this.match()?.id;
    if (!team || !matchId || !this.canInvite() || this.busy()) return;
    const revision = this.auth.sessionRevision;
    this.busy.set(true);
    this.inviteOpen.set(true);
    this.actionError.set(null);
    this.candidates.set([]);
    this.invited.set([]);
    try {
      const members = await firstValueFrom(this.teams.getActiveMembers(team));
      if (!this.isCurrent(matchId, revision)) return;
      const existing = new Set((this.match()?.players ?? []).filter(player => player.confirmado === true).map(player => this.playerId(player)));
      for (const participant of this.knownParticipants()) {
        if (participant.status !== PlayerInvitationStatus.DECLINED) existing.add(participant.userId);
      }
      this.candidates.set(convocationCandidates(members, [], '').filter(player => !existing.has(player.uuid)));
    } catch (error) {
      if (this.isCurrent(matchId, revision)) this.actionError.set(this.errors.toUserMessage(error, 'matches'));
    } finally {
      if (this.isCurrent(matchId, revision)) this.busy.set(false);
    }
  }

  sendInvites(): void {
    if (!this.canInvite() || !this.invited().length) return;
    const ids = this.invited().filter(id => this.candidates().some(player => player.uuid === id));
    if (!ids.length) return;
    void this.mutate(id => firstValueFrom(this.api.inviteClubRoster(id, ids)), 'Convocatoria de tu club enviada.', () => {
      this.inviteOpen.set(false);
      this.invited.set([]);
    });
  }

  saveLineup(): void {
    if (!this.canLineup() || this.starters().length !== this.playersPerSide()) return;
    void this.mutate(id => firstValueFrom(this.api.saveClubLineup(id, this.starters())), 'Alineación guardada.');
  }

  saveParticipation(): void {
    if (!this.canSetPlayed() || this.played().length < this.playersPerSide()) return;
    void this.mutate(id => firstValueFrom(this.api.confirmClubParticipation(id, this.played())), 'Participación de tu club confirmada.');
  }

  private applyMatch(value: MatchResponse): void {
    const changedMatch = this.match()?.id !== value.id;
    if (changedMatch) {
      this.busy.set(false);
      this.inviteOpen.set(false);
      this.invited.set([]);
      this.candidates.set([]);
      this.actionError.set(null);
      this.feedback.set(null);
      this.selectionSignature = '';
    }
    this.match.set(value);
    const roster = this.ownClubConfirmed();
    const signature = JSON.stringify([value.id, this.managedSide(), roster.map(player => [this.playerId(player), player.starter, player.played])]);
    if (signature !== this.selectionSignature) {
      this.selectionSignature = signature;
      this.starters.set(roster.filter(player => player.starter === true).map(player => this.playerId(player)));
      this.played.set(roster.filter(player => player.played === true).map(player => this.playerId(player)));
    }
  }

  private isCurrent(id: number, revision: number): boolean {
    return this.match()?.id === id && this.auth.sessionRevision === revision;
  }

  private async mutate(action: (id: number) => Promise<MatchResponse>, success: string, afterward?: () => void): Promise<void> {
    const id = this.match()?.id;
    if (!id || this.busy() || this.parentBusy) return;
    const revision = this.auth.sessionRevision;
    this.busy.set(true);
    this.actionError.set(null);
    this.feedback.set(null);
    try {
      const updated = await action(id);
      if (!this.isCurrent(id, revision) || updated.id !== id) return;
      this.applyMatch(updated);
      afterward?.();
      this.feedback.set(success);
      this.changed.emit(updated);
    } catch (error) {
      if (this.isCurrent(id, revision)) this.actionError.set(this.errors.toUserMessage(error, 'matches'));
    } finally {
      if (this.isCurrent(id, revision)) this.busy.set(false);
    }
  }
}
