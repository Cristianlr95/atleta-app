import type { MatchHistoryViewItem } from '../services/match-history.service';
import type { MatchMvpResponse } from './match-mvp.models';
import { MatchDisplayStatus, PlayerMatchHistoryItem, verifiedMatchId } from './match.models';
import { confirmedPlayerUuids, requiredConfirmedPlayers } from './match-roster';
import { toCanonicalMatchType } from './match-type.mapper';
import { Invitation, PlayerInvitationStatus } from './progressive-match.models';

export type MatchAgendaGroup = 'live' | 'attention' | 'upcoming' | 'history';
export type MatchAgendaSportStatus = MatchDisplayStatus | 'UNKNOWN';
export type MatchAgendaRole = 'CREATOR' | 'CAPTAIN' | 'COACH' | 'PLAYER' | 'INVITEE' | 'UNKNOWN';
export type MatchAgendaParticipation = 'CONFIRMED' | 'UNCONFIRMED' | 'PENDING' | 'WAITLIST' | 'DECLINED' | 'ACCEPTED' | 'UNKNOWN';
export type MatchAgendaAction =
  | { kind: 'OPEN_DETAIL' | 'RESPOND' | 'CLOSE' | 'OPEN_MVP'; matchId: number }
  | { kind: 'OPEN_INVITATIONS' | 'NONE' };

export type MatchAgendaPlayerOvr = number | 'ERROR' | null;

export interface MatchAgendaItem {
  key: string;
  backendId: number | null;
  group: MatchAgendaGroup;
  sportStatus: MatchAgendaSportStatus;
  participation: MatchAgendaParticipation;
  role: MatchAgendaRole;
  action: MatchAgendaAction;
  invitationIds: readonly string[];
  matchType: ReturnType<typeof toCanonicalMatchType> | null;
  modality: PlayerMatchHistoryItem['modalidad'] | null;
  scheduledAtEpoch: number | null;
  startedAtEpoch: number | null;
  finalizedAtEpoch: number | null;
  closeDeadlineEpoch: number | null;
  teams: readonly string[];
  confirmedCount: number | null;
  requiredCount: number | null;
  mvp: { state: 'UNKNOWN' | 'OPEN' | 'CLOSED'; closesAtEpoch: number | null; myVote: string | null };
  ovr: { state: 'NOT_APPLICABLE' | 'LOADING' | 'UNAVAILABLE' | 'ERROR' | 'PARTIAL' | 'READY'; value: number | null };
  history: MatchHistoryViewItem | null;
}

export type MatchAgendaSourceState = 'loading' | 'error' | 'partial' | 'empty' | 'ready';
export type MatchAgendaGroups = Readonly<Record<MatchAgendaGroup, readonly MatchAgendaItem[]>>;
export interface MatchAgendaViewModel {
  groups: MatchAgendaGroups;
  sources: Readonly<Record<'agenda' | 'invitations' | 'history', MatchAgendaSourceState>>;
}

export interface MatchAgendaInput {
  matches: readonly PlayerMatchHistoryItem[];
  invitations: readonly Invitation[];
  history: readonly MatchHistoryViewItem[];
  mvp: ReadonlyMap<number, MatchMvpResponse | null>;
  ovr: ReadonlyMap<string, MatchAgendaPlayerOvr>;
  viewerUuid: string;
  now: number;
}

const HOUR = 3_600_000;

function timestamp(raw: string | null | undefined): number | null {
  const value = raw && /^\d{4}-\d{2}-\d{2}T/.test(raw) ? Date.parse(raw) : NaN;
  return Number.isFinite(value) ? value : null;
}

export function mayHaveActiveMvp(match: PlayerMatchHistoryItem, viewerUuid: string, now: number): boolean {
  const finalizedAt = timestamp(match.finalizedAt);
  return match.estado === 'FINALIZADO' && finalizedAt !== null && !match.mvpUser?.atletaUuid &&
    (timestamp(match.mvpVotingClosedAt) ?? finalizedAt + 3 * HOUR) > now &&
    (match.players == null || confirmedPlayerUuids(match).has(viewerUuid));
}

export function buildMatchAgenda(input: MatchAgendaInput): MatchAgendaGroups {
  const groups: Record<MatchAgendaGroup, MatchAgendaItem[]> = { live: [], attention: [], upcoming: [], history: [] };
  const entries = new Map<string, { match: PlayerMatchHistoryItem | null; invites: Invitation[] }>();
  const historyById = new Map(input.history.map(item => [item.id, item]));

  for (const match of input.matches) {
    if (verifiedMatchId(match.id)) {
      entries.set('match:' + match.id, { match, invites: [] });
    }
  }

  for (const invite of input.invitations) {
    if (invite.targetUuid !== input.viewerUuid) {
      continue;
    }
    const key = verifiedMatchId(invite.backendMatchId)
      ? 'match:' + invite.backendMatchId
      : 'invite:' + (invite.backendInviteId ?? invite.id);
    const entry = entries.get(key) ?? { match: null, invites: [] };
    entry.invites.push(invite);
    entries.set(key, entry);
  }

  for (const [key, { match, invites }] of entries) {
    const item = toAgendaItem(key, match, invites, historyById, input);
    groups[item.group].push(item);
  }

  for (const group of Object.keys(groups) as MatchAgendaGroup[]) {
    groups[group].sort((left, right) => compareItems(left, right, group));
  }
  return groups;
}

