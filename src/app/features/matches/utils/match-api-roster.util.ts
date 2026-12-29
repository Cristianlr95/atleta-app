import type { MatchPlayerSummary } from '../models/match.models';
import type { MatchType, Player } from '../models/progressive-match.models';
import { hasDistinctExternalTeams, resolveApiTeamSide } from './match-team-side.util';

type Side = 'LOCAL' | 'VISITA';
type TeamIds = { localId?: number; awayId?: number };
interface SavedRoster {
  homeIds: readonly string[];
  awayIds: readonly string[];
}
interface MatchRoster {
  homePlayers: Player[];
  awayPlayers: Player[];
}

function toPlayer(item: MatchPlayerSummary, teamId: number | undefined): Player {
  return {
    uuid: item.player?.atletaUuid ?? `player-${item.id}`,
    name: item.player?.alias ?? 'Jugador',
    gender: item.player?.genero,
    position: item.position?.nombre ?? 'Sin posicion',
    role: item.rol ?? 'JUGADOR',
    teamId,
  };
}

function uniquePlayers(players: Player[]): Player[] {
  const seen = new Set<string>();
  return players.filter(player => {
    if (seen.has(player.uuid)) return false;
    seen.add(player.uuid);
    return true;
  });
}

function initialSide(
  players: MatchPlayerSummary[],
  side: Side,
  teamId: number | undefined,
  backendSide: (player: MatchPlayerSummary) => Side | undefined,
  hasBackendSides: boolean,
): Player[] {
  const matches = hasBackendSides
    ? players.filter(player => backendSide(player) === side)
    : players.filter(player => player.team?.id === teamId);
  return uniquePlayers(matches.map(player => toPlayer(player, player.team?.id)));
}

/** Persisted formation snapshots use the explicit session side before membership fallback. */
function savedTeamId(player: MatchPlayerSummary, teams: TeamIds): number | undefined {
  const membershipId = player.team?.id;
  const candidates: (number | undefined)[] = [];
  switch (player.teamSide) {
    case 'VISITA':
      candidates.push(teams.awayId, membershipId, teams.localId);
      break;
    case 'LOCAL':
      candidates.push(teams.localId, membershipId, teams.awayId);
      break;
    default:
      candidates.push(membershipId, teams.localId, teams.awayId);
  }
  return candidates.find(id => id != null);
}

function playersByUuid(players: MatchPlayerSummary[], teams: TeamIds): Map<string, Player> {
  return new Map(players.map(item => {
    const player = toPlayer(item, savedTeamId(item, teams));
    return [player.uuid, player];
  }));
}

function lookupSaved(ids: readonly string[], players: Map<string, Player>): Player[] {
  return ids.map(id => players.get(id)).filter((player): player is Player => Boolean(player));
}

function orderBySnapshot(players: Player[], ids: readonly string[]): Player[] {
  const order = new Map(ids.map((id, index) => [id, index]));
  return [...players].sort((a, b) =>
    (order.get(a.uuid) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.uuid) ?? Number.MAX_SAFE_INTEGER),
  );
}

function missingFromBackend(players: Player[], knownIds: Set<string>, teamId: number | undefined): Player[] {
  return players.filter(player => !knownIds.has(player.uuid))
    .map(player => ({ ...player, teamId: teamId ?? player.teamId }));
}

function orderedBackendRoster(backend: MatchRoster, saved: SavedRoster): MatchRoster {
  return {
    homePlayers: orderBySnapshot(backend.homePlayers, saved.homeIds),
    awayPlayers: orderBySnapshot(backend.awayPlayers, saved.awayIds),
  };
}

function appendLegacyAssignments(ordered: MatchRoster, saved: MatchRoster, teams: TeamIds): MatchRoster {
  const knownIds = new Set([...ordered.homePlayers, ...ordered.awayPlayers].map(player => player.uuid));
  return {
    homePlayers: [...ordered.homePlayers, ...missingFromBackend(saved.homePlayers, knownIds, teams.localId)],
    awayPlayers: [...ordered.awayPlayers, ...missingFromBackend(saved.awayPlayers, knownIds, teams.awayId)],
  };
}

function reconcile(
  backend: MatchRoster, saved: MatchRoster, snapshot: SavedRoster,
  hasBackendSides: boolean, external: boolean, teams: TeamIds,
): MatchRoster {
  if (!saved.homePlayers.length && !saved.awayPlayers.length) return backend;
  if (!hasBackendSides) return external ? backend : saved;

  const ordered = orderedBackendRoster(backend, snapshot);
  // External teams always respect backend membership, even if a saved lineup disagrees.
  return external ? ordered : appendLegacyAssignments(ordered, saved, teams);
}

/** Backend membership is authoritative for interclub matches; legacy/internal matches retain saved lineups. */
export function resolveApiMatchRoster(
  players: MatchPlayerSummary[],
  type: MatchType,
  teams: TeamIds,
  snapshot?: SavedRoster,
): MatchRoster {
  const external = hasDistinctExternalTeams(type, teams.localId, teams.awayId);
  const sideOf = (item: MatchPlayerSummary) => resolveApiTeamSide(item, type, teams.localId, teams.awayId);
  const hasBackendSides = players.some(item => sideOf(item) != null);
  const backend = {
    homePlayers: initialSide(players, 'LOCAL', teams.localId, sideOf, hasBackendSides),
    awayPlayers: initialSide(players, 'VISITA', teams.awayId, sideOf, hasBackendSides),
  };
  if (!snapshot) return backend;

  const index = playersByUuid(players, teams);
  const saved = {
    homePlayers: lookupSaved(snapshot.homeIds, index),
    awayPlayers: lookupSaved(snapshot.awayIds, index),
  };
  return reconcile(backend, saved, snapshot, hasBackendSides, external, teams);
}
