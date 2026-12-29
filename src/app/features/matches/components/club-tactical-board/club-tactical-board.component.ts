import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { ClubSide, MatchPlayerSummary, MatchResponse } from '../../models/match.models';

interface PitchPlayer { id: string; name: string; position: string; role: string; captain: boolean; played: boolean | null; }
interface PitchRow { role: string; players: PitchPlayer[]; }
interface PitchSide { side: ClubSide; name: string; kitColor: string; rows: PitchRow[]; starters: PitchPlayer[]; bench: PitchPlayer[]; status: string; ready: boolean; complete: boolean; editable: boolean; }

@Component({
  selector: 'app-club-tactical-board',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './club-tactical-board.component.html',
  styleUrls: ['./club-tactical-board.component.scss'],
})
export class ClubTacticalBoardComponent implements OnChanges {
  @Input({ required: true }) match!: MatchResponse;
  @Input() managedSide: ClubSide | null = null;
  @Input() draftStarters: string[] = [];
  @Input() editable = false;
  @Input() busy = false;
  @Output() toggleStarter = new EventEmitter<string>();
  sides: PitchSide[] = [];
  required = 5;

  ngOnChanges(): void {
    if (!this.match) return;
    this.required = this.match.modalidad === 'SIETE_VS_SIETE' ? 7 : this.match.modalidad === 'SEIS_VS_SEIS' ? 6 : 5;
    this.sides = (['LOCAL', 'VISITA'] as const).map(side => this.buildSide(side));
  }

  private buildSide(side: ClubSide): PitchSide {
    const local = side === 'LOCAL';
    const roster = this.confirmedRoster(side);
    const stored = roster.filter(p => p.starter === true).map(p => p.player!.atletaUuid);
    const ready = !!(local ? this.match.homeLineupReady : this.match.awayLineupReady);
    const editable = this.editable && this.managedSide === side;
    const selected = this.selectedStarters(editable, ready, stored);
    const selectedPlayers = roster.filter(p => selected.has(p.player!.atletaUuid));
    const complete = selectedPlayers.length === this.required;
    const saved = this.savedLineup(ready, complete, editable, stored, selectedPlayers.length, selected);
    const starters = selectedPlayers.map(p => this.mapPlayer(p));
    const bench = roster.filter(p => !selected.has(p.player!.atletaUuid)).map(p => this.mapPlayer(p));
    return {
      side, name: this.sideName(local), kitColor: this.sideKitColor(local),
      rows: this.buildRows(local, starters), starters, bench, ready: saved, complete, editable,
      status: saved ? 'Guardada' : selectedPlayers.length ? 'Borrador' : 'Por definir',
    };
  }

  private confirmedRoster(side: ClubSide): MatchPlayerSummary[] {
    return (this.match.players ?? []).filter(p => p.confirmado === true && p.teamSide === side && p.player?.atletaUuid);
  }

  private selectedStarters(editable: boolean, ready: boolean, stored: string[]): Set<string> {
    return editable ? new Set(this.draftStarters) : new Set(ready ? stored : []);
  }

  private savedLineup(ready: boolean, complete: boolean, editable: boolean, stored: string[],
                      selectedCount: number, selected: Set<string>): boolean {
    const changed = editable && (stored.length !== selectedCount || stored.some(id => !selected.has(id)));
    return ready && complete && !changed;
  }

  private buildRows(local: boolean, starters: PitchPlayer[]): PitchRow[] {
    const order = ['POR','DEF','MED','DEL','OTR'];
    return (local ? order : [...order].reverse()).map(role => ({
      role, players: starters.filter(p => p.role === role).sort((a,b)=>a.name.localeCompare(b.name,'es')),
    })).filter(row => row.players.length);
  }

  private sideName(local: boolean): string {
    return this.match.matchTeams?.find(t => t.esLocal === local)?.team?.nombre ?? (local ? 'Local' : 'Visita');
  }

  private sideKitColor(local: boolean): string {
    return (local ? this.match.homeKitColor : this.match.awayKitColor) || 'Sin color registrado';
  }

  private mapPlayer(p: MatchPlayerSummary): PitchPlayer {
    const position = p.position?.nombre ?? 'Sin posición';
    const plain = position.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    const role = /PORTERO|ARQUERO/.test(plain) ? 'POR' : /DEFEN|CENTRAL|LATERAL/.test(plain) ? 'DEF'
      : /MEDIO|VOLANTE|CARRIL/.test(plain) ? 'MED' : /DELANT|ATAQUE|EXTREMO/.test(plain) ? 'DEL' : 'OTR';
    return {id:p.player!.atletaUuid,name:p.player!.alias,position,role,captain:p.rol==='CAPITAN',played:p.played ?? null};
  }
  shortName(name: string): string {
    if (name.length <= 13) return name;
    const parts = name.trim().split(/\s+/);
    return parts.length > 1 ? parts[0].slice(0,9) + ' ' + parts[parts.length - 1][0] + '.' : '…' + name.slice(-11);
  }
  trackSide = (_:number, side:PitchSide) => side.side;
  trackRole = (_:number, row:PitchRow) => row.role;
  trackPlayer = (_:number, player:PitchPlayer) => player.id;
}
