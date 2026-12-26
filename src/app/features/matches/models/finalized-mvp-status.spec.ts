import { resolveFinalizedMvpStatus } from './finalized-mvp-status';
import { MatchStatus } from './progressive-match.models';

describe('resolveFinalizedMvpStatus', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const match = { status: MatchStatus.FINISHED, backendMatchId: 64 };
  const vote = {
    backendMatchId: 64, isOpen: true, closesAt: '2026-12-09T13:00:00Z',
    winnerUserId: null, winnerAlias: null,
  };

  it('opens only from a matching server response', () => {
    expect(resolveFinalizedMvpStatus(match, vote, now)).toBe('OPEN');
    expect(resolveFinalizedMvpStatus(match, null, now)).toBe('UNKNOWN');
    expect(resolveFinalizedMvpStatus(match, { ...vote, backendMatchId: 65 }, now)).toBe('UNKNOWN');
  });

  it('respects early closure even before the deadline', () => {
    expect(resolveFinalizedMvpStatus(match, { ...vote, isOpen: false }, now)).toBe('CLOSED');
  });

  it('respects the winner from either authoritative response', () => {
    expect(resolveFinalizedMvpStatus({ ...match, mvpUserUuid: 'winner' }, null, now)).toBe('CLOSED');
    expect(resolveFinalizedMvpStatus(match, { ...vote, winnerAlias: 'MVP' }, now)).toBe('CLOSED');
  });

  it('expires at the actual deadline and not a new three-hour window', () => {
    expect(resolveFinalizedMvpStatus(match, { ...vote, closesAt: '2026-12-09T12:00:00Z' }, now)).toBe('CLOSED');
  });

  it('does not claim closure when the response is unavailable', () => {
    expect(resolveFinalizedMvpStatus({ ...match, mvpVotingClosedAt: '2026-12-09T11:00:00Z' }, null, now)).toBe('UNKNOWN');
  });

  it('ignores non-finalized matches', () => {
    expect(resolveFinalizedMvpStatus({ ...match, status: MatchStatus.LIVE }, vote, now)).toBe('UNKNOWN');
  });
});
