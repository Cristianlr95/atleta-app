import { Injectable, inject } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap, throwError } from 'rxjs';
import {
  MatchDisplayStatus,
  MatchEventSummary,
  MatchModality,
  MatchPlayerSummary,
  MatchOutcome,
  MatchStatus,
  PlayerMatchHistoryItem,
  verifiedMatchId,
} from '../models/match.models';
import { toCanonicalMatchOutcome } from '../models/match-outcome.mapper';
import { RatingsApiService } from '../../ratings/services/ratings-api.service';
import { RatingHistoryEntry } from '../../ratings/models/rating.models';
import { MatchesApiService } from './matches-api.service';
import { SocialRequestItem } from '../../social/models/social.models';
import { SocialApiService } from '../../social/services/social-api.service';
import { MatchType } from '../models/progressive-match.models';
import { toCanonicalMatchType } from '../models/match-type.mapper';
import { confirmedPlayerUuids, requiredConfirmedPlayers } from '../models/match-roster';
import { lifecycleToUserLabel, MatchLifecycleState } from '../models/match-state.models';

export interface MatchHistoryViewItem {
  id: number;
  scheduledAtEpoch: number | null;
  modality: MatchModality;
  matchType: MatchType;
  typeLabel: string;
  status: MatchStatus;
  displayStatusKey: MatchDisplayStatus;
  modalityLabel: string;
  dateLabel: string;
  statusLabel: string;
  played: boolean;
  outcome: MatchOutcome | null;
  teamLabel: string;
  opponentLabel?: string;
  positionLabel: string;
  minutesPlayedLabel: string;
  goals: number | null;
  assists: number | null;
  matchRatingLabel: string;
  mvpLabel: string;
  scoreLabel: string;
  scoreOrderLabel?: string;
}

@Injectable({ providedIn: 'root' })
export class MatchHistoryService {
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly ratingsApiService = inject(RatingsApiService);
  private readonly socialApiService = inject(SocialApiService);

  getPlayerMatchList(playerUuid: string): Observable<{ matches: PlayerMatchHistoryItem[]; usedFallback: boolean }> {
    return this.matchesApiService.getByPlayerOrCreator(playerUuid).pipe(
      map(matches => ({ matches: this.mergeMatches(matches ?? []), usedFallback: false })),
      catchError(() => this.matchesApiService.getByPlayer(playerUuid).pipe(
        map(matches => ({ matches: this.mergeMatches(matches ?? []), usedFallback: true })),
      )),
    );
  }

  matchIdsFromSentInvites(invites: readonly SocialRequestItem[], playerUuid: string): number[] {
    return [...new Set(invites
      .filter(invite => invite.type === 'MATCH_INVITE' && invite.requesterUuid === playerUuid)
      .map(invite => invite.matchId)
      .filter(verifiedMatchId))];
  }

  mergeMatches(matches: readonly PlayerMatchHistoryItem[], extras: readonly PlayerMatchHistoryItem[] = []): PlayerMatchHistoryItem[] {
    const byId = new Map(matches.map(match => [match.id, match]));
    for (const match of extras) {
      if (!byId.has(match.id)) {
        byId.set(match.id, match);
      }
    }
    return [...byId.values()];
  }

  getHistoryRatings(playerUuid: string): Observable<RatingHistoryEntry[]> {
    return this.ratingsApiService.getHistory(playerUuid).pipe(map(items => items ?? []));
  }

  buildHistory(
    matches: readonly PlayerMatchHistoryItem[], playerUuid: string, ratings: readonly RatingHistoryEntry[],
  ): MatchHistoryViewItem[] {
    const ratingByMatch = new Map<number, RatingHistoryEntry>();
    for (const item of ratings) {
      const previous = ratingByMatch.get(item.matchId);
      // A shared goalkeeper adjustment is recorded separately after the actual performance.
      // Its synthetic zero goals and assists must never replace the player's match record.
      if (!previous || (previous.rotativeGoalkeeperMode === true && item.rotativeGoalkeeperMode !== true)) {
        ratingByMatch.set(item.matchId, item);
      }
    }
    return matches.map(item => this.toViewItem(item, playerUuid, ratingByMatch.get(item.id)));
  }

  getPlayerHistory(playerUuid: string, options: { requireRatings?: boolean } = {}): Observable<MatchHistoryViewItem[]> {
    return this.getPlayerMatchContext(playerUuid, options).pipe(map(({ history }) => history));
  }

