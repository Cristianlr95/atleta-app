import { HexagonRoleStat } from 'src/app/shared/ui/metallic-role-hexagon/metallic-role-hexagon.component';
import { TeamActiveMember } from '../../models/team.models';

export interface TeamRosterMember extends TeamActiveMember {
  pictureUrl: string | null;
  ovr: number | null;
  roleStats: HexagonRoleStat[];
  ratingUnavailable: boolean;
  matchesPlayed: number | null;
}
