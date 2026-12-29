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

  it('keeps a complete but changed captain lineup in draft and leaves other club saved', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match(); c.managedSide = 'VISITA'; c.editable = true;
    c.draftStarters = ['VISITA0','VISITA1','VISITA2','VISITA3','VISITA5']; c.ngOnChanges();
    expect(c.sides.map(s => [s.complete,s.ready,s.status,s.editable])).toEqual([
      [true,true,'Guardada',false],[true,false,'Borrador',true],
    ]);
    expect(c.sides[1].bench.map(p=>p.id)).toEqual(['VISITA4']);
  });

  it('keeps roster order and duplicate membership semantics, sorting only rows', () => {
    const c = new ClubTacticalBoardComponent();
    const players = roster('LOCAL');
    players[1].player!.alias = 'Zeta'; players[2].player!.alias = 'Álvaro';
    players[0].played = false; players[1].played = true;
    c.match = match({players:[...players, {...players[2], id:99}]}); c.ngOnChanges();
    const local = c.sides[0];
    expect(local.starters.map(p=>p.id)).toEqual(['LOCAL0','LOCAL1','LOCAL2','LOCAL3','LOCAL4','LOCAL2']);
    expect(local.rows.find(r=>r.role==='DEF')?.players.map(p=>p.name)).toEqual(['Álvaro','Álvaro','Zeta']);
    expect(local.starters.slice(0,3).map(p=>p.played)).toEqual([false,true,null]);
    expect(local.complete).toBeFalse(); expect(local.status).toBe('Borrador');
  });

  it('uses six-a-side and never trusts an unready remote roster as saved', () => {
    const c = new ClubTacticalBoardComponent();
    const players = [...roster('LOCAL',7),...roster('VISITA',7)].map(p=>({...p, starter:p.id%20<6 || p.id===20}));
    c.match = match({modalidad:'SEIS_VS_SEIS',awayLineupReady:false,players}); c.ngOnChanges();
    expect(c.required).toBe(6);
    expect(c.sides[1].starters).toEqual([]);
    expect(c.sides[1].bench.length).toBe(7);
    expect(c.sides[1].status).toBe('Por definir');
  });

  it('keeps labels and kit fallback even when team metadata are absent', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match({players:[], homeKitColor:'Verde', awayKitColor:''}); c.ngOnChanges();
    expect(c.sides.map(s=>[s.name,s.kitColor,s.status,s.ready])).toEqual([
      ['Local','Verde','Por definir',false], ['Visita','Sin color registrado','Por definir',false],
    ]);
  });

  it('handles absent player list and excludes missing player identifiers', () => {
    const c = new ClubTacticalBoardComponent();
    c.match = match({players:undefined}); c.ngOnChanges();
    expect(c.sides.map(s=>s.starters.length+s.bench.length)).toEqual([0,0]);
    const players = roster('LOCAL');
    players[0].player = undefined;
    players[1].player!.atletaUuid = '';
    c.match = match({players}); c.ngOnChanges();
    expect(c.sides[0].starters.map(p=>p.id)).toEqual(['LOCAL2','LOCAL3','LOCAL4']);
    expect(c.sides[0].bench.map(p=>p.id)).toEqual(['LOCAL5']);
  });
});
