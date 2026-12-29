import { TestBed } from '@angular/core/testing';
import { RankingPodiumComponent } from './ranking-podium.component';

describe('RankingPodiumComponent', () => {
  const ranked = (rank: number, alias: string, rated = true) => ({ rank, alias, rated, scoreText: '80.0' });

  it('renders the first three existing ranks irrespective of input order, never inferring rank', () => {
    const fixture = TestBed.createComponent(RankingPodiumComponent);
    fixture.componentRef.setInput('rows', [ranked(2, 'Segundo'), ranked(4, 'Cuarto'), ranked(1, 'Líder'), ranked(3, 'Tercero')]);
    fixture.detectChanges();
    const rows = Array.from(fixture.nativeElement.querySelectorAll('[data-rank]')) as HTMLElement[];
    expect(rows.map(row => row.getAttribute('data-rank'))).toEqual(['1', '2', '3']);
    expect(rows[0].textContent).toContain('Líder');
    expect(fixture.nativeElement.textContent).not.toContain('Cuarto');
  });

  it('does not fabricate a podium from incomplete, tied or unclassified results', () => {
    const fixture = TestBed.createComponent(RankingPodiumComponent);
    for (const rows of [[ranked(2, 'Segundo')], [ranked(1, 'A'), ranked(1, 'B')], [ranked(1, 'Sin clasificación', false)]]) {
      fixture.componentRef.setInput('rows', rows);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.game-podium')).toBeNull();
    }
  });
});
