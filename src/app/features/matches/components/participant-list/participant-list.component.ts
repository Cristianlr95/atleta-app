import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { MatchParticipant } from '../../models/progressive-match.models';

@Component({
  selector: 'app-participant-list',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './participant-list.component.html',
  styleUrls: ['./participant-list.component.scss'],
})
export class ParticipantListComponent {
  @Input() participants: MatchParticipant[] = [];
  @Input() emptyMessage = 'No hay jugadores para mostrar.';

  get groups(): Array<{ label: string; players: MatchParticipant[] }> {
    const confirmed = this.participants.length > 0 && this.participants.every(player => player.status === 'ACCEPTED');
    if (!confirmed || !this.participants.some(player => player.teamSide)) return [{ label: '', players: this.participants }];
    return [
      { label: 'Local', players: this.participants.filter(player => player.teamSide === 'HOME') },
      { label: 'Visita', players: this.participants.filter(player => player.teamSide === 'AWAY') },
      { label: 'Sin asignar', players: this.participants.filter(player => !player.teamSide) },
    ].filter(group => group.players.length > 0);
  }
  trackByGroup = (_: number, group: { label: string }): string => group.label;
  trackByUserId = (_: number, item: MatchParticipant): string => item.userId;
}
