import { countConfirmedGoalEvents, resolveVerifiedOpponentLabel } from './match-history-insights.util';
import type { MatchEventSummary, MatchPlayerSummary, MatchTeamSummary } from '../models/match.models';

describe('match history insights', () => {
  const home = { id: 1, nombre: 'Local' };
  const away = { id: 2, nombre: ' Visita ' };
  const player = { atletaUuid: 'p1', alias: 'Jugador' };
  const other = { atletaUuid: 'p2', alias: 'Otro' };
  const teams: MatchTeamSummary[] = [
    { id: 11, esLocal: true, goles: 3, team: home },
    { id: 12, esLocal: false, goles: 2, team: away },
  ];
  const participant: MatchPlayerSummary = { id: 1, confirmado: true, team: home, teamSide: 'LOCAL', player };

  it('counts only goals confirmed by both captains, preserving scorer and assist attribution', () => {
    const goal: MatchEventSummary = { id: 1, eventType: 'GOL', player, assistPlayer: other, confirmedByLocal: true, confirmedByVisitante: true };
    const events: MatchEventSummary[] = [
      goal,
      { ...goal, id: 2, player: other, assistPlayer: player },
      { ...goal, id: 3, confirmedByLocal: false },
      { ...goal, id: 4, confirmedByVisitante: false },
      { ...goal, id: 5, eventType: 'ASISTENCIA' },
      { ...goal, id: 6, player: undefined, assistPlayer: undefined },
      { ...goal, id: 7, confirmedByVisitante: undefined },
    ];
    expect(countConfirmedGoalEvents(events, 'p1', 'player')).toBe(1);
    expect(countConfirmedGoalEvents(events, 'p1', 'assistPlayer')).toBe(1);
    expect(countConfirmedGoalEvents(events, 'unknown', 'player')).toBe(0);
    expect(countConfirmedGoalEvents([], 'p1', 'assistPlayer')).toBe(0);
  });

  it('resolves unique opponents for both sides; trims labels', () => {
    expect(resolveVerifiedOpponentLabel(false, teams, participant, 'LOCAL')).toBe('Visita');
    expect(resolveVerifiedOpponentLabel(false, teams, { ...participant, team: away, teamSide: 'VISITA' }, 'VISITA')).toBe('Local');
    expect(resolveVerifiedOpponentLabel(false, teams, { ...participant, teamSide: undefined }, 'LOCAL')).toBe('Visita');
  });

  it('rejects internal matches, absent/conflicting sides and missing participants', () => {
    expect(resolveVerifiedOpponentLabel(true, teams, participant, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, teams, participant, null)).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, teams, undefined, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, teams, { ...participant, team: undefined }, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, teams, participant, 'VISITA')).toBeUndefined();
  });

  it('rejects absent, ambiguous, same-team, unrelated and empty-label rivals', () => {
    expect(resolveVerifiedOpponentLabel(false, [teams[0]], participant, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, [teams[1]], participant, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, [...teams, teams[1]], participant, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, [teams[0], { ...teams[1], team: home }], participant, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, teams, { ...participant, team: { id: 3, nombre: 'Otro' } }, 'LOCAL')).toBeUndefined();
    expect(resolveVerifiedOpponentLabel(false, [teams[0], { ...teams[1], team: { ...away, nombre: ' ' } }], participant, 'LOCAL')).toBeUndefined();
    // API data may be incomplete despite declared types; do not invent a rival label.
    const missingName = { id: 2 } as typeof away;
    expect(resolveVerifiedOpponentLabel(false, [teams[0], { ...teams[1], team: missingName }], participant, 'LOCAL')).toBeUndefined();
  });
});
