import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { IonicModule } from '@ionic/angular';

export interface TeamEventSummary {
  iconAsset: string;
  text: string;
}

@Component({
  selector: 'app-match-summary-card',
  standalone: true,
  imports: [CommonModule, IonicModule],
  templateUrl: './match-summary-card.component.html',
  styleUrls: ['./match-summary-card.component.scss'],
})
export class MatchSummaryCardComponent {
  private readonly iconBase = 'assets/icons/atleta-raster-v1';
  @Input({ required: true }) homeName = 'Local';
  @Input({ required: true }) awayName = 'Visita';
  @Input() homeColor = 'Sin color';
  @Input() awayColor = 'Sin color';
  @Input() provisional = false;
  @Input() compact = false;
  @Input() homeScore = 0;
  @Input() awayScore = 0;
  @Input() homeEvents: TeamEventSummary[] = [];
  @Input() awayEvents: TeamEventSummary[] = [];

  kitColor(color: string): string | null {
    const colors: Record<string, string> = { Azul: '#4184ea', Rojo: '#e96067', Blanco: '#f3f5f7', Negro: '#101214', Verde: '#50b882', Amarillo: '#f1d34c', Naranjo: '#e7933b', Morado: '#ab86e3' };
    return colors[color] ?? null;
  }

  get winnerLabel(): string {
    if (this.homeScore === this.awayScore) {
      return 'Empate';
    }
    return this.homeScore > this.awayScore ? `${this.homeName} gana` : `${this.awayName} gana`;
  }

  get resultBadge(): { iconAsset: string; label: string; css: string } {
    if (this.homeScore === this.awayScore) {
      return { iconAsset: `${this.iconBase}/ic_result_draw_96.png`, label: 'Empate', css: 'badge--draw' };
    }
    return this.homeScore > this.awayScore
      ? { iconAsset: `${this.iconBase}/ic_result_win_96.png`, label: 'Victoria Local', css: 'badge--win' }
      : { iconAsset: `${this.iconBase}/ic_result_loss_96.png`, label: 'Victoria Visita', css: 'badge--loss' };
  }
}
