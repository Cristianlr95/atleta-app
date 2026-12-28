import { PlayerSelectListComponent } from './player-select-list.component';
import { Player } from '../../models/progressive-match.models';

describe('PlayerSelectListComponent', () => {
  it('does not redistribute a verified external club roster', () => {
    const component = new PlayerSelectListComponent();
    component.fixedTeamIds = { home: 1, away: 2 };
    component.creator = { uuid: 'creator', name: 'Local', position: 'Defensa', role: 'CAPITAN', ovr: 89, teamId: 1 };
    component.players = [
      { uuid: 'a', name: 'Rival', position: 'Ataque', role: 'JUGADOR', ovr: 95, teamId: 2 },
      { uuid: 'b', name: 'Local2', position: 'Defensa', role: 'JUGADOR', ovr: 50, teamId: 1 },
    ];
    component.selectedIds = ['a', 'b'];
    component.equilibrarPartido();
    expect(component.balancedHome.map(player => player.uuid)).toEqual(['creator', 'b']);
    expect(component.balancedAway.map(player => player.uuid)).toEqual(['a']);
  });

  it('includes the creator exactly once in the provisional balance without selecting them as an invitee', () => {
    const player = (uuid: string, ovr: number): Player => ({ uuid, name: uuid, position: 'Defensa', role: 'JUGADOR', ovr });
    const component = new PlayerSelectListComponent();
    component.creator = player('creator', 89);
    component.players = [player('a', 78), player('b', 72), player('c', 65)];
    component.selectedIds = ['a', 'b', 'c'];
    component.equilibrarPartido();
    expect([...component.balancedHome, ...component.balancedAway].map(p => p.uuid).sort()).toEqual(['a', 'b', 'c', 'creator']);
    expect(component.balancedHome.length).toBe(2);
    expect(component.balancedAway.length).toBe(2);
    const emit = spyOn(component.selectionChange, 'emit');
    component.onSelectAll();
    expect(emit).toHaveBeenCalledOnceWith(['a', 'b', 'c']);
  });
});
