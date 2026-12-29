import { MatchModality, PlayerMatchHistoryItem } from './match.models';

export function confirmedPlayerUuids(match: PlayerMatchHistoryItem): Set<string> {
  const confirmed = new Set<string>();
  for (const participation of match.players ?? []) {
    const uuid = participation.player?.atletaUuid;
    if (uuid && participation.confirmado === true && (!match.clubChallengeStatus || match.estado !== 'FINALIZADO' || participation.played === true)) {
      confirmed.add(uuid);
    }
  }

  // MatchRosterPolicy reserves a slot for the creator, even for legacy unconfirmed rows.
  const creatorUuid = match.creador?.atletaUuid;
  if (creatorUuid && !match.clubChallengeStatus) {
    confirmed.add(creatorUuid);
  }
  return confirmed;
}

export function requiredConfirmedPlayers(modality: MatchModality): number {
  if (modality === 'SEIS_VS_SEIS') {
    return 12;
  }
  return modality === 'SIETE_VS_SIETE' ? 14 : 10;
}
