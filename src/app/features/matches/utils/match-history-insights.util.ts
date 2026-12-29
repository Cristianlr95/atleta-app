import type { MatchEventSummary, MatchPlayerSummary, MatchTeamSummary, TeamSummary } from '../models/match.models';

export function countConfirmedGoalEvents(
  events: readonly MatchEventSummary[],
  playerUuid: string,
  attribution: 'player' | 'assistPlayer',
): number {
  return events.filter(event =>
    event.eventType === 'GOL' &&
    event[attribution]?.atletaUuid === playerUuid &&
    Boolean(event.confirmedByLocal) &&
    Boolean(event.confirmedByVisitante),
  ).length;
}

function uniqueTeam(entries: readonly MatchTeamSummary[], isLocal: boolean): TeamSummary | undefined {
  const matches = entries.filter(entry => entry.esLocal === isLocal);
  return matches.length === 1 ? matches[0].team : undefined;
}

function verifiedRivalName(own: TeamSummary | undefined, rival: TeamSummary | undefined, participantTeamId: number): string | undefined {
  if (!own || own.id !== participantTeamId || rival?.id == null || rival.id === own.id) {
    return undefined;
  }
  return rival.nombre?.trim() || undefined;
}

export function resolveVerifiedOpponentLabel(
  internal: boolean,
  teams: readonly MatchTeamSummary[],
  participant: MatchPlayerSummary | undefined,
  side: 'LOCAL' | 'VISITA' | null,
): string | undefined {
  if (internal || !side || !participant?.team) return undefined;
  if (participant.teamSide != null && participant.teamSide !== side) return undefined;

  const local = uniqueTeam(teams, true);
  const away = uniqueTeam(teams, false);
  return side === 'LOCAL'
    ? verifiedRivalName(local, away, participant.team.id)
    : verifiedRivalName(away, local, participant.team.id);
}
