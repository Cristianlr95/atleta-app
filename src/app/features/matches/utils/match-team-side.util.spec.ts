import { MatchType } from '../models/progressive-match.models';
import { resolveApiTeamSide, hasDistinctExternalTeams } from './match-team-side.util';

describe('authoritative external team assignment', () => {
  const local = { id: 8, nombre: 'Local' };
  const away = { id: 9, nombre: 'Visita' };

  it('uses external membership even if an explicit side is absent or incorrect', () => {
    expect(resolveApiTeamSide({ id: 1, team: local }, MatchType.FRIENDLY, 8, 9)).toBe('LOCAL');
    expect(resolveApiTeamSide({ id: 2, team: away, teamSide: 'LOCAL' }, MatchType.POINTS, 8, 9)).toBe('VISITA');
    expect(resolveApiTeamSide({ id: 3, team: away }, MatchType.FRIENDLY, 8, 9)).toBe('VISITA');
  });

  it('preserves explicit internal assignments and does not invent a side', () => {
    expect(resolveApiTeamSide({ id: 4, team: local, teamSide: 'VISITA' }, MatchType.INTERNAL, 8, 8)).toBe('VISITA');
    expect(resolveApiTeamSide({ id: 5, team: local }, MatchType.INTERNAL, 8, 8)).toBeUndefined();
    expect(hasDistinctExternalTeams(MatchType.FRIENDLY, 8, undefined)).toBeFalse();
  });
});