function toAgendaItem(
  key: string,
  match: PlayerMatchHistoryItem | null,
  invites: Invitation[],
  historyById: ReadonlyMap<number, MatchHistoryViewItem>,
  input: MatchAgendaInput,
): MatchAgendaItem {
  const pending = (invite: Invitation) =>
    invite.status === PlayerInvitationStatus.PENDING || invite.status === PlayerInvitationStatus.INVITED;
  const invite = [...invites].sort((a, b) =>
    (timestamp(b.respondedAt) ?? timestamp(b.createdAt) ?? 0) - (timestamp(a.respondedAt) ?? timestamp(a.createdAt) ?? 0) ||
    Number(pending(a)) - Number(pending(b)) ||
    a.id.localeCompare(b.id),
  )[0];
  const backendId = match?.id ?? (verifiedMatchId(invite?.backendMatchId) ? invite.backendMatchId : null);
  const scheduledAtEpoch = timestamp(match?.fechaHoraProgramada);
  const startedAtEpoch = timestamp(match?.startedAt);
  const finalizedAtEpoch = timestamp(match?.finalizedAt);
  const confirmed = match ? confirmedPlayerUuids(match) : null;
  const requiredCount = match ? requiredConfirmedPlayers(match.modalidad) : null;
  const sportStatus = resolveSportStatus(match, confirmed, requiredCount);
  const roster = match?.players?.filter(player => player.player?.atletaUuid === input.viewerUuid) ?? [];
  const creator = match?.creador?.atletaUuid === input.viewerUuid;
  const role = creator ? 'CREATOR'
    : roster.some(player => player.rol === 'CAPITAN') ? 'CAPTAIN'
      : roster.some(player => player.rol === 'DT') ? 'COACH'
        : roster.length ? 'PLAYER' : invite ? 'INVITEE' : 'UNKNOWN';
  const participation = resolveParticipation(confirmed?.has(input.viewerUuid) === true, invite?.status, roster.length > 0);
  const closeDeadlineEpoch = sportStatus === 'CLOSE_PENDING' && startedAtEpoch !== null ? startedAtEpoch + 3 * HOUR : null;
  const mvpResponse = backendId === null ? null : input.mvp.get(backendId);
  const closesAtEpoch = timestamp(mvpResponse?.closesAt) ?? timestamp(match?.mvpVotingClosedAt);
  const closed = !!match?.mvpUser?.atletaUuid || mvpResponse?.open === false ||
    (closesAtEpoch !== null && closesAtEpoch <= input.now);
  const mvpOpen = sportStatus === 'FINISHED' && !closed && closesAtEpoch !== null &&
    mvpResponse?.matchId === backendId && mvpResponse?.open === true;
  const mayVote = mvpOpen && mvpResponse.candidates?.some(candidate => candidate.userId === input.viewerUuid) === true;

  let action: MatchAgendaAction = backendId === null ? { kind: 'NONE' } : { kind: 'OPEN_DETAIL', matchId: backendId };
  if (backendId !== null && mayVote) {
    action = { kind: 'OPEN_MVP', matchId: backendId };
  } else if (backendId !== null && closeDeadlineEpoch !== null && role === 'CREATOR' &&
      input.now >= closeDeadlineEpoch - 2 * HOUR && input.now <= closeDeadlineEpoch &&
      (!match?.clubChallengeStatus || (match.homeParticipationConfirmed && match.awayParticipationConfirmed))) {
    action = { kind: 'CLOSE', matchId: backendId };
  } else if (participation === 'PENDING' && role !== 'CREATOR' && verifiedMatchId(invite?.backendInviteId)) {
    if (backendId !== null && (sportStatus === 'CREATED' || sportStatus === 'CONFIRMED')) {
      action = { kind: 'RESPOND', matchId: backendId };
    } else if (backendId === null) {
      action = { kind: 'OPEN_INVITATIONS' };
    }
  }

  const group = resolveGroup(sportStatus, participation, scheduledAtEpoch, action.kind, input.now);
  const teams = [...new Set((match?.matchTeams ?? [])
    .map(team => team.team?.nombre)
    .filter((name): name is string => !!name))];
  if (teams.length === 0) {
    const rosterTeam = match?.players?.find(player => !!player.team?.nombre)?.team?.nombre;
    if (rosterTeam) {
      teams.push(rosterTeam);
    }
  }

  return {
    key, backendId, group, sportStatus, participation, role, action,
    invitationIds: [...new Set(invites.map(item => item.id))].sort(),
    matchType: match ? toCanonicalMatchType(match.matchType) : null,
    modality: match?.modalidad ?? null,
    scheduledAtEpoch, startedAtEpoch, finalizedAtEpoch, closeDeadlineEpoch, teams,
    confirmedCount: match?.players == null ? null : confirmed?.size ?? null,
    requiredCount,
    mvp: { state: mvpOpen ? 'OPEN' : closed ? 'CLOSED' : 'UNKNOWN', closesAtEpoch, myVote: mvpResponse?.myVote ?? null },
    ovr: sportStatus === 'CONFIRMED' && group !== 'history' && confirmed
      ? squadOvr(confirmed, input.ovr)
      : { state: 'NOT_APPLICABLE', value: null },
    history: backendId === null ? null : historyById.get(backendId) ?? null,
  };
}

