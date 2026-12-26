import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { HexagonRole, MetallicRoleHexagonComponent } from 'src/app/shared/ui/metallic-role-hexagon/metallic-role-hexagon.component';
import { teamMemberRoleLabel } from '../../models/team.models';
import { TeamRosterMember } from './team-roster-member.model';

@Component({
  selector: 'app-team-player-dialog',
  standalone: true,
  imports: [CommonModule, MetallicRoleHexagonComponent],
  templateUrl: './team-player-dialog.component.html',
  styleUrls: ['./team-player-dialog.component.scss'],
})
export class TeamPlayerDialogComponent {
  @Input({ required: true }) member!: TeamRosterMember;
  @Input({ required: true }) roles!: HexagonRole[];
  @Output() readonly closeRequested = new EventEmitter<void>();
  readonly memberRoleLabel = teamMemberRoleLabel;

  playerRoleRating(member: TeamRosterMember, role: HexagonRole): number | null {
    return member.roleStats.find(stat => stat.role === role)?.rating ?? null;
  }
}
