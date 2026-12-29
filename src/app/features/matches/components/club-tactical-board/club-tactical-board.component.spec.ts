import { ClubTacticalBoardComponent } from './club-tactical-board.component';
import { MatchResponse, MatchPlayerSummary, ClubSide } from '../../models/match.models';

describe('QA8 club tactical board', () => {
  const roster = (side: ClubSide, count = 6): MatchPlayerSummary[] =>
    Array.from({ length: count }, (_, i) => ({
      id: (side === 'LOCAL' ? 1 : 20) + i, teamSide: side, confirmado: true,
      player: { atletaUuid: side + i, alias: side + ' ' + i },
      position: {id: i + 1, nombre: ['Portero','Defensa','Defensa','Volante','Delantero','Desconocida','Lateral','Volante'][i]},
      starter: i < 5,
    }));
  const match = (patch: Partial<MatchResponse> = {}): MatchResponse => ({
    id: 28, modalidad: 'CINCO_VS_CINCO', estado: 'CREADO',
    fechaHoraProgramada: '2026-12-30T12:00:00Z',
    homeLineupReady: true, awayLineupReady: true,
    players: [...roster('LOCAL'), ...roster('VISITA')],
    ...patch,
  } as MatchResponse);

  it('renders confirmed starters and bench separately for both clubs', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match(); c.ngOnChanges();
    expect(c.sides.map(s => [s.starters.length,s.bench.length,s.status])).toEqual([[5,1,'Guardada'],[5,1,'Guardada']]);
    expect(c.sides[0].rows.map(r=>r.role)).toEqual(['POR','DEF','MED','DEL']);
    expect(c.sides[1].rows.map(r=>r.role)).toEqual(['DEL','MED','DEF','POR']);
  });

  it('shows only the captain draft and never invents rival starters', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match({awayLineupReady:false});
    c.managedSide = 'LOCAL'; c.editable = true; c.draftStarters = ['LOCAL0','LOCAL5','VISITA0'];
    c.ngOnChanges();
    expect(c.sides[0].starters.map(p=>p.id)).toEqual(['LOCAL0','LOCAL5']);
    expect(c.sides[0].rows.map(r=>r.role)).toEqual(['POR','OTR']);
    expect(c.sides[0].status).toBe('Borrador');
    expect(c.sides[1].starters.length).toBe(0);
    expect(c.sides[1].bench.length).toBe(6);
    expect(c.sides[1].editable).toBeFalse();
  });

  it('respects seven-a-side and excludes players who did not confirm', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match({modalidad:'SIETE_VS_SIETE',players:[...roster('LOCAL',8),...roster('VISITA',8)].map(p=>({...p,starter:p.id%20<7,confirmado:p.player?.atletaUuid!=='VISITA7'}))});
    c.ngOnChanges();
    expect(c.required).toBe(7);
    expect(c.sides[1].starters.length).toBe(7);
    expect(c.sides[1].bench.length).toBe(0);
  });
});