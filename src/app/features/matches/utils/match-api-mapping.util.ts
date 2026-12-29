import type { MatchResponse, MatchPlayerSummary, TeamSummary } from '../models/match.models';
import { MatchGenderCategory, MatchSize, MatchStatus } from '../models/progressive-match.models';
import type { Match, MatchType } from '../models/progressive-match.models';
import { toCanonicalMatchType } from '../models/match-type.mapper';
import { resolveApiMatchRoster } from './match-api-roster.util';
import type { TeamAssignmentSnapshot } from '../services/match-team-assignment-persistence.service';

type Creator = { atletaUuid?: string; nombre?: string };
type CreatorSource = { atletaUuid?: string; alias?: string };
interface MappingContext {
  existing?: Match;
  sessionUser?: Creator;
  persisted?: TeamAssignmentSnapshot;
}

function firstCreatorField(sources: (CreatorSource | undefined)[], field: keyof CreatorSource, fallback: string): string {
  for (const source of sources) {
    const candidate = source?.[field];
    if (candidate != null) return candidate;
  }
  return fallback;
}

function mapCreator(response: MatchResponse, players: MatchPlayerSummary[], context: MappingContext) {
  const captain = players.find(item => item.rol === 'CAPITAN')?.player;
  const sources = [
    response.creador,
    captain,
    { atletaUuid: context.existing?.creatorUuid, alias: context.existing?.creatorName },
    { atletaUuid: context.sessionUser?.atletaUuid, alias: context.sessionUser?.nombre },
  ];
  return {
    creatorUuid: firstCreatorField(sources, 'atletaUuid', 'unknown'),
    creatorName: firstCreatorField(sources, 'alias', 'Organizador'),
  };
}

function mapLocalClub(local?: TeamSummary, away?: TeamSummary) {
  // Field-by-field fallback is intentional for partial API team data.
  return { id: local?.id ?? away?.id ?? 0, name: local?.nombre ?? away?.nombre ?? 'Equipo' };
}

function mapClubs(local: TeamSummary | undefined, away: TeamSummary | undefined, existing?: Match) {
  return {
    team: mapLocalClub(local, away),
    awayTeamName: away?.nombre ?? existing?.awayTeamName,
    awayTeamId: away?.id,
  };
}

function numberOrUndefined(value: number | null | undefined): number | undefined {
  return value == null ? undefined : Number(value);
}

function mapLocation(response: MatchResponse) {
  const latitude = numberOrUndefined(response.latitud);
  const longitude = numberOrUndefined(response.longitud);
  return {
    latitude,
    longitude,
    location: Number.isFinite(latitude) && Number.isFinite(longitude)
      ? `Lat/Lng: ${latitude!.toFixed(6)}, ${longitude!.toFixed(6)}`
      : 'Cancha por definir',
  };
}

function matchCapacity(modality: MatchResponse['modalidad']): number {
  if (modality === 'SIETE_VS_SIETE') return 14;
  if (modality === 'SEIS_VS_SEIS') return 12;
  return 10;
}

function mapRules(response: MatchResponse, resolvedType: MatchType, playerCount: number) {
  const capacity = matchCapacity(response.modalidad);
  return {
    type: resolvedType,
    rotativeGoalkeeper: response.rotativeGoalkeeper ?? false,
    modality: response.modalidad as MatchSize,
    genderCategory: (response.categoriaGenero as MatchGenderCategory) ?? MatchGenderCategory.MIXED,
    invitedCount: playerCount,
    minRequired: capacity,
    maxPlayers: capacity,
  };
}

function mapTiming(response: MatchResponse, status: MatchStatus) {
  return {
    status,
    scheduledAt: response.fechaHoraProgramada,
    startedAt: response.startedAt ?? undefined,
    finalizedAt: response.finalizedAt ?? undefined,
    closePending: !!response.closePending,
    mvpVotingClosedAt: response.mvpVotingClosedAt ?? undefined,
  };
}

function mapResult(response: MatchResponse) {
  return {
    finalScoreLocal: response.finalScoreLocal ?? undefined,
    finalScoreAway: response.finalScoreAway ?? undefined,
    mvpUserUuid: response.mvpUser?.atletaUuid ?? undefined,
    mvpUserAlias: response.mvpUser?.alias ?? undefined,
  };
}

function mapChallenge(response: MatchResponse) {
  return {
    clubChallengeStatus: response.clubChallengeStatus,
    homeLineupReady: response.homeLineupReady,
    awayLineupReady: response.awayLineupReady,
    homeParticipationConfirmed: response.homeParticipationConfirmed,
    awayParticipationConfirmed: response.awayParticipationConfirmed,
  };
}

function mapFormation(response: MatchResponse, snapshot?: TeamAssignmentSnapshot) {
  return {
    homeKitColor: response.homeKitColor ?? undefined,
    awayKitColor: response.awayKitColor ?? undefined,
    homeFormationId: snapshot?.homeFormationId,
    awayFormationId: snapshot?.awayFormationId,
  };
}

/** Normalizes a backend snapshot without writing preferences or changing lifecycle rules. */
export function mapApiMatchSnapshot(response: MatchResponse, context: MappingContext, status: MatchStatus): Match {
  const players = response.players ?? [];
  const local = response.matchTeams?.find(item => item.esLocal)?.team;
  const away = response.matchTeams?.find(item => !item.esLocal)?.team;
  const resolvedType = toCanonicalMatchType(response.matchType, context.existing?.type);
  return {
    id: `match-${response.id}`,
    backendMatchId: response.id,
    ...mapCreator(response, players, context),
    ...mapClubs(local, away, context.existing),
    ...mapLocation(response),
    ...mapRules(response, resolvedType, players.length),
    ...mapTiming(response, status),
    ...mapResult(response),
    ...mapChallenge(response),
    ...mapFormation(response, context.persisted),
    ...resolveApiMatchRoster(players, resolvedType, { localId: local?.id, awayId: away?.id }, context.persisted),
    createdAt: new Date().toISOString(),
  };
}
