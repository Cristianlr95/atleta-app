import type { MatchHistoryViewItem } from '../services/match-history.service';
import type { MatchMvpResponse } from './match-mvp.models';
import { MatchDisplayStatus, MatchPlayerSummary, PlayerMatchHistoryItem, verifiedMatchId } from './match.models';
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

function isPendingInvite(invite: Invitation): boolean {
  return invite.status === PlayerInvitationStatus.PENDING || invite.status === PlayerInvitationStatus.INVITED;
}

function invitationEpoch(invite: Invitation): number {
  return timestamp(invite.respondedAt) ?? timestamp(invite.createdAt) ?? 0;
}

/** Newest request wins; a resolved request wins a same-time tie before the ID. */
function latestInvitation(invites: readonly Invitation[]): Invitation | undefined {
  return [...invites].sort((a, b) =>
    invitationEpoch(b) - invitationEpoch(a) ||
    Number(isPendingInvite(a)) - Number(isPendingInvite(b)) ||
    a.id.localeCompare(b.id),
  )[0];
}

function resolveBackendId(match: PlayerMatchHistoryItem | null, invite?: Invitation): number | null {
  return match?.id ?? (verifiedMatchId(invite?.backendMatchId) ? invite.backendMatchId : null);
}

function matchTimes(match: PlayerMatchHistoryItem | null) {
  return {
    scheduledAtEpoch: timestamp(match?.fechaHoraProgramada),
    startedAtEpoch: timestamp(match?.startedAt),
    finalizedAtEpoch: timestamp(match?.finalizedAt),
  };
}

function rosterFacts(match: PlayerMatchHistoryItem | null) {
  const confirmed = match ? confirmedPlayerUuids(match) : null;
  const requiredCount = match ? requiredConfirmedPlayers(match.modalidad) : null;
  return { confirmed, requiredCount, sportStatus: resolveSportStatus(match, confirmed, requiredCount) };
}

function viewerRoster(match: PlayerMatchHistoryItem | null, viewerUuid: string): MatchPlayerSummary[] {
  return match?.players?.filter(player => player.player?.atletaUuid === viewerUuid) ?? [];
}

function viewerRole(creator: boolean, roster: MatchPlayerSummary[], invite?: Invitation): MatchAgendaRole {
  if (creator) return 'CREATOR';
  if (roster.some(player => player.rol === 'CAPITAN')) return 'CAPTAIN';
  if (roster.some(player => player.rol === 'DT')) return 'COACH';
  if (roster.length) return 'PLAYER';
  return invite ? 'INVITEE' : 'UNKNOWN';
}

function viewerFacts(match: PlayerMatchHistoryItem | null, confirmed: ReadonlySet<string> | null,
  viewerUuid: string, invite?: Invitation) {
  const roster = viewerRoster(match, viewerUuid);
  return {
    role: viewerRole(match?.creador?.atletaUuid === viewerUuid, roster, invite),
    participation: resolveParticipation(confirmed?.has(viewerUuid) === true, invite?.status, roster.length > 0),
  };
}

function closureDeadline(status: MatchAgendaSportStatus, startedAtEpoch: number | null): number | null {
  return status === 'CLOSE_PENDING' && startedAtEpoch !== null ? startedAtEpoch + 3 * HOUR : null;
}

function votingClosed(match: PlayerMatchHistoryItem | null, response: MatchMvpResponse | null | undefined,
  closesAtEpoch: number | null, now: number): boolean {
  return !!match?.mvpUser?.atletaUuid || response?.open === false ||
    (closesAtEpoch !== null && closesAtEpoch <= now);
}

function votingOpen(status: MatchAgendaSportStatus, closed: boolean, closesAtEpoch: number | null,
  response: MatchMvpResponse | null | undefined, backendId: number | null): boolean {
  return status === 'FINISHED' && !closed && closesAtEpoch !== null &&
    response?.matchId === backendId && response?.open === true;
}

function mvpDeadline(match: PlayerMatchHistoryItem | null, response: MatchMvpResponse | null | undefined): number | null {
  return timestamp(response?.closesAt) ?? timestamp(match?.mvpVotingClosedAt);
}

function mvpDisplay(open: boolean, closed: boolean, closesAtEpoch: number | null,
  response: MatchMvpResponse | null | undefined): MatchAgendaItem['mvp'] {
  return { state: open ? 'OPEN' : closed ? 'CLOSED' : 'UNKNOWN', closesAtEpoch, myVote: response?.myVote ?? null };
}

function canVoteForMvp(open: boolean, response: MatchMvpResponse | null | undefined, viewerUuid: string): boolean {
  return open && response?.candidates?.some(candidate => candidate.userId === viewerUuid) === true;
}

function resolveMvpInfo(match: PlayerMatchHistoryItem | null, backendId: number | null,
  sportStatus: MatchAgendaSportStatus, input: MatchAgendaInput): {
    mvp: MatchAgendaItem['mvp']; mayVote: boolean;
  } {
  const response = backendId === null ? null : input.mvp.get(backendId);
  const closesAtEpoch = mvpDeadline(match, response);
  const closed = votingClosed(match, response, closesAtEpoch, input.now);
  const open = votingOpen(sportStatus, closed, closesAtEpoch, response, backendId);
  return {
    mvp: mvpDisplay(open, closed, closesAtEpoch, response),
    mayVote: canVoteForMvp(open, response, input.viewerUuid),
  };
}

