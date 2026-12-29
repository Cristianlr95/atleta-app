import { ApiError } from 'src/app/core/models/api-error.model';
import { TeamActiveMember, TeamRosterEnrichment, TeamRosterEnrichmentMember, TeamRosterRating } from '../../models/team.models';

export function isLegacyEnrichmentUnavailable(error: ApiError): boolean {
  return error.status === 501 || (error.status === 404 && error.code !== 'TEAM_NOT_FOUND');
}

function isRosterUuid(value: string): boolean {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function inconsistentRoster(): ApiError {
  return { status: 409, code: 'ROSTER_ENRICHMENT_MISMATCH', message: 'El plantel cambió. Intenta nuevamente.' };
}

function isValidRating(rating: TeamRosterRating | null): boolean {
  return !!rating && Number.isFinite(rating.hybridOVR)
    && Number.isSafeInteger(rating.totalMatchesPlayed) && rating.totalMatchesPlayed >= 0
    && !!rating.roleBreakdown && typeof rating.roleBreakdown === 'object' && !Array.isArray(rating.roleBreakdown);
}

function isCoherentEntry(entry: TeamRosterEnrichmentMember): boolean {
  return (entry.pictureUrl === null || typeof entry.pictureUrl === 'string') && isCoherentRatingStatus(entry);
}

function isCoherentRatingStatus(entry: TeamRosterEnrichmentMember): boolean {
  switch (entry.ratingStatus) {
    case 'rated': return entry.ratingUnavailable === false && isValidRating(entry.rating);
    case 'unrated': return entry.ratingUnavailable === false && entry.rating === null;
    case 'unavailable': return entry.ratingUnavailable === true && entry.rating === null;
    default: return false;
  }
}

export function indexRosterEnrichment(
  teamId: number,
  members: TeamActiveMember[],
  response: TeamRosterEnrichment,
): Map<string, TeamRosterEnrichmentMember> {
  if (response?.teamId !== teamId || !Array.isArray(response.members)) throw inconsistentRoster();
  return indexEnrichmentMembers(expectedRosterIds(members), response.members);
}

function expectedRosterIds(members: TeamActiveMember[]): Set<string> {
  const expected = new Set(members.map(member => member.playerUuid));
  if (![...expected].every(isRosterUuid)) throw inconsistentRoster();
  return expected;
}

function indexEnrichmentMembers(
  expected: Set<string>,
  entries: TeamRosterEnrichmentMember[],
): Map<string, TeamRosterEnrichmentMember> {
  const index = new Map<string, TeamRosterEnrichmentMember>();
  for (const entry of entries) {
    if (!entry || !expected.has(entry.playerUuid) || index.has(entry.playerUuid) || !isCoherentEntry(entry)) {
      throw inconsistentRoster();
    }
    index.set(entry.playerUuid, entry);
  }
  if (index.size !== expected.size) throw inconsistentRoster();
  return index;
}
