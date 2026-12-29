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
import { countConfirmedGoalEvents, resolveVerifiedOpponentLabel } from '../utils/match-history-insights.util';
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

  private mapHistoryDate(scheduledAt: string) {
    const date = new Date(scheduledAt);
    const invalid = Number.isNaN(date.getTime());
    return {
      scheduledAtEpoch: invalid ? null : date.getTime(),
      dateLabel: invalid ? scheduledAt : date.toLocaleString('es-ES', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      }),
    };
  }

  private isRecordedParticipant(item: PlayerMatchHistoryItem, player: MatchPlayerSummary): boolean {
    return player.id > 0 && player.confirmado === true &&
      (!item.clubChallengeStatus || item.estado !== 'FINALIZADO' || player.played === true);
  }

  private hasVerifiedParticipation(item: PlayerMatchHistoryItem, matchType: MatchType, player: MatchPlayerSummary): boolean {
    if (matchType === MatchType.INTERNAL) {
      return player.teamSide != null || (player.team?.id != null && player.position?.id != null);
    }
    return this.resolveParticipantSide(item, matchType, player) !== null;
  }

  private historyParticipation(item: PlayerMatchHistoryItem, matchType: MatchType, playerUuid: string) {
    const roster = (item.players ?? []).filter(player => player.player?.atletaUuid === playerUuid);
    const participation = roster.find(player =>
      this.isRecordedParticipant(item, player) && this.hasVerifiedParticipation(item, matchType, player));
    const side = this.resolveParticipantSide(item, matchType, participation);
    return { participation, displayPlayer: participation ?? roster[0], side };
  }

  private historyPlayerLabels(item: PlayerMatchHistoryItem, matchType: MatchType,
    facts: ReturnType<MatchHistoryService['historyParticipation']>) {
    return {
      teamLabel: facts.displayPlayer?.team?.nombre ?? 'N/D',
      opponentLabel: this.resolveOpponentLabel(item, matchType, facts.participation, facts.side),
      positionLabel: facts.displayPlayer?.position?.nombre ?? 'N/D',
      // Event timestamps are when the events were logged, not time played.
      minutesPlayedLabel: 'N/D',
    };
  }

  private historyMatchResult(item: PlayerMatchHistoryItem, matchType: MatchType, status: MatchDisplayStatus,
    ratingHistory: RatingHistoryEntry | undefined, facts: ReturnType<MatchHistoryService['historyParticipation']>) {
    const finished = status === 'FINISHED';
    const played = finished && (!!ratingHistory || !!facts.participation);
    const score = finished ? this.resolveScore(item, matchType) : null;
    const rating = played ? ratingHistory : undefined;
    const outcome = played ? this.resolveOutcome(item, rating, score, facts.side) : null;
    return { played, score, rating, outcome, playerScore: this.scoreForPlayer(score, facts.side, outcome) };
  }

  private displayScoreOrder(score: [number, number] | null, side: MatchPlayerSummary['teamSide'] | null,
    outcome: MatchOutcome | null): string | undefined {
    return score ? (side || outcome ? 'Tu equipo primero' : 'Local primero') : undefined;
  }

  private historyScoreLabels(result: ReturnType<MatchHistoryService['historyMatchResult']>, side: MatchPlayerSummary['teamSide'] | null) {
    return {
      played: result.played,
      outcome: result.outcome,
      scoreLabel: result.playerScore ? result.playerScore.join(' - ') : 'N/D',
      scoreOrderLabel: this.displayScoreOrder(result.score, side, result.outcome),
    };
  }

  private historyMvpLabel(item: PlayerMatchHistoryItem, playerUuid: string, played: boolean,
    performance: RatingHistoryEntry | undefined): string {
    // Prefer the official winner from voting over the pre-vote performance flag.
    const mvp = played && item.mvpUser?.atletaUuid
      ? item.mvpUser.atletaUuid === playerUuid
      : performance?.wasMvp;
    return mvp == null ? 'N/D' : mvp ? 'Si' : 'No';
  }

  private displayRating(performance: RatingHistoryEntry | undefined): string {
    return performance?.newRating != null && Number.isFinite(performance.newRating)
      ? performance.newRating.toFixed(1) : 'N/D';
  }

  private historyEventCounts(performance: RatingHistoryEntry | undefined, events: MatchEventSummary[] | undefined, playerUuid: string) {
    return {
      goals: performance?.goalsScored ?? (events ? this.countGoals(events, playerUuid) : null),
      assists: performance?.assistsMade ?? (events ? this.countAssists(events, playerUuid) : null),
    };
  }

  private historyPerformance(item: PlayerMatchHistoryItem, playerUuid: string,
    result: ReturnType<MatchHistoryService['historyMatchResult']>) {
    const performance = result.rating?.rotativeGoalkeeperMode === true ? undefined : result.rating;
    const events = result.played ? item.events : undefined;
    return {
      ...this.historyEventCounts(performance, events, playerUuid),
      matchRatingLabel: this.displayRating(performance),
      mvpLabel: this.historyMvpLabel(item, playerUuid, result.played, performance),
    };
  }

  private toViewItem(
    item: PlayerMatchHistoryItem,
    playerUuid: string,
    ratingHistory: RatingHistoryEntry | undefined,
  ): MatchHistoryViewItem {
    const matchType = toCanonicalMatchType(item.matchType);
    const displayStatusKey = this.resolveDisplayStatusKey(item);
    const participation = this.historyParticipation(item, matchType, playerUuid);
    const result = this.historyMatchResult(item, matchType, displayStatusKey, ratingHistory, participation);

    return {
      id: item.id,
      ...this.mapHistoryDate(item.fechaHoraProgramada),
      modality: item.modalidad,
      matchType,
      typeLabel: this.mapMatchType(matchType),
      status: item.estado,
      displayStatusKey,
      modalityLabel: this.mapModality(item.modalidad),
      statusLabel: this.mapStatus(displayStatusKey),
      ...this.historyPlayerLabels(item, matchType, participation),
      ...this.historyScoreLabels(result, participation.side),
      ...this.historyPerformance(item, playerUuid, result),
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
    return resolveVerifiedOpponentLabel(matchType === MatchType.INTERNAL, match.matchTeams ?? [], participant, side);
  }

  private countGoals(events: MatchEventSummary[], playerUuid: string): number {
    return countConfirmedGoalEvents(events, playerUuid, 'player');
  }

  private countAssists(events: MatchEventSummary[], playerUuid: string): number {
    return countConfirmedGoalEvents(events, playerUuid, 'assistPlayer');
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
