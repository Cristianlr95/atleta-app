import { TestBed } from '@angular/core/testing';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { CompetitionHistoryDisplayItem, MetallicCompetitionHistoryComponent } from './metallic-competition-history.component';

describe('MetallicCompetitionHistoryComponent', () => {
  it('renders the verified opponent with the score, without inventing one for unknown data', async () => {
    await TestBed.configureTestingModule({
      imports: [MetallicCompetitionHistoryComponent],
      providers: [{ provide: NavigationService, useValue: {} }],
    }).compileComponents();
    const fixture = TestBed.createComponent(MetallicCompetitionHistoryComponent);
    const row: CompetitionHistoryDisplayItem = {
      id: 28, dateEpoch: 1, modalityKey: 'CINCO_VS_CINCO', statusKey: 'FINALIZADO',
      outcomeKey: 'GANADO', modalityLabel: 'Amistoso · 5 vs 5', dateLabel: '29/12/2026',
      statusLabel: 'Finalizado', outcomeLabel: 'Ganado', outcomeVariant: 'win',
      teamLabel: 'Atleta QA Local', opponentLabel: 'Atleta QA Visita',
      positionLabel: 'Delantero', minutesPlayedLabel: 'N/D', goals: 1, assists: 1,
      matchRatingLabel: '82.0', mvpLabel: 'Si', scoreLabel: '3 - 2',
    };
    fixture.componentRef.setInput('items', [row, { ...row, id: 29, opponentLabel: undefined }]);
    fixture.detectChanges();
    const entries = fixture.nativeElement.querySelectorAll('.match-history__entry');
    expect(entries[0].querySelector('.match-history__opponent').textContent.trim()).toBe('vs. Atleta QA Visita');
    expect(entries[0].querySelector('.match-history__score').textContent.trim()).toBe('3 - 2');
    expect(entries[1].querySelector('.match-history__opponent')).toBeNull();
    for (const width of [320, 390]) {
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${width}px`;
      const summary = entries[0].querySelector('.match-history__summary') as HTMLElement;
      expect(summary.scrollWidth).toBeLessThanOrEqual(summary.clientWidth);
    }
  });
});