  getPlayerMatchContext(playerUuid: string, options: { requireRatings?: boolean } = {}) {
    return forkJoin({
      matchList: this.getPlayerMatchList(playerUuid),
      invites: this.socialApiService.getMatchInvites(playerUuid).pipe(catchError(() => of([]))),
      ratings: this.getHistoryRatings(playerUuid).pipe(
        catchError(error => options.requireRatings ? throwError(() => error) : of([] as RatingHistoryEntry[])),
      ),
    }).pipe(
      switchMap(({ matchList: { matches }, invites, ratings }) => {
        const knownIds = new Set(matches.map(match => match.id));
        const missingIds = this.matchIdsFromSentInvites(invites, playerUuid)
          .filter(id => !knownIds.has(id)).slice(0, 20);
        const extras = missingIds.length
          ? forkJoin(missingIds.map(id => this.matchesApiService.getById(id).pipe(
            map(match => match.id === id ? match : null),
            catchError(() => of(null)),
          )))
          : of([]);
        return extras.pipe(map(responses => {
          const merged = this.mergeMatches(matches, responses.filter(response => response !== null));
          return { matches: merged, history: this.buildHistory(merged, playerUuid, ratings) };
        }));
      }),
    );
  }

  private toViewItem(
    item: PlayerMatchHistoryItem,
    playerUuid: string,
    ratingHistory: RatingHistoryEntry | undefined,
  ): MatchHistoryViewItem {
    const date = new Date(item.fechaHoraProgramada);
    const dateLabel = Number.isNaN(date.getTime())
      ? item.fechaHoraProgramada
      : date.toLocaleString('es-ES', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    const matchType = toCanonicalMatchType(item.matchType);
    const displayStatusKey = this.resolveDisplayStatusKey(item);
    const roster = (item.players ?? []).filter(player => player.player?.atletaUuid === playerUuid);
    const participation = roster.find(player => player.id > 0 && player.confirmado === true && (!item.clubChallengeStatus || item.estado !== 'FINALIZADO' || player.played === true) &&
      (matchType === MatchType.INTERNAL
        ? player.teamSide != null || (player.team?.id != null && player.position?.id != null)
        : this.resolveParticipantSide(item, matchType, player) !== null));
    const side = this.resolveParticipantSide(item, matchType, participation);
    const played = displayStatusKey === 'FINISHED' && (!!ratingHistory || !!participation);
    const score = displayStatusKey === 'FINISHED' ? this.resolveScore(item, matchType) : null;
    const rating = played ? ratingHistory : undefined;
    const performanceRating = rating?.rotativeGoalkeeperMode === true ? undefined : rating;
    const outcome = played ? this.resolveOutcome(item, rating, score, side) : null;
    const playerScore = this.scoreForPlayer(score, side, outcome);
    const events = played ? item.events : undefined;
    // The winner is resolved by voting after ratings are recorded at match closure.
    // Prefer the official match winner; retain historical rating flags only as a fallback.
    const mvp = played && item.mvpUser?.atletaUuid
      ? item.mvpUser.atletaUuid === playerUuid
      : performanceRating?.wasMvp;

    return {
      id: item.id,
      scheduledAtEpoch: Number.isNaN(date.getTime()) ? null : date.getTime(),
      modality: item.modalidad,
      matchType,
      typeLabel: this.mapMatchType(matchType),
      status: item.estado,
      displayStatusKey,
      modalityLabel: this.mapModality(item.modalidad),
      dateLabel,
      statusLabel: this.mapStatus(displayStatusKey),
      played,
      outcome,
      teamLabel: (participation ?? roster[0])?.team?.nombre ?? 'N/D',
      opponentLabel: this.resolveOpponentLabel(item, matchType, participation, side),
      positionLabel: (participation ?? roster[0])?.position?.nombre ?? 'N/D',
      // Event timestamps are when the events were logged, not time played.
      minutesPlayedLabel: 'N/D',
      goals: performanceRating?.goalsScored ?? (events ? this.countGoals(events, playerUuid) : null),
      assists: performanceRating?.assistsMade ?? (events ? this.countAssists(events, playerUuid) : null),
      matchRatingLabel: performanceRating?.newRating != null && Number.isFinite(performanceRating.newRating)
        ? performanceRating.newRating.toFixed(1)
        : 'N/D',
      mvpLabel: mvp == null ? 'N/D' : mvp ? 'Si' : 'No',
      scoreLabel: playerScore ? playerScore.join(' - ') : 'N/D',
      scoreOrderLabel: score ? (side || outcome ? 'Tu equipo primero' : 'Local primero') : undefined,
    };
  }

  private scoreForPlayer(
    score: [number, number] | null,
    side: MatchPlayerSummary['teamSide'] | null,
    outcome: MatchOutcome | null,
  ): [number, number] | null {
    if (!score) {
      return null;
    }

    const [local, away] = score;
    const reverse = side === 'VISITA' || (!side &&
      ((outcome === 'GANADO' && away > local) || (outcome === 'PERDIDO' && away < local)));
    return reverse ? [away, local] : score;
  }

  private resolveScore(item: PlayerMatchHistoryItem, matchType: MatchType): [number, number] | null {
    const { finalScoreLocal, finalScoreAway } = item;
    if (finalScoreLocal != null && finalScoreAway != null) {
      return [finalScoreLocal, finalScoreAway];
    }

    if (matchType === MatchType.INTERNAL) {
      return null;
    }

    const local = item.matchTeams?.find(team => team.esLocal === true)?.goles;
    const away = item.matchTeams?.find(team => team.esLocal === false)?.goles;
    return local != null && away != null ? [local, away] : null;
  }

  private resolveOutcome(
    item: PlayerMatchHistoryItem,
    rating: RatingHistoryEntry | undefined,
    score: [number, number] | null,
    side: MatchPlayerSummary['teamSide'] | null,
  ): MatchOutcome | null {
    const recorded = toCanonicalMatchOutcome(item.resultado) ?? toCanonicalMatchOutcome(rating?.matchResult);
    if (recorded || !score) {
      return recorded;
    }

    const [local, away] = score;
    if (local === away) {
      return 'EMPATADO';
    }
    if (!side) {
      return null;
    }
    return (side === 'LOCAL' ? local > away : away > local) ? 'GANADO' : 'PERDIDO';
  }

  private resolveParticipantSide(
    match: PlayerMatchHistoryItem,
    matchType: MatchType,
    participant: MatchPlayerSummary | undefined,
  ): 'LOCAL' | 'VISITA' | null {
    if (matchType === MatchType.INTERNAL) {
      return participant?.teamSide ?? null;
    }

    const teamId = participant?.team?.id;
    if (teamId == null) {
      return null;
    }

    const team = match.matchTeams?.find(entry => entry.team?.id === teamId);
    if (team?.esLocal === true) {
      return 'LOCAL';
    }
    return team?.esLocal === false ? 'VISITA' : null;
  }

  private resolveOpponentLabel(
    match: PlayerMatchHistoryItem,
    matchType: MatchType,
    participant: MatchPlayerSummary | undefined,
    side: 'LOCAL' | 'VISITA' | null,
  ): string | undefined {
    if (matchType === MatchType.INTERNAL || !side || !participant?.team
      || (participant.teamSide != null && participant.teamSide !== side)) {
      return undefined;
    }
    const teams = match.matchTeams ?? [];
    const local = teams.filter(entry => entry.esLocal === true);
    const away = teams.filter(entry => entry.esLocal === false);
    if (local.length !== 1 || away.length !== 1) return undefined;
    const own = side === 'LOCAL' ? local[0].team : away[0].team;
    const opponent = side === 'LOCAL' ? away[0].team : local[0].team;
    return own?.id === participant.team.id && opponent?.id != null && opponent.id !== own.id
      ? opponent.nombre?.trim() || undefined
      : undefined;
  }

  private countGoals(events: MatchEventSummary[], playerUuid: string): number {
    return events.filter(
      (event) =>
        event.eventType === 'GOL' &&
        event.player?.atletaUuid === playerUuid &&
        Boolean(event.confirmedByLocal) &&
        Boolean(event.confirmedByVisitante),
    ).length;
  }

  private countAssists(events: MatchEventSummary[], playerUuid: string): number {
    return events.filter(
      (event) =>
        event.eventType === 'GOL' &&
        event.assistPlayer?.atletaUuid === playerUuid &&
        Boolean(event.confirmedByLocal) &&
        Boolean(event.confirmedByVisitante),
    ).length;
  }

  private mapModality(modality: MatchModality): string {
    if (modality === 'SEIS_VS_SEIS') {
      return '6 vs 6';
    }

    if (modality === 'SIETE_VS_SIETE') {
      return '7 vs 7';
    }

    return '5 vs 5';
  }

  private mapMatchType(matchType: MatchType): string {
    if (matchType === MatchType.INTERNAL) {
      return 'Interno';
    }
    if (matchType === MatchType.POINTS) {
      return 'Por los puntos';
    }
    return 'Amistoso';
  }

  private mapStatus(displayStatus: MatchHistoryViewItem['displayStatusKey']): string {
    if (displayStatus === 'CONFIRMED') {
      return 'Confirmado';
    }
    if (displayStatus === 'LIVE') {
      return 'En juego';
    }
    if (displayStatus === 'CLOSE_PENDING') {
      return lifecycleToUserLabel(MatchLifecycleState.CLOSE_PENDING);
    }
    if (displayStatus === 'FINISHED') {
      return 'Finalizado';
    }
    if (displayStatus === 'INVALID') {
      return 'Cancelado';
    }
    return 'Creado';
  }

  private resolveDisplayStatusKey(item: PlayerMatchHistoryItem): MatchHistoryViewItem['displayStatusKey'] {
    if (item.estado === 'FINALIZADO') {
      return 'FINISHED';
    }

    if (item.estado === 'INVALIDO') {
      return 'INVALID';
    }

    if (item.estado === 'INICIADO') {
      return item.closePending ? 'CLOSE_PENDING' : 'LIVE';
    }

    return confirmedPlayerUuids(item).size >= requiredConfirmedPlayers(item.modalidad) ? 'CONFIRMED' : 'CREATED';
  }
}
