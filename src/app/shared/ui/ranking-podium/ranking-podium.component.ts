import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { LeaderboardDisplayRow } from '../metallic-leaderboard/metallic-leaderboard.component';

@Component({
  selector: 'app-ranking-podium',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ranking-podium.component.html',
  styleUrls: ['./ranking-podium.component.scss'],
})
export class RankingPodiumComponent implements OnChanges {
  @Input() rows: ReadonlyArray<LeaderboardDisplayRow> = [];

  podium: LeaderboardDisplayRow[] = [];
  readonly medalIcon = 'assets/icons/atleta-raster-v1/ic_comp_medal_96.png';

  ngOnChanges(): void {
    // Retain the application’s existing ranked snapshot. Never infer rank from a visible/sorted subset.
    const top = this.rows.filter(row => row.rated !== false &&
      Number.isInteger(row.rank) && row.rank >= 1 && row.rank <= 3);
    const uniqueRanks = new Set(top.map(row => row.rank));
    // A snapshot without its leader or with ambiguous ranks is not a podium.
    this.podium = uniqueRanks.has(1) && uniqueRanks.size === top.length
      ? [...top].sort((a, b) => a.rank - b.rank)
      : [];
  }

  trackRank(_index: number, row: LeaderboardDisplayRow): number { return row.rank; }
}
