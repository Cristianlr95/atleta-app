import { SocialRequestItem } from '../../social/models/social.models';
import { MatchPlayerSummary, MatchResponse } from '../models/match.models';
import { resolveApiTeamSide } from './match-team-side.util';
import { Match, MatchParticipant, PlayerInvitationStatus } from '../models/progressive-match.models';

type PositionMap = Record<string, string>;
type ParticipantIndex = Map<string, MatchParticipant>;

function resolvedPosition(explicit: string | undefined, uuid: string, positions: PositionMap): string {
  return explicit ?? (positions[uuid] ?? 'Sin posicion');
}

function apiPlayerStatus(player: MatchPlayerSummary, response: MatchResponse | null): PlayerInvitationStatus {
  return player.confirmado || (!response?.clubChallengeStatus && player.rol === 'CAPITAN')
    ? PlayerInvitationStatus.ACCEPTED
    : PlayerInvitationStatus.PENDING;
}

function rosterClubIds(response: MatchResponse | null) {
  const teams = response?.matchTeams ?? [];
  return {
    home: teams.find(team => team.esLocal)?.team?.id,
    away: teams.find(team => !team.esLocal)?.team?.id,
  };
}

function presentationSide(player: MatchPlayerSummary, match: Match, clubs: ReturnType<typeof rosterClubIds>) {
  const side = resolveApiTeamSide(player, match.type, clubs.home, clubs.away);
  return side === 'LOCAL' ? 'HOME' : side === 'VISITA' ? 'AWAY' : undefined;
}

function fromApiPlayer(uuid: string, player: MatchPlayerSummary, response: MatchResponse | null,
  match: Match, clubs: ReturnType<typeof rosterClubIds>, positions: PositionMap): MatchParticipant {
  return {
    userId: uuid,
    name: player.player?.alias ?? 'Jugador',
    status: apiPlayerStatus(player, response),
    gender: player.player?.genero,
    position: resolvedPosition(player.position?.nombre, uuid, positions),
    teamSide: presentationSide(player, match, clubs),
  };
}

function collectApiParticipants(match: Match, response: MatchResponse | null, positions: PositionMap): ParticipantIndex {
  const participants: ParticipantIndex = new Map();
  const clubs = rosterClubIds(response);
  for (const player of response?.players ?? []) {
    const uuid = player.player?.atletaUuid;
    if (!uuid || participants.has(uuid)) continue;
    participants.set(uuid, fromApiPlayer(uuid, player, response, match, clubs, positions));
  }
  return participants;
}

function mergeStatus(existing: PlayerInvitationStatus | undefined, incoming: PlayerInvitationStatus): PlayerInvitationStatus {
  if (existing === PlayerInvitationStatus.ACCEPTED || incoming === PlayerInvitationStatus.ACCEPTED) {
    return PlayerInvitationStatus.ACCEPTED;
  }
  if (incoming === PlayerInvitationStatus.WAITLIST || incoming === PlayerInvitationStatus.DECLINED) return incoming;
  return existing ?? PlayerInvitationStatus.PENDING;
}

function mergeInvitation(invite: SocialRequestItem, existing: MatchParticipant | undefined,
  positions: PositionMap): MatchParticipant {
  return {
    userId: invite.targetUuid,
    name: invite.targetAlias || existing?.name || 'Jugador',
    status: mergeStatus(existing?.status, mapInviteStatus(invite.status)),
    gender: existing?.gender,
    position: resolvedPosition(existing?.position, invite.targetUuid, positions),
    teamSide: existing?.teamSide,
  };
}

function addInvitations(participants: ParticipantIndex, invites: SocialRequestItem[], positions: PositionMap): void {
  for (const invite of invites) {
    // The index begins with all API participants and never removes them;
    // later invitations reconcile against the most recent merged record.
    participants.set(invite.targetUuid, mergeInvitation(invite, participants.get(invite.targetUuid), positions));
  }
}

function creatorParticipant(match: Match, positions: PositionMap): MatchParticipant {
  const creatorPlayer = [...(match.homePlayers ?? []), ...(match.awayPlayers ?? [])].find(
    player => player.uuid === match.creatorUuid,
  );
  return {
    userId: match.creatorUuid,
    name: match.creatorName || 'Creador',
    status: PlayerInvitationStatus.ACCEPTED,
    gender: creatorPlayer?.gender,
    position: positions[match.creatorUuid] ?? 'Creador',
  };
}

function addCreator(participants: ParticipantIndex, match: Match, positions: PositionMap): void {
  if (match.creatorUuid && !participants.has(match.creatorUuid)) {
    participants.set(match.creatorUuid, creatorParticipant(match, positions));
  }
}

export function buildUnifiedMatchParticipants(
  match: Match,
  response: MatchResponse | null,
  invites: SocialRequestItem[],
  positions: PositionMap,
): MatchParticipant[] {
  const participants = collectApiParticipants(match, response, positions);
  addInvitations(participants, invites, positions);
  addCreator(participants, match, positions);
  return applyTeamPresentation(match, Array.from(participants.values()));
}

function mapInviteStatus(status: SocialRequestItem['status']): PlayerInvitationStatus {
  if (status === 'ACEPTADA') {
    return PlayerInvitationStatus.ACCEPTED;
  }
  if (status === 'LISTA_ESPERA') {
    return PlayerInvitationStatus.WAITLIST;
  }
  if (status === 'RECHAZADA') {
    return PlayerInvitationStatus.DECLINED;
  }
  return PlayerInvitationStatus.PENDING;
}

function applyTeamPresentation(match: Match, participants: MatchParticipant[]): MatchParticipant[] {
  const homeSet = new Set(match.homePlayers.map((item) => item.uuid));
  const awaySet = new Set(match.awayPlayers.map((item) => item.uuid));

  return participants.map((item) => {
    if (item.teamSide === "HOME" || (item.teamSide == null && homeSet.has(item.userId))) {
      return { ...item, teamSide: 'HOME', kitColor: match.homeKitColor };
    }
    if (item.teamSide === "AWAY" || (item.teamSide == null && awaySet.has(item.userId))) {
      return { ...item, teamSide: 'AWAY', kitColor: match.awayKitColor };
    }
    return item;
  });
}
