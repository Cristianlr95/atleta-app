import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import { MetallicProgressComponent } from 'src/app/shared/ui/metallic-progress/metallic-progress.component';
import { Match, MatchProgressView, MatchStatus } from '../../models/progressive-match.models';

@Component({
  selector: 'app-match-confirmation-progress',
  standalone: true,
  imports: [CommonModule, MetallicProgressComponent, MetallicButtonComponent],
  templateUrl: './match-confirmation-progress.component.html',
  styleUrls: ['./match-confirmation-progress.component.scss'],
})
export class MatchConfirmationProgressComponent {
  @Input({ required: true }) match!: Match;
  @Input({ required: true }) progress!: MatchProgressView;
  @Input() isCreator = false;
  @Input() pendingCount = 0;
  @Input() allowMoreInvites = true;
  @Output() remindPending = new EventEmitter<void>();
  @Output() inviteMore = new EventEmitter<void>();

  get showInvitationActions(): boolean {
    return this.isCreator && !this.match.startedAt &&
      [MatchStatus.CREATED, MatchStatus.PARTIAL_CONFIRMATIONS, MatchStatus.CONFIRMED].includes(this.match.status);
  }
  get statusMessage(): string {
    if (this.match.status === MatchStatus.FINISHED) return "Partido finalizado";
    if (this.match.status === MatchStatus.CREATED) {
      return 'Invitaciones enviadas';
    }
    if (this.match.status === MatchStatus.PARTIAL_CONFIRMATIONS) {
      return `Faltan ${this.progress.missing} jugadores`;
    }
    if (this.match.status === MatchStatus.CONFIRMED) {
      return 'Partido confirmado';
    }
    if (this.match.status === MatchStatus.LIVE) {
      return this.match.closePending ? 'Partido terminado. Falta cargar goles y cerrar.' : 'El partido ya está en juego';
    }
    return this.progress.statusMessage;
  }
}
