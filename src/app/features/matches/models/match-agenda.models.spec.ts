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
