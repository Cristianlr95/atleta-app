import { OverallRating } from '../../ratings/models/rating.models';

export interface TeamSummary {
  id: number;
  nombre: string;
  creadorUuid?: string;
  creador?: {
    atletaUuid?: string;
  };
  logoUrl?: string | null;
  anioFundacion?: number | null;
  createdAt?: string;
  stats?: TeamStats | null;
}

export interface TeamStats {
  partidosJugados: number;
  partidosGanados: number;
  partidosEmpatados: number;
  partidosPerdidos: number;
  golesAnotados: number;
  golesRecibidos: number;
  diferenciagoles: number;
  puntos: number;
}

export interface CreateTeamRequest {
  nombre: string;
  creadorUuid: string;
  logoUrl?: string;
  anioFundacion?: number;
}

export interface TeamCaptainResponse {
  teamId: number;
  captainPlayerUuid: string;
}

export interface TeamActiveMember {
  teamMatches?: number | null;
  teamAssists?: number | null;
  totalAssists?: number | null;
  teamGoals?: number | null;
  totalGoals?: number | null;
  playerUuid: string;
  alias: string;
  rol: 'JUGADOR' | 'CAPITAN' | 'DT';
  esDt?: boolean;
  primaryPositionId: number | null;
  primaryPositionName: string | null;
  ovr?: number | null;
}

export type TeamRosterRating = Pick<OverallRating, 'hybridOVR' | 'totalMatchesPlayed' | 'roleBreakdown'>;

export interface TeamRosterEnrichmentMember {
  playerUuid: string;
  pictureUrl: string | null;
  rating: TeamRosterRating | null;
  ratingStatus: 'rated' | 'unrated' | 'unavailable';
  ratingUnavailable: boolean;
}

export interface TeamRosterEnrichment {
  teamId: number;
  members: TeamRosterEnrichmentMember[];
}

export function teamMemberRoleLabel(member: TeamActiveMember): string {
  if (member.rol === 'DT') return 'DT';
  const role = member.rol === 'CAPITAN' ? 'Capitán' : 'Jugador';
  return member.esDt ? `${role} y DT` : role;
}

export interface TeamLeaderboardEntry {
  goalsScored?: number | null;
  assistsMade?: number | null;
  mvpCount?: number | null;
  recentResults?: ReadonlyArray<'VICTORIA' | 'EMPATE' | 'DERROTA'> | null;
  rank: number;
  playerProfileId: string;
  alias: string;
  score: number | null;
  matchesPlayed: number;
  rated: boolean;
}

export interface TeamExternalRecord {
  teamId: number;
  teamName: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
}
