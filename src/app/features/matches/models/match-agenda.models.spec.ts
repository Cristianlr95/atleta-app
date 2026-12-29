import { buildMatchAgenda, MatchAgendaInput } from './match-agenda.models';
import { PlayerMatchHistoryItem } from './match.models';
import { Invitation, PlayerInvitationStatus } from './progressive-match.models';

const now = Date.parse('2026-12-02T15:00:00Z');
const hour = 3_600_000;
const at = (hours: number) => new Date(now + hours * hour).toISOString();
const viewer = { atletaUuid: 'me', alias: 'Yo' };

function match(id: number, overrides: Partial<PlayerMatchHistoryItem> = {}): PlayerMatchHistoryItem {
  return {
    id, modalidad: 'CINCO_VS_CINCO', estado: 'CREADO', fechaHoraProgramada: at(1), ...overrides,
  };
}

function invite(id: number, backendMatchId?: number, status = PlayerInvitationStatus.PENDING): Invitation {
  return {
    id: 'invite-' + id, backendInviteId: id, matchId: 'match-0',
    backendMatchId, status, targetUuid: viewer.atletaUuid, targetName: viewer.alias, createdAt: at(-1),
  };
}

function agenda(input: Partial<MatchAgendaInput>) {
  return buildMatchAgenda({
    matches: [], invitations: [], history: [], mvp: new Map(), ovr: new Map(),
    viewerUuid: viewer.atletaUuid, now, ...input,
  });
}

