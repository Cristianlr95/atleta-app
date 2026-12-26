import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { TeamLeaderboardEntry } from 'src/app/features/teams/models/team.models';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { LeaderboardEntry, LeaderboardPosition, RoleType } from '../models/rating.models';
import { RatingsApiService } from './ratings-api.service';

export interface LeaderboardViewEntry {
  goalsScored?: number | null;
  assistsMade?: number | null;
  goalsForRole?: number | null;
  assistsForRole?: number | null;
  mvpCount?: number | null;
  mvpForRole?: number | null;
  recentResults?: ReadonlyArray<'G' | 'E' | 'P'> | null;
  resultsForRole?: ReadonlyArray<'G' | 'E' | 'P'> | null;
  rank: number;
  rated?: boolean;
  playerProfileId?: string;
  alias: string;
  scoreText: string;
  metaText?: string;
  roleText?: string;
  matchesPlayed?: number;
}

export interface LeaderboardViewSnapshot {
  rows: LeaderboardViewEntry[];
  position: LeaderboardPosition | null;
}

@Injectable({ providedIn: 'root' })
export class LeaderboardService {
  private readonly ratingsApiService = inject(RatingsApiService);
  private readonly teamApiService = inject(TeamApiService);

  getPlatformSnapshot(roleType?: RoleType): Observable<LeaderboardViewSnapshot> {
    return this.ratingsApiService.getLeaderboardSnapshot(roleType).pipe(
      map((result) => Array.isArray(result)
        ? { rows: this.toView(result, roleType ?? 'OVR'), position: null }
        : { rows: this.toView(result.entries, roleType ?? 'OVR'), position: result.position }),
    );
  }

  getTeamSnapshot(teamId: number, viewerId: string | null): Observable<LeaderboardViewSnapshot> {
    return this.teamApiService.getLeaderboard(teamId).pipe(
      map((entries) => {
        const eligible = entries.filter((entry) => entry.rated && entry.score !== null);
        const viewer = eligible.find((entry) => entry.playerProfileId === viewerId);
        return {
          rows: this.toTeamView(entries).map((row, index) => ({ ...row, rated: entries[index].rated })),
          position: {
            rank: viewer?.rank ?? null,
            score: viewer?.score ?? null,
            totalEligible: eligible.length,
            unrankedReason: viewer ? null : 'NO_ELIGIBLE_TEAM_RATING',
          },
        };
      }),
    );
  }

  getOverallLeaderboard(): Observable<LeaderboardViewEntry[]> {
    return this.ratingsApiService.getLeaderboardOverall().pipe(
      map((entries) => this.toView(entries, 'OVR')),
    );
  }

  getRoleLeaderboard(roleType: RoleType): Observable<LeaderboardViewEntry[]> {
    return this.ratingsApiService.getLeaderboardByRole(roleType).pipe(
      map((entries) => this.toView(entries, roleType)),
    );
  }

  getTeamOverallLeaderboard(teamId: number): Observable<LeaderboardViewEntry[]> {
    return this.teamApiService.getLeaderboard(teamId).pipe(
      map((entries) => this.toTeamView(entries)),
    );
  }

  private toTeamView(entries: TeamLeaderboardEntry[]): LeaderboardViewEntry[] {
    return entries.map((entry) => ({
        rank: entry.rank,
        playerProfileId: entry.playerProfileId,
        alias: entry.alias,
        scoreText: entry.rated && entry.score !== null
          ? `${entry.score.toFixed(1)} OVR`
          : 'Sin rating',
        metaText: entry.rated ? `${entry.matchesPlayed} partidos` : 'Aun sin partidos puntuados',
        matchesPlayed: entry.matchesPlayed,
        ...(entry.goalsScored !== undefined ? { goalsScored: entry.goalsScored } : {}),
        ...(entry.assistsMade !== undefined ? { assistsMade: entry.assistsMade } : {}),
        ...(entry.mvpCount !== undefined ? { mvpCount: entry.mvpCount } : {}),
        ...(entry.recentResults !== undefined ? { recentResults: this.mapResults(entry.recentResults) } : {}),
      }));
  }

  private toView(entries: LeaderboardEntry[], label: string): LeaderboardViewEntry[] {
    return [...entries]
      .sort((a, b) => b.score - a.score)
      .map((entry, index) => ({
        rank: index + 1,
        playerProfileId: entry.playerProfileId || entry.playerId,
        alias: entry.alias || entry.name || `Jugador ${index + 1}`,
        scoreText: `${entry.score.toFixed(1)} ${label}`,
        metaText: entry.matchesPlayed !== undefined ? `${entry.matchesPlayed} partidos` : undefined,
        roleText: entry.roleType ? this.roleLabel(entry.roleType) : undefined,
        matchesPlayed: entry.matchesPlayed,
        ...(entry.goalsScored !== undefined ? { goalsScored: entry.goalsScored } : {}),
        ...(entry.assistsMade !== undefined ? { assistsMade: entry.assistsMade } : {}),
        ...(entry.goalsForRole !== undefined && label !== 'OVR' ? { goalsForRole: entry.goalsForRole } : {}),
        ...(entry.assistsForRole !== undefined && label !== 'OVR' ? { assistsForRole: entry.assistsForRole } : {}),
        ...(entry.mvpCount !== undefined ? { mvpCount: entry.mvpCount } : {}),
        ...(entry.mvpForRole !== undefined && label !== 'OVR' ? { mvpForRole: entry.mvpForRole } : {}),
        ...(entry.recentResults !== undefined ? { recentResults: this.mapResults(entry.recentResults) } : {}),
        ...(entry.resultsForRole !== undefined && label !== 'OVR' ? { resultsForRole: this.mapResults(entry.resultsForRole) } : {}),
      }));
  }

  private mapResults(results: ReadonlyArray<'VICTORIA' | 'EMPATE' | 'DERROTA'> | null): Array<'G' | 'E' | 'P'> | null {
    if (!results || !results.every(result => result === 'VICTORIA' || result === 'EMPATE' || result === 'DERROTA')) return null;
    return results.map(result => ({ VICTORIA: 'G', EMPATE: 'E', DERROTA: 'P' })[result] as 'G' | 'E' | 'P');
  }

  private roleLabel(role: RoleType): string {
    return {
      ATAQUE: 'Ataque',
      MEDIOCAMPO: 'Mediocampo',
      CARRILERO: 'Carrilero',
      DEFENSA: 'Defensa',
      ARQUERO: 'Arquero',
      DT: 'Dirección técnica',
    }[role];
  }
}
