import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { NavigationService } from 'src/app/core/services/navigation.service';

export interface CompetitionHistoryDisplayItem {
  id: number;
  routeMatchId?: string;
  dateEpoch: number | null;
  modalityKey: string;
  statusKey: string;
  outcomeKey: string;
  modalityLabel: string;
  dateLabel: string;
  statusLabel: string;
  outcomeLabel: string;
  outcomeVariant: 'win' | 'draw' | 'loss' | 'neutral';
  teamLabel: string;
  opponentLabel?: string;
  positionLabel: string;
  minutesPlayedLabel: string;
  goals: number | null;
  assists: number | null;
  matchRatingLabel: string;
  mvpLabel: string;
  scoreLabel: string;
  scoreOrderLabel?: string;
}

@Component({
  selector: 'app-metallic-competition-history',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './metallic-competition-history.component.html',
  styleUrls: ['./metallic-competition-history.component.scss'],
})
export class MetallicCompetitionHistoryComponent {
  private readonly iconBase = 'assets/icons/atleta-raster-v1';
  private readonly navigationService = inject(NavigationService);

  @Input() items: ReadonlyArray<CompetitionHistoryDisplayItem> = [];
  @Input() expandedId: number | null = null;
  @Output() readonly expandedIdChange = new EventEmitter<number | null>();

  trackItem(_index: number, item: CompetitionHistoryDisplayItem): number {
    return item.id;
  }

  toggleItem(item: CompetitionHistoryDisplayItem): void {
    this.expandedIdChange.emit(this.expandedId === item.id ? null : item.id);
  }

  getStatusIconAsset(status: string): string {
    if (status === 'FINALIZADO') {
      return `${this.iconBase}/ic_status_finished_96.png`;
    }
    if (status === 'INVALIDO') {
      return `${this.iconBase}/ic_status_canceled_96.png`;
    }
    if (status === 'INICIADO') {
      return `${this.iconBase}/ic_status_in_progress_96.png`;
    }
    return `${this.iconBase}/ic_status_in_assembly_96.png`;
  }

  getStatusClass(status: string): string {
    if (status === 'FINALIZADO') {
      return 'match-history__status--success';
    }
    if (status === 'INVALIDO') {
      return 'match-history__status--danger';
    }
    if (status === 'INICIADO') {
      return 'match-history__status--warning';
    }
    return 'match-history__status--neutral';
  }

  async onViewMatch(item: CompetitionHistoryDisplayItem): Promise<void> {
    const routeMatchId = item.routeMatchId ?? `${item.id}`;
    await this.navigationService.safeNavigate(['/matches', routeMatchId]);
  }
}
