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
    const roster = (this.match.players ?? []).filter(p => p.confirmado === true && p.teamSide === side && p.player?.atletaUuid);
    const stored = roster.filter(p => p.starter === true).map(p => p.player!.atletaUuid);
    const ready = !!(local ? this.match.homeLineupReady : this.match.awayLineupReady);
    const editable = this.editable && this.managedSide === side;
    const selected = editable ? new Set(this.draftStarters) : new Set(ready ? stored : []);
    const selectedPlayers = roster.filter(p => selected.has(p.player!.atletaUuid));
    const complete = selectedPlayers.length === this.required;
    const changed = editable && (stored.length !== selectedPlayers.length || stored.some(id => !selected.has(id)));
    const saved = ready && complete && !changed;
    const starters = selectedPlayers.map(p => this.mapPlayer(p));
    const bench = roster.filter(p => !selected.has(p.player!.atletaUuid)).map(p => this.mapPlayer(p));
    const order = ['POR','DEF','MED','DEL','OTR'];
    const rows = (local ? order : [...order].reverse()).map(role => ({
      role, players: starters.filter(p => p.role === role).sort((a,b)=>a.name.localeCompare(b.name,'es'))
    })).filter(row => row.players.length);
    return { side, name: this.match.matchTeams?.find(t => t.esLocal === local)?.team?.nombre ?? (local ? 'Local' : 'Visita'),
      kitColor: (local ? this.match.homeKitColor : this.match.awayKitColor) || 'Sin color registrado', rows, starters, bench, ready: saved, complete, editable, status: saved ? 'Guardada' : selectedPlayers.length ? 'Borrador' : 'Por definir' };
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
