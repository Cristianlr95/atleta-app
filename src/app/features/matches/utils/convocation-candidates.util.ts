import { SocialRequestItem } from '../../social/models/social.models';
import { TeamActiveMember } from '../../teams/models/team.models';
import { Player } from '../models/progressive-match.models';

/** Only accepted friendships (in either direction) expand the invitation pool. */
export function convocationCandidates(
  members: TeamActiveMember[],
  friendships: SocialRequestItem[],
  actor: string,
): Player[] {
  const result = new Map<string, Player>();
  for (const member of members) {
    const estimated = member.ovr == null || !Number.isFinite(member.ovr);
    result.set(member.playerUuid, {
      uuid: member.playerUuid, name: member.alias, position: member.primaryPositionName ?? 'Sin posición',
      role: member.rol, ovr: estimated ? 65 : member.ovr!, ovrEstimated: estimated,
    });
  }
  for (const friendship of friendships) {
    if (friendship.type !== 'FRIENDSHIP' || friendship.status !== 'ACEPTADA') continue;
    const outgoing = friendship.requesterUuid === actor;
    if (!outgoing && friendship.targetUuid !== actor) continue;
    const uuid = outgoing ? friendship.targetUuid : friendship.requesterUuid;
    if (!uuid || uuid === actor || result.has(uuid)) continue;
    result.set(uuid, {
      uuid, name: outgoing ? friendship.targetAlias : friendship.requesterAlias,
      position: 'Amigo · posición no disponible', role: 'JUGADOR', ovr: 65, ovrEstimated: true,
    });
  }
  return [...result.values()];
}
