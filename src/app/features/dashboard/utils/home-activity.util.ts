import { MatchHistoryViewItem } from 'src/app/features/matches/services/match-history.service';

export interface HomeActivityItem {
  id: string;
  text: string;
  variant: 'xp' | 'mvp' | 'rank' | 'match';
}

export function buildHomeActivity(history: MatchHistoryViewItem[]): HomeActivityItem[] {
  const top = [...history]
    .sort((a, b) => (b.scheduledAtEpoch ?? 0) - (a.scheduledAtEpoch ?? 0))
    .slice(0, 4);

  if (top.length === 0) {
    return [
      { id: 'activity-1', text: 'Completa tu primer partido para desbloquear actividad reciente.', variant: 'xp' },
    ];
  }

  return top.map((item, index) => buildActivityItem(item, index));
}

function buildActivityItem(item: MatchHistoryViewItem, index: number): HomeActivityItem {
  const isMostRecent = index === 0;
  const mvp = item.played && item.displayStatusKey === 'FINISHED' && item.mvpLabel === 'Si';
  const score = item.scoreLabel === 'N/D' ? '' : ` ${item.scoreLabel}`;

  if (mvp) {
    const opponent = item.opponentLabel ? ` vs. ${item.opponentLabel}` : '';
    const date = item.scheduledAtEpoch != null && item.dateLabel
      ? ` · ${item.dateLabel}`
      : '';
    return {
      id: `activity-${item.id}`,
      text: `MVP · Partido #${item.id}${opponent}${date}`,
      variant: 'mvp',
    };
  }

  if (isMostRecent && item.displayStatusKey === 'FINISHED') {
    if (item.outcome === 'GANADO') {
      return {
        id: `activity-${item.id}`,
        text: `Tu equipo ganó${score} en tu último partido.`,
        variant: 'rank',
      };
    }

    if (item.outcome === 'EMPATADO') {
      return {
        id: `activity-${item.id}`,
        text: `Tu equipo empató${score} en tu último partido.`,
        variant: 'match',
      };
    }

    if (item.outcome === 'PERDIDO') {
      return {
        id: `activity-${item.id}`,
        text: `Tu equipo perdió${score} en tu último partido.`,
        variant: 'match',
      };
    }

    return {
      id: `activity-${item.id}`,
      text: `Partido finalizado (${item.modalityLabel}) pendiente de estadísticas completas.`,
      variant: 'match',
    };
  }

  return {
    id: `activity-${item.id}`,
    text:
      item.outcome === 'GANADO'
        ? `Tu equipo ganó${score} en un partido reciente.`
        : `Partido ${item.statusLabel.toLowerCase()} (${item.modalityLabel}).`,
    variant: item.outcome === 'GANADO' ? 'rank' : 'match',
  };
}
