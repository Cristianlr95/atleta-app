import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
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
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  @Input({ required: true }) member!: TeamRosterMember;
  @Input({ required: true }) roles!: HexagonRole[];
  @Output() readonly closeRequested = new EventEmitter<void>();
  readonly memberRoleLabel = teamMemberRoleLabel;

  // The native Ionic shadow-root focus trap can temporarily focus the
  // overlay host/sentinel rather than its sole real control. Handle the
  // content boundaries explicitly, without disabling Ionic's own trap or
  // intercepting unrelated keys (including Escape).
  @HostListener('keydown', ['$event'])
  containTabFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const candidates = this.host.nativeElement.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]',
    );
    const controls = Array.from(candidates).filter(control =>
      control.tabIndex >= 0 && !control.matches(':disabled') &&
      !control.closest('[hidden], [inert], [aria-hidden="true"]') &&
      control.getClientRects().length > 0,
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;
    const boundary = event.shiftKey ? first : last;
    if (event.target !== boundary) return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  }

  playerRoleRating(member: TeamRosterMember, role: HexagonRole): number | null {
    return member.roleStats.find(stat => stat.role === role)?.rating ?? null;
  }
}
