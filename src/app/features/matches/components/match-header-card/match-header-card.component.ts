import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Match, MatchTheme, MatchType } from '../../models/progressive-match.models';
import { CountdownChipComponent } from '../countdown-chip/countdown-chip.component';
import { MatchStatusBadgeComponent } from '../match-status-badge/match-status-badge.component';

@Component({
  selector: 'app-match-header-card',
  standalone: true,
  imports: [CommonModule, CountdownChipComponent, MatchStatusBadgeComponent],
  templateUrl: './match-header-card.component.html',
  styleUrls: ['./match-header-card.component.scss'],
})
export class MatchHeaderCardComponent {
  @Input({ required: true }) match!: Match;
  @Input({ required: true }) theme!: MatchTheme;

  get showCountdown(): boolean {
    return !this.match.startedAt && !this.match.closePending && !!this.match.scheduledAt &&
      ['CREATED', 'PARTIAL_CONFIRMATIONS', 'CONFIRMED'].includes(this.match.status);
  }

  get homeLabel(): string {
    return this.match.type === MatchType.INTERNAL ? this.homeKitLabel : (this.match.team.name || 'Por definir');
  }
  get awayLabel(): string {
    return this.match.type === MatchType.INTERNAL ? this.awayKitLabel : (this.match.awayTeamName || 'Por definir');
  }
  get homeKitLabel(): string { return this.match.homeKitColor || 'Sin color registrado'; }
  get awayKitLabel(): string { return this.match.awayKitColor || 'Sin color registrado'; }
  get showSeparateKitLabel(): boolean { return this.match.type !== MatchType.INTERNAL; }

  get modalityLabel(): string {
    return this.match.modality === 'SEIS_VS_SEIS' ? '6 vs 6' : this.match.modality === 'SIETE_VS_SIETE' ? '7 vs 7' : '5 vs 5';
  }
  get startedAtLabel(): string {
    if (!this.match.startedAt) return 'No registrado';
    const date = new Date(this.match.startedAt);
    return Number.isNaN(date.getTime()) ? 'No registrado' : new Intl.DateTimeFormat('es-CL', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', hour12:false }).format(date);
  }
  get typeLabel(): string {
    if (this.match.type === MatchType.INTERNAL) {
      return 'Enfrentamiento interno';
    }
    if (this.match.type === MatchType.FRIENDLY) {
      return 'Partido amistoso';
    }
    return 'Partido por los puntos';
  }

  get scheduledAtLabel(): string {
    const date = new Date(this.match.scheduledAt);
    if (Number.isNaN(date.getTime())) {
      return 'Fecha por confirmar';
    }

    return new Intl.DateTimeFormat('es-CL', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit', hour12: false,
    }).format(date);
  }

}