function resolveSportStatus(
  match: PlayerMatchHistoryItem | null, confirmed: ReadonlySet<string> | null, required: number | null,
): MatchAgendaSportStatus {
  switch (match?.estado) {
    case 'FINALIZADO': return 'FINISHED';
    case 'INVALIDO': return 'INVALID';
    case 'INICIADO': return match.closePending ? 'CLOSE_PENDING' : 'LIVE';
    case 'CREADO': return match.clubChallengeStatus ? (match.clubChallengeStatus === 'ACCEPTED' && match.homeLineupReady && match.awayLineupReady ? 'CONFIRMED' : 'CREATED') : confirmed && required !== null && confirmed.size >= required ? 'CONFIRMED' : 'CREATED';
    default: return 'UNKNOWN';
  }
}

function resolveParticipation(
  confirmed: boolean, status: PlayerInvitationStatus | undefined, inRoster: boolean,
): MatchAgendaParticipation {
  if (confirmed) {
    return 'CONFIRMED';
  }
  switch (status) {
    case PlayerInvitationStatus.INVITED:
    case PlayerInvitationStatus.PENDING: return 'PENDING';
    case PlayerInvitationStatus.ACCEPTED: return 'ACCEPTED';
    case PlayerInvitationStatus.WAITLIST: return 'WAITLIST';
    case PlayerInvitationStatus.DECLINED: return 'DECLINED';
    default: return inRoster ? 'UNCONFIRMED' : 'UNKNOWN';
  }
}

function resolveGroup(
  status: MatchAgendaSportStatus,
  participation: MatchAgendaParticipation,
  schedule: number | null,
  action: MatchAgendaAction['kind'],
  now: number,
): MatchAgendaGroup {
  if (status === 'LIVE') {
    return 'live';
  }
  if (status === 'CLOSE_PENDING' || action === 'OPEN_MVP') {
    return 'attention';
  }
  if (status === 'INVALID' || status === 'FINISHED') {
    return 'history';
  }
  if (participation === 'PENDING') {
    return 'attention';
  }
  if (participation === 'DECLINED' || (schedule !== null && schedule < now)) {
    return 'history';
  }
  return 'upcoming';
}

function squadOvr(uuids: ReadonlySet<string>, ratings: ReadonlyMap<string, MatchAgendaPlayerOvr>): MatchAgendaItem['ovr'] {
  const values = [...uuids].map(uuid => ratings.get(uuid));
  if (values.includes(undefined)) {
    return { state: 'LOADING', value: null };
  }
  const known = values.filter((score): score is number => score != null && Number.isFinite(score));
  if (known.length === 0) {
    return { state: values.includes('ERROR') ? 'ERROR' : 'UNAVAILABLE', value: null };
  }
  return {
    state: known.length === values.length ? 'READY' : 'PARTIAL',
    value: Math.round(known.reduce((sum, value) => sum + value, 0) / known.length),
  };
}

function compareItems(a: MatchAgendaItem, b: MatchAgendaItem, group: MatchAgendaGroup): number {
  const time = (item: MatchAgendaItem) => {
    switch (group) {
      case 'live': return item.startedAtEpoch ?? item.scheduledAtEpoch ?? Infinity;
      case 'attention': return item.closeDeadlineEpoch ?? item.mvp.closesAtEpoch ?? item.scheduledAtEpoch ?? Infinity;
      case 'upcoming': return item.scheduledAtEpoch ?? Infinity;
      case 'history': return -(item.finalizedAtEpoch ?? item.scheduledAtEpoch ?? -Infinity);
    }
  };
  return time(a) - time(b) || (a.backendId ?? Infinity) - (b.backendId ?? Infinity) || a.key.localeCompare(b.key);
}
