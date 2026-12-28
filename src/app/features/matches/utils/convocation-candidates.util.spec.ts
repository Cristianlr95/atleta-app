import { SocialRequestItem } from '../../social/models/social.models';
import { TeamActiveMember } from '../../teams/models/team.models';
import { convocationCandidates } from './convocation-candidates.util';

describe('convocationCandidates', () => {
  it('deduplicates memberships, includes accepted friends in both directions, and excludes pending/unrelated requests', () => {
    const member: TeamActiveMember = { playerUuid: 'member', alias: 'Equipo', rol: 'JUGADOR', primaryPositionId: null, primaryPositionName: 'Defensa', ovr: 80 };
    const relation = (requesterUuid: string, targetUuid: string, status: SocialRequestItem['status'] = 'ACEPTADA'): SocialRequestItem =>
      ({ id: 1, type: 'FRIENDSHIP', status, requesterUuid, targetUuid, requesterAlias: requesterUuid, targetAlias: targetUuid });
    const items = convocationCandidates([member], [
      relation('me', 'member'), relation('me', 'friend'), relation('other', 'me'), relation('me', 'pending', 'PENDIENTE'), relation('stranger', 'unrelated'),
    ], 'me');
    expect(items.map(p => p.uuid)).toEqual(['member', 'friend', 'other']);
    expect(items[0].ovr).toBe(80);
    expect(items[1].ovrEstimated).toBeTrue();
  });
});
