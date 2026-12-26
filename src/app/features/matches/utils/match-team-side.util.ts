import { MatchPlayerSummary } from '../models/match.models';
import { MatchType } from '../models/progressive-match.models';

export function hasDistinctExternalTeams(type: MatchType, localId?: number, awayId?: number): boolean {
  return type !== MatchType.INTERNAL && localId != null && awayId != null && localId !== awayId;
}

/** For interclub matches membership is authoritative; for internal fixtures use the assigned side. */
export function resolveApiTeamSide(
  player: MatchPlayerSummary, type: MatchType, localId?: number, awayId?: number,
): 'LOCAL' | 'VISITA' | undefined {
  if (hasDistinctExternalTeams(type, localId, awayId)) {
    if (player.team?.id === localId) return 'LOCAL';
    if (player.team?.id === awayId) return 'VISITA';
  }
  return player.teamSide;
}
