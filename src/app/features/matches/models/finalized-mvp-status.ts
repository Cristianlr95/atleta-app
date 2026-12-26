import { MatchMvpState } from './match-mvp.models';
import { Match, MatchStatus } from './progressive-match.models';

export type FinalizedMvpStatus = 'OPEN' | 'CLOSED' | 'UNKNOWN';

type MatchContext = Pick<Match, 'status' | 'backendMatchId' | 'mvpUserUuid' | 'mvpUserAlias' | 'mvpVotingClosedAt'>;
type VoteContext = Pick<MatchMvpState, 'backendMatchId' | 'isOpen' | 'closesAt' | 'winnerUserId' | 'winnerAlias'>;

/** Server state takes priority over the historical three-hour estimate. */
export function resolveFinalizedMvpStatus(
  match: MatchContext | null,
  vote: VoteContext | null,
  now: number,
): FinalizedMvpStatus {
  if (!match || match.status !== MatchStatus.FINISHED) return 'UNKNOWN';
  if (match.mvpUserUuid || match.mvpUserAlias) return 'CLOSED';
  if (!match.backendMatchId || !vote || vote.backendMatchId !== match.backendMatchId) return 'UNKNOWN';
  if (vote.winnerUserId || vote.winnerAlias || !vote.isOpen) return 'CLOSED';
  const deadline = Date.parse(vote.closesAt ?? match.mvpVotingClosedAt ?? '');
  if (Number.isFinite(deadline) && deadline <= now) return 'CLOSED';
  return 'OPEN';
}