describe('Match agenda model', () => {
  it('uses one group per verified id and keeps separate unlinked invitations', () => {
    const groups = agenda({
      matches: [match(2), match(2), match(1, { estado: 'INICIADO', startedAt: at(-0.5) }), match(3, { estado: 'INVALIDO' })],
      invitations: [invite(7, 2), invite(8, 2), invite(9), invite(10, 0), invite(11, 1), invite(12, 3)],
    });
    expect(groups.live.map(item => item.backendId)).toEqual([1]);
    expect(groups.live[0].action.kind).toBe('OPEN_DETAIL');
    expect(groups.attention.map(item => item.backendId)).toEqual([2, null, null]);
    expect(groups.attention.map(item => item.action.kind)).toEqual(['RESPOND', 'OPEN_INVITATIONS', 'OPEN_INVITATIONS']);
    expect(groups.attention[0].invitationIds).toEqual(['invite-7', 'invite-8']);
    expect(groups.upcoming).toEqual([]);
    expect(groups.history.map(item => item.backendId)).toEqual([3]);
  });

  it('keeps pending closures visible without giving captains or unknown timestamps a close CTA', () => {
    const roster = [{ id: 7, player: viewer, rol: 'CAPITAN' as const, confirmado: false }];
    const pending = { estado: 'INICIADO', closePending: true } as const;
    const groups = agenda({ matches: [
      match(1, { ...pending, startedAt: at(-2), creador: viewer }),
      match(2, { ...pending, startedAt: at(-2), players: roster }),
      match(3, { ...pending, creador: viewer, startedAt: '0' }),
      match(4, { ...pending, creador: viewer, startedAt: at(-4) }),
    ] });
    expect(groups.live).toEqual([]);
    expect(groups.attention.find(item => item.backendId === 1)?.action.kind).toBe('CLOSE');
    expect(groups.attention.find(item => item.backendId === 2)).toEqual(jasmine.objectContaining({
      role: 'CAPTAIN', participation: 'UNCONFIRMED', action: jasmine.objectContaining({ kind: 'OPEN_DETAIL' }),
    }));
    expect(groups.attention.find(item => item.backendId === 3)?.action.kind).toBe('OPEN_DETAIL');
    expect(groups.attention.find(item => item.backendId === 4)?.action.kind).toBe('OPEN_DETAIL');
  });

  it('promotes only verified open MVP voting for eligible athletes, including the creator and existing votes', () => {
    const candidates = [{ userId: viewer.atletaUuid, alias: viewer.alias }];
    const base = { open: true, closesAt: at(1), candidates, tally: [] };
    const groups = agenda({
      matches: [1, 2, 3, 4, 5].map(id => match(id, { estado: 'FINALIZADO', creador: viewer, finalizedAt: at(-2) })),
      mvp: new Map([
        [1, { ...base, matchId: 1, myVote: 'other' }],
        [2, { ...base, matchId: 2, candidates: [] }],
        [3, { ...base, matchId: 3, closesAt: at(0) }],
        [4, { ...base, matchId: 4, open: false }],
      ]),
    });
    expect(groups.attention.map(item => item.action.kind)).toEqual(['OPEN_MVP']);
    expect(groups.attention[0].mvp).toEqual({ state: 'OPEN', closesAtEpoch: Date.parse(at(1)), myVote: 'other' });
    expect(groups.history.map(item => item.backendId)).toEqual([2, 3, 4, 5]);
  });

  it('keeps terminal invitation ties ahead of pending, then sorts same-time IDs and ignores other viewers', () => {
    const groups = agenda({
      matches: [match(1), match(2), match(3)],
      invitations: [
        invite(7, 1), { ...invite(8, 1, PlayerInvitationStatus.DECLINED), respondedAt: at(-1) },
        { ...invite(9, 1, PlayerInvitationStatus.ACCEPTED), respondedAt: at(-2) },
        invite(2, 2, PlayerInvitationStatus.ACCEPTED), invite(1, 2, PlayerInvitationStatus.WAITLIST),
        { ...invite(3, 3), targetUuid: 'someone-else' },
      ],
    });
    expect(groups.history.find(item => item.backendId === 1)?.participation).toBe('DECLINED');
    expect(groups.upcoming.find(item => item.backendId === 2)?.participation).toBe('WAITLIST');
    expect(groups.upcoming.find(item => item.backendId === 3)?.invitationIds).toEqual([]);
  });

  it('keeps verified roles and confirmed participation independent of invitation status', () => {
    const roster = (rol: 'CAPITAN' | 'DT' | 'JUGADOR', confirmado = false) => [{ id: 1, player: viewer, rol, confirmado }];
    const groups = agenda({
      matches: [
        match(1, { creador: viewer, players: roster('CAPITAN') }),
        match(2, { players: roster('CAPITAN') }),
        match(3, { players: roster('DT') }),
        match(4, { players: roster('JUGADOR', true) }),
        match(5), match(6),
      ],
      invitations: [invite(4, 4, PlayerInvitationStatus.DECLINED), invite(5, 5, PlayerInvitationStatus.ACCEPTED)],
    });
    const byId = (id: number) => groups.upcoming.find(item => item.backendId === id);
    expect(byId(1)?.role).toBe('CREATOR');
    expect(byId(2)?.role).toBe('CAPTAIN');
    expect(byId(3)?.role).toBe('COACH');
    expect(byId(4)?.role).toBe('PLAYER');
    expect(byId(4)?.participation).toBe('CONFIRMED');
    expect(byId(5)?.role).toBe('INVITEE');
    expect(byId(6)?.role).toBe('UNKNOWN');
  });

  it('requires both club participation confirmations and preserves inclusive closure window boundaries', () => {
    const pending = { estado: 'INICIADO', closePending: true, creador: viewer, clubChallengeStatus: 'ACCEPTED' } as const;
    const groups = agenda({ matches: [
      match(1, { ...pending, startedAt: at(-1), homeParticipationConfirmed: true, awayParticipationConfirmed: true }),
      match(2, { ...pending, startedAt: at(-3), homeParticipationConfirmed: true, awayParticipationConfirmed: true }),
      match(3, { ...pending, startedAt: at(-2), homeParticipationConfirmed: true, awayParticipationConfirmed: false }),
      match(4, { ...pending, startedAt: at(-2), homeParticipationConfirmed: false, awayParticipationConfirmed: true }),
      match(5, { ...pending, startedAt: at(-0.9), homeParticipationConfirmed: true, awayParticipationConfirmed: true }),
      match(6, { ...pending, startedAt: at(-3.1), homeParticipationConfirmed: true, awayParticipationConfirmed: true }),
    ] });
    expect(groups.attention.filter(item => item.action.kind === 'CLOSE').map(item => item.backendId)).toEqual([2, 1]);
    expect(groups.attention.filter(item => item.action.kind === 'OPEN_DETAIL').length).toBe(4);
  });

  it('never offers MVP voting for a winner, unverified response, unknown deadline or noncandidate', () => {
    const candidates = [{ userId: viewer.atletaUuid, alias: viewer.alias }];
    const open = { open: true, closesAt: at(1), candidates, tally: [] };
    const groups = agenda({
      matches: [
        match(1, { estado: 'FINALIZADO', mvpUser: viewer }),
        match(2, { estado: 'FINALIZADO' }),
        match(3, { estado: 'FINALIZADO', mvpVotingClosedAt: at(1) }),
        match(4, { estado: 'FINALIZADO' }),
        match(5, { estado: 'FINALIZADO', mvpVotingClosedAt: at(-1) }),
        match(6, { estado: 'FINALIZADO' }),
      ],
      mvp: new Map([
        [1, { ...open, matchId: 1 }],
        [2, { ...open, matchId: 9 }],
        [3, { ...open, matchId: 3, closesAt: null }],
        [4, { ...open, matchId: 4, closesAt: null }],
        [5, null],
        [6, { ...open, matchId: 6, candidates: [{ userId: 'other', alias: 'Otro' }] }],
      ]),
    });
    expect(groups.attention.map(item => item.backendId)).toEqual([3]);
    expect(groups.history.find(item => item.backendId === 1)?.mvp.state).toBe('CLOSED');
    expect(groups.history.find(item => item.backendId === 2)?.mvp.state).toBe('UNKNOWN');
    expect(groups.history.find(item => item.backendId === 4)?.mvp.state).toBe('UNKNOWN');
    expect(groups.history.find(item => item.backendId === 5)?.mvp.state).toBe('CLOSED');
    expect(groups.history.find(item => item.backendId === 6)?.mvp.state).toBe('OPEN');
  });

  it('does not respond for a confirmed participant or pending club creator', () => {
    const groups = agenda({
      matches: [
        match(1, { players: [{ id: 1, player: viewer, confirmado: true }] }),
        match(2, { creador: viewer, clubChallengeStatus: 'PENDING' }),
      ],
      invitations: [invite(1, 1), invite(2, 2)],
    });
    expect(groups.upcoming.find(item => item.backendId === 1)?.participation).toBe('CONFIRMED');
    expect(groups.upcoming.find(item => item.backendId === 1)?.action.kind).toBe('OPEN_DETAIL');
    expect(groups.attention.find(item => item.backendId === 2)?.participation).toBe('PENDING');
    expect(groups.attention.find(item => item.backendId === 2)?.role).toBe('CREATOR');
    expect(groups.attention.find(item => item.backendId === 2)?.action.kind).toBe('OPEN_DETAIL');
  });

  it('keeps a future match-level voting deadline unknown without verified response or candidates', () => {
    const groups = agenda({
      matches: [
        match(1, { estado: 'FINALIZADO', mvpVotingClosedAt: at(1) }),
        match(2, { estado: 'FINALIZADO', mvpVotingClosedAt: at(1) }),
      ],
      mvp: new Map([[2, { matchId: 2, open: true, closesAt: at(1), candidates: undefined as unknown as [],
        tally: [] }]]),
    });
    expect(groups.attention).toEqual([]);
    expect(groups.history.find(item => item.backendId === 1)?.mvp.state).toBe('UNKNOWN');
    expect(groups.history.find(item => item.backendId === 2)?.mvp.state).toBe('OPEN');
    expect(groups.history.find(item => item.backendId === 2)?.action.kind).toBe('OPEN_DETAIL');
  });

  it('requires complete legacy quotas for each match modality without overcounting duplicate participants', () => {
    const roster = (count: number) => Array.from({ length: count }, (_, i) => ({
      id: i + 1, player: { atletaUuid: 'p' + i, alias: 'P' }, confirmado: true,
    }));
    const groups = agenda({ matches: [
      match(1, { players: [...roster(9), roster(9)[0]] }),
      match(2, { players: roster(10) }),
      match(3, { modalidad: 'SEIS_VS_SEIS', players: roster(11) }),
      match(4, { modalidad: 'SEIS_VS_SEIS', players: roster(12) }),
      match(5, { modalidad: 'SIETE_VS_SIETE', players: roster(13) }),
      match(6, { modalidad: 'SIETE_VS_SIETE', players: roster(14) }),
    ] });
    expect(groups.upcoming.map(item => item.sportStatus)).toEqual([
      'CREATED', 'CONFIRMED', 'CREATED', 'CONFIRMED', 'CREATED', 'CONFIRMED',
    ]);
    expect(groups.upcoming.map(item => item.confirmedCount)).toEqual([9, 10, 11, 12, 13, 14]);
    expect(groups.upcoming.map(item => item.requiredCount)).toEqual([10, 10, 12, 12, 14, 14]);
  });

  it('uses authoritative club readiness; presents OVR loading, unavailable, error, partial and ready', () => {
    const p = (id: number, uuid: string) => ({ id, player: { atletaUuid: uuid, alias: uuid }, confirmado: true });
    const ready = { clubChallengeStatus: 'ACCEPTED', homeLineupReady: true, awayLineupReady: true } as const;
    const inputs = [
      match(1, { ...ready, players: [p(1, 'loading')] }),
      match(2, { ...ready, players: [p(2, 'unavailable')] }),
      match(3, { ...ready, players: [p(3, 'error')] }),
      match(4, { ...ready, players: [p(4, 'ready1'), p(5, 'error')] }),
      match(5, { ...ready, players: [p(6, 'ready1'), p(7, 'ready2')] }),
      match(6, { ...ready, players: [p(8, 'ready1')], fechaHoraProgramada: at(-1) }),
      match(7, { ...ready, awayLineupReady: false, players: [p(9, 'ready1')] }),
      match(8, { clubChallengeStatus: 'PENDING', homeLineupReady: true, awayLineupReady: true, players: [p(10, 'ready1')] }),
      match(9, { players: Array.from({ length: 10 }, (_, i) => p(i, 'legacy' + i)) }),
    ];
    const groups = agenda({
      matches: inputs,
      ovr: new Map<string, number | 'ERROR' | null>([['unavailable', null], ['error', 'ERROR'], ['ready1', 73], ['ready2', 76]]),
    });
    const byId = (id: number) => groups.upcoming.find(item => item.backendId === id);
    expect(byId(1)?.ovr).toEqual({ state: 'LOADING', value: null });
    expect(byId(2)?.ovr).toEqual({ state: 'UNAVAILABLE', value: null });
    expect(byId(3)?.ovr).toEqual({ state: 'ERROR', value: null });
    expect(byId(4)?.ovr).toEqual({ state: 'PARTIAL', value: 73 });
    expect(byId(5)?.ovr).toEqual({ state: 'READY', value: 75 });
    expect(groups.history.find(item => item.backendId === 6)?.ovr.state).toBe('NOT_APPLICABLE');
    expect(byId(7)?.sportStatus).toBe('CREATED');
    expect(byId(8)?.sportStatus).toBe('CREATED');
    expect(byId(9)?.sportStatus).toBe('CONFIRMED');
  });

  it('keeps declared team order/dedup, falls back to first roster name and does not invent matches from invalid ids', () => {
    const roster = [{ id: 1, player: viewer, team: { id: 3, nombre: 'Reserva' } }];
    const groups = agenda({ matches: [
      match(1, { players: roster, matchTeams: [
        { id: 1, esLocal: true, team: { id: 1, nombre: 'Local' }, goles: 0 },
        { id: 2, esLocal: false, team: { id: 2, nombre: 'Local' }, goles: 0 },
      ] }),
      match(2, { players: roster }),
      match(0), match(3, { players: [] }),
    ], invitations: [{ ...invite(0, 0), backendInviteId: 0 }] });
    expect(groups.upcoming.find(item => item.backendId === 1)?.teams).toEqual(['Local']);
    expect(groups.upcoming.find(item => item.backendId === 2)?.teams).toEqual(['Reserva']);
    expect(groups.upcoming.find(item => item.backendId === 3)?.teams).toEqual([]);
    expect(groups.attention[0].action.kind).toBe('NONE');
  });

  it('sorts deterministically without substituting a scheduled date for a missing finalization', () => {
    const groups = agenda({ matches: [
      match(5, { fechaHoraProgramada: 'unknown' }), match(2), match(1),
      match(3, { estado: 'FINALIZADO', fechaHoraProgramada: at(-3) }),
      match(4, { fechaHoraProgramada: at(-1) }),
    ] });
    expect(groups.upcoming.map(item => item.backendId)).toEqual([1, 2, 5]);
    expect(groups.history.map(item => item.backendId)).toEqual([4, 3]);
    expect(groups.history[1].finalizedAtEpoch).toBeNull();
    expect(groups.upcoming[0].confirmedCount).toBeNull();
  });
});
