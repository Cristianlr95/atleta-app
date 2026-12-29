import { MatchHistoryViewItem } from 'src/app/features/matches/services/match-history.service';
import { MatchType } from 'src/app/features/matches/models/progressive-match.models';
import { buildHomeActivity } from './home-activity.util';

describe('buildHomeActivity', () => {
  it('returns an onboarding activity when history is empty', () => {
    expect(buildHomeActivity([])).toEqual([
      { id: 'activity-1', text: 'Completa tu primer partido para desbloquear actividad reciente.', variant: 'xp' },
    ]);
  });

  it('describes the latest finished win without inventing XP', () => {
    const [item] = buildHomeActivity([history({ outcome: 'GANADO', scoreLabel: '3 - 1' })]);

    expect(item.text).toBe('Tu equipo ganó 3 - 1 en tu último partido.');
    expect(item.variant).toBe('rank');
    expect(item.text).not.toContain('XP');
  });

  it('describes draw and loss outcomes accurately', () => {
    const [draw] = buildHomeActivity([history({ outcome: 'EMPATADO', scoreLabel: '2 - 2' })]);
    const [loss] = buildHomeActivity([history({ outcome: 'PERDIDO', scoreLabel: '0 - 1' })]);

    expect(draw.text).toBe('Tu equipo empató 2 - 2 en tu último partido.');
    expect(loss.text).toBe('Tu equipo perdió 0 - 1 en tu último partido.');
    expect(draw.variant).toBe('match');
    expect(loss.variant).toBe('match');
  });

  it('prioritizes MVP when the latest finished match has MVP evidence', () => {
    const [item] = buildHomeActivity([history({ outcome: 'GANADO', mvpLabel: 'Si' })]);

    expect(item.text).toBe('MVP · Partido #1 · 23/06/2026');
    expect(item.variant).toBe('mvp');
  });

  it('distinguishes MVP awards by real match id, date, and verified rival', () => {
    const items = buildHomeActivity([
      history({ id: 28, scheduledAtEpoch: 28, mvpLabel: 'Si', dateLabel: '23/06/2026', opponentLabel: 'Atleta QA Visita' }),
      history({ id: 27, scheduledAtEpoch: 27, mvpLabel: 'Si', dateLabel: '24/05/2026', opponentLabel: 'Rival FC' }),
      history({ id: 26, scheduledAtEpoch: 26, mvpLabel: 'Si', dateLabel: '12/04/2026' }),
    ]);
    expect(items.map(item => item.variant)).toEqual(['mvp', 'mvp', 'mvp']);
    expect(items[0].text).toContain('#28');
    expect(items[0].text).toContain('Atleta QA Visita');
    expect(items[0].text).toContain('23/06/2026');
    expect(items[1].text).toContain('#27');
    expect(items[1].text).toContain('Rival FC');
    expect(items[1].text).toContain('24/05/2026');
    expect(items[2].text).toContain('#26');
    expect(items[2].text).not.toContain('N/D');
  });

  it('does not present unfinished or unplayed records as MVP awards', () => {
    const rows = buildHomeActivity([
      history({ id: 2, mvpLabel: 'Si', status: 'INICIADO', displayStatusKey: 'LIVE', played: false, outcome: null }),
      history({ id: 1, mvpLabel: 'Si', played: false, outcome: null }),
    ]);
    expect(rows.every(item => item.variant !== 'mvp')).toBeTrue();
  });

  it('labels older awarded wins as MVP, avoiding an MVP icon on an unrelated win message', () => {
    const items = buildHomeActivity([
      history({ id: 2, scheduledAtEpoch: 2, mvpLabel: 'No', outcome: 'GANADO' }),
      history({ id: 1, scheduledAtEpoch: 1, mvpLabel: 'Si', outcome: 'GANADO' }),
    ]);
    expect(items[0].variant).toBe('rank');
    expect(items[1].variant).toBe('mvp');
    expect(items[1].text).toContain('MVP');
  });

  it('does not claim a result for unfinished latest matches', () => {
    const [item] = buildHomeActivity([
      history({
        displayStatusKey: 'LIVE',
        statusLabel: 'En juego',
        outcome: null,
        scheduledAtEpoch: 2,
      }),
    ]);

    expect(item.text).toBe('Partido en juego (5 vs 5).');
    expect(item.variant).toBe('match');
  });
});

function history(overrides: Partial<MatchHistoryViewItem>): MatchHistoryViewItem {
  return {
    id: 1,
    scheduledAtEpoch: 1,
    modality: 'CINCO_VS_CINCO',
    matchType: MatchType.FRIENDLY,
    typeLabel: 'Amistoso',
    status: 'FINALIZADO',
    displayStatusKey: 'FINISHED',
    played: true,
    modalityLabel: '5 vs 5',
    dateLabel: '23/06/2026',
    statusLabel: 'Finalizado',
    outcome: 'GANADO',
    teamLabel: 'Local',
    positionLabel: 'Delantero',
    minutesPlayedLabel: '90',
    goals: 0,
    assists: 0,
    matchRatingLabel: 'N/D',
    mvpLabel: 'No',
    scoreLabel: '1 - 0',
    ...overrides,
  };
}