function clubClosureAllowed(match: PlayerMatchHistoryItem | null): boolean {
  return !match?.clubChallengeStatus || Boolean(match.homeParticipationConfirmed && match.awayParticipationConfirmed);
}

function withinClosureWindow(deadline: number | null, role: MatchAgendaRole, now: number): boolean {
  return deadline !== null && role === 'CREATOR' && now >= deadline - 2 * HOUR && now <= deadline;
}

function invitationAction(backendId: number | null, status: MatchAgendaSportStatus,
  viewer: { participation: MatchAgendaParticipation; role: MatchAgendaRole }, invite?: Invitation): MatchAgendaAction | null {
  if (viewer.participation !== 'PENDING' || viewer.role === 'CREATOR' || !verifiedMatchId(invite?.backendInviteId)) {
    return null;
  }
  if (backendId === null) return { kind: 'OPEN_INVITATIONS' };
  return status === 'CREATED' || status === 'CONFIRMED' ? { kind: 'RESPOND', matchId: backendId } : null;
}

function resolveAgendaAction(match: PlayerMatchHistoryItem | null, backendId: number | null,
  status: MatchAgendaSportStatus, deadline: number | null, mayVote: boolean, now: number,
  viewer: { role: MatchAgendaRole; participation: MatchAgendaParticipation }, invite?: Invitation): MatchAgendaAction {
  if (backendId !== null && mayVote) return { kind: 'OPEN_MVP', matchId: backendId };
  if (backendId !== null && withinClosureWindow(deadline, viewer.role, now) && clubClosureAllowed(match)) {
    return { kind: 'CLOSE', matchId: backendId };
  }
  const invitation = invitationAction(backendId, status, viewer, invite);
  if (invitation) return invitation;
  return backendId === null ? { kind: 'NONE' } : { kind: 'OPEN_DETAIL', matchId: backendId };
}

function declaredTeams(match: PlayerMatchHistoryItem | null): string[] {
  return [...new Set((match?.matchTeams ?? [])
    .map(team => team.team?.nombre)
    .filter((name): name is string => !!name))];
}

function resolveTeamNames(match: PlayerMatchHistoryItem | null): string[] {
  const teams = declaredTeams(match);
  if (teams.length > 0) return teams;
  const rosterTeam = match?.players?.find(player => !!player.team?.nombre)?.team?.nombre;
  return rosterTeam ? [rosterTeam] : [];
}

function agendaOvr(status: MatchAgendaSportStatus, group: MatchAgendaGroup, confirmed: ReadonlySet<string> | null,
  ratings: ReadonlyMap<string, MatchAgendaPlayerOvr>): MatchAgendaItem['ovr'] {
  return status === 'CONFIRMED' && group !== 'history' && confirmed
    ? squadOvr(confirmed, ratings)
    : { state: 'NOT_APPLICABLE', value: null };
}

function agendaMatchDetails(match: PlayerMatchHistoryItem | null, confirmed: ReadonlySet<string> | null) {
  return {
    matchType: match ? toCanonicalMatchType(match.matchType) : null,
    modality: match?.modalidad ?? null,
    teams: resolveTeamNames(match),
    confirmedCount: match?.players == null ? null : confirmed?.size ?? null,
  };
}

function toAgendaItem(
  key: string,
  match: PlayerMatchHistoryItem | null,
  invites: Invitation[],
  historyById: ReadonlyMap<number, MatchHistoryViewItem>,
  input: MatchAgendaInput,
): MatchAgendaItem {
  const invite = latestInvitation(invites);
  const backendId = resolveBackendId(match, invite);
  const times = matchTimes(match);
  const { confirmed, requiredCount, sportStatus } = rosterFacts(match);
  const viewer = viewerFacts(match, confirmed, input.viewerUuid, invite);
  const closeDeadlineEpoch = closureDeadline(sportStatus, times.startedAtEpoch);
  const { mvp, mayVote } = resolveMvpInfo(match, backendId, sportStatus, input);
  const action = resolveAgendaAction(match, backendId, sportStatus, closeDeadlineEpoch, mayVote, input.now, viewer, invite);
  const group = resolveGroup(sportStatus, viewer.participation, times.scheduledAtEpoch, action.kind, input.now);

  return {
    key, backendId, group, sportStatus, ...viewer, action,
    invitationIds: [...new Set(invites.map(item => item.id))].sort(),
    ...agendaMatchDetails(match, confirmed), ...times, closeDeadlineEpoch, requiredCount, mvp,
    ovr: agendaOvr(sportStatus, group, confirmed, input.ovr),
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
    case 'CREADO': return resolveCreatedStatus(match, confirmed, required);
    default: return 'UNKNOWN';
  }
}

function resolveCreatedStatus(match: PlayerMatchHistoryItem, confirmed: ReadonlySet<string> | null,
  required: number | null): 'CREATED' | 'CONFIRMED' {
  if (match.clubChallengeStatus) {
    return match.clubChallengeStatus === 'ACCEPTED' && match.homeLineupReady && match.awayLineupReady
      ? 'CONFIRMED' : 'CREATED';
  }
  return confirmed && required !== null && confirmed.size >= required ? 'CONFIRMED' : 'CREATED';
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
