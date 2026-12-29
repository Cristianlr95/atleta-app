import type { MatchResponse, MatchPlayerSummary, MatchTeamSummary } from '../models/match.models';
import { MatchStatus, MatchType, MatchSize, MatchGenderCategory } from '../models/progressive-match.models';
import { mapApiMatchSnapshot } from './match-api-mapping.util';

const local = { id: 10, nombre: 'Local' };
const away = { id: 20, nombre: 'Visita' };
const teams: MatchTeamSummary[] = [
  { id: 1, esLocal: true, goles: 2, team: local },
  { id: 2, esLocal: false, goles: 1, team: away },
];
const player = (id: number, uuid: string, team?: typeof local,
  teamSide?: MatchPlayerSummary['teamSide']): MatchPlayerSummary => ({
    id, player: { atletaUuid: uuid, alias: uuid }, team, teamSide,
  });
const base: MatchResponse = {
  id: 9, modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: '2026-12-31T20:00:00',
  estado: 'CREADO',
};
const snapshot = (homeIds: string[], awayIds: string[]) => ({
  homeIds, awayIds, updatedAt: '2026-12-30', homeFormationId: 'h', awayFormationId: 'a',
});

describe('mapApiMatchSnapshot', () => {
  it('preserves missing legacy fields and safe display defaults', () => {
    const result = mapApiMatchSnapshot(base, {}, MatchStatus.CREATED);
    expect(result.id).toBe('match-9');
    expect(result.creatorUuid).toBe('unknown');
    expect(result.creatorName).toBe('Organizador');
    expect(result.team).toEqual({ id: 0, name: 'Equipo' });
    expect(result.homePlayers).toEqual([]);
    expect(result.awayPlayers).toEqual([]);
    expect(result.location).toBe('Cancha por definir');
    expect(result.latitude).toBeUndefined();
    expect(result.longitude).toBeUndefined();
    expect(result.genderCategory).toBe(MatchGenderCategory.MIXED);
    expect(result.type).toBe(MatchType.FRIENDLY);
    expect(result.modality).toBe(MatchSize.FIVE_VS_FIVE);
    expect(result.rotativeGoalkeeper).toBeFalse();
    expect(result.maxPlayers).toBe(10);
    expect(result.minRequired).toBe(10);
    expect(result.closePending).toBeFalse();
    expect(result.finalScoreLocal).toBeUndefined();
    expect(result.mvpUserUuid).toBeUndefined();
  });

  it('maps authoritative backend result and all tactical fields without truthiness loss', () => {
    const response: MatchResponse = {
      ...base, matchTeams: teams, modalidad: 'SIETE_VS_SIETE', matchType: MatchType.POINTS,
      estado: 'FINALIZADO', categoriaGenero: 'SOLO_MUJERES', rotativeGoalkeeper: true,
      creador: { atletaUuid: 'creator', alias: 'Creator' },
      players: [player(1, 'p', local)],
      latitud: 0, longitud: -73.1234567, startedAt: 'start', finalizedAt: 'end', closePending: true,
      finalScoreLocal: 0, finalScoreAway: 3, mvpUser: { atletaUuid: 'p', alias: 'P' },
      mvpVotingClosedAt: 'vote-end', homeKitColor: 'Blanco', awayKitColor: 'Azul',
      clubChallengeStatus: 'ACCEPTED', homeLineupReady: true, awayLineupReady: false,
      homeParticipationConfirmed: false, awayParticipationConfirmed: true,
    };
    const result = mapApiMatchSnapshot(response,
      { persisted: snapshot(['p'], []) }, MatchStatus.FINISHED);
    expect(result.creatorUuid).toBe('creator');
    expect(result.creatorName).toBe('Creator');
    expect(result.team).toEqual({ id: 10, name: 'Local' });
    expect(result.awayTeamName).toBe('Visita');
    expect(result.awayTeamId).toBe(20);
    expect(result.location).toBe('Lat/Lng: 0.000000, -73.123457');
    expect(result.status).toBe(MatchStatus.FINISHED);
    expect(result.minRequired).toBe(14);
    expect(result.maxPlayers).toBe(14);
    expect(result.genderCategory).toBe(MatchGenderCategory.WOMEN_ONLY);
    expect(result.rotativeGoalkeeper).toBeTrue();
    expect(result.invitedCount).toBe(1);
    for (const key of ['startedAt', 'finalizedAt', 'closePending', 'finalScoreLocal', 'finalScoreAway',
      'mvpVotingClosedAt', 'homeKitColor', 'awayKitColor', 'clubChallengeStatus', 'homeLineupReady',
      'awayLineupReady', 'homeParticipationConfirmed', 'awayParticipationConfirmed'] as const) {
      expect(result[key]).toBe(response[key]);
    }
    expect(result.mvpUserUuid).toBe('p');
    expect(result.mvpUserAlias).toBe('P');
  });

  it('resolves creator per field: creator, captain, existing, active session, default', () => {
    const existing = mapApiMatchSnapshot({ ...base, matchType: MatchType.INTERNAL, matchTeams: teams,
      creador: { atletaUuid: 'old', alias: 'Old' } }, {}, MatchStatus.CREATED);
    const captain = { ...player(1, 'cap'), rol: 'CAPITAN' as const };
    const response = { ...base, players: [captain] };
    const context = { existing, sessionUser: { atletaUuid: 'session', nombre: 'Session' } };
    const result = mapApiMatchSnapshot(response, context, MatchStatus.CREATED);
    expect(result.creatorUuid).toBe('cap');
    expect(result.creatorName).toBe('cap');
    expect(result.type).toBe(MatchType.INTERNAL);
    expect(result.awayTeamName).toBe('Visita');
    expect(mapApiMatchSnapshot(base, context, MatchStatus.CREATED).creatorUuid).toBe('old');
    expect(mapApiMatchSnapshot(base, { sessionUser: context.sessionUser }, MatchStatus.CREATED).creatorName).toBe('Session');
    expect(mapApiMatchSnapshot({ ...base, creador: { atletaUuid: '', alias: '' }, players: [captain] },
      context, MatchStatus.CREATED).creatorUuid).toBe('');
    const partial = { id: 2, esLocal: false, goles: 0, team: away };
    const six = mapApiMatchSnapshot({ ...base, matchTeams: [partial], modalidad: 'SEIS_VS_SEIS',
      longitud: NaN }, context, MatchStatus.CREATED);
    expect(six.team).toEqual({ id: 20, name: 'Visita' });
    expect(six.maxPlayers).toBe(12);
    expect(six.location).toBe('Cancha por definir');
  });

  it('prioritizes external club membership over conflicting side or saved roster', () => {
    const players = [
      player(1, 'l1', local, 'VISITA'), player(2, 'l2', local), player(3, 'a1', away, 'LOCAL'),
      player(4, 'a2', away), player(5, 'unassigned'), player(6, 'l2', local),
    ];
    const result = mapApiMatchSnapshot({ ...base, matchType: MatchType.FRIENDLY, matchTeams: teams, players },
      { persisted: snapshot(['l2', 'a1', 'unassigned'], ['a2', 'l1']) }, MatchStatus.CREATED);
    expect(result.homePlayers.map(p => p.uuid)).toEqual(['l2', 'l1']);
    expect(result.awayPlayers.map(p => p.uuid)).toEqual(['a2', 'a1']);
    expect(result.homeFormationId).toBe('h');
    expect(result.awayFormationId).toBe('a');
  });

  it('uses saved lineup for internal/legacy fixtures lacking backend sides, preserving saved order', () => {
    const players = [player(1, 'p1', local), player(2, 'p2', local), player(3, 'p3', away)];
    const result = mapApiMatchSnapshot({ ...base, matchType: MatchType.INTERNAL, matchTeams: teams, players },
      { persisted: snapshot(['p2'], ['p3', 'p1', 'missing']) }, MatchStatus.CREATED);
    expect(result.homePlayers.map(p => p.uuid)).toEqual(['p2']);
    expect(result.awayPlayers.map(p => p.uuid)).toEqual(['p3', 'p1']);
    expect(result.awayPlayers.map(p => p.teamId)).toEqual([20, 10]);
  });

  it('orders backend sides and restores missing internal assignments without overriding confirmed sides', () => {
    const players = [
      player(1, 'l1', local, 'LOCAL'), player(2, 'a1', local, 'VISITA'),
      player(3, 'saved-l'), player(4, 'l2', local, 'LOCAL'), player(5, 'saved-a', local),
    ];
    const result = mapApiMatchSnapshot({ ...base, matchType: MatchType.INTERNAL, matchTeams: teams, players },
      { persisted: snapshot(['saved-l', 'l2', 'a1'], ['saved-a', 'l1']) }, MatchStatus.CREATED);
    expect(result.homePlayers.map(p => p.uuid)).toEqual(['l2', 'l1', 'saved-l']);
    expect(result.awayPlayers.map(p => p.uuid)).toEqual(['a1', 'saved-a']);
    expect(result.homePlayers.map(p => p.teamId)).toEqual([10, 10, 10]);
    expect(result.awayPlayers.map(p => p.teamId)).toEqual([10, 20]);
  });

  it('retains raw missing-player fallback and does not mutate backend or snapshot input', () => {
    const response: MatchResponse = { ...base, matchType: MatchType.INTERNAL, matchTeams: teams,
      players: [{ id: 1, team: local, teamSide: 'LOCAL' }, { id: 2, team: away, teamSide: 'VISITA' }] };
    const persisted = snapshot(['unknown'], ['unknown']);
    const before = JSON.stringify([response, persisted]);
    const result = mapApiMatchSnapshot(response, { persisted }, MatchStatus.CREATED);
    expect(result.homePlayers).toEqual([{ uuid: 'player-1', name: 'Jugador', gender: undefined,
      position: 'Sin posicion', role: 'JUGADOR', teamId: 10 }]);
    expect(result.awayPlayers[0].uuid).toBe('player-2');
    expect(JSON.stringify([response, persisted])).toBe(before);
  });

  it('keeps stable order of unsaved backend players and falls back to player team when club id is absent', () => {
    const players = [
      player(1, 'unsaved-first', local, 'LOCAL'),
      player(2, 'saved', local, 'LOCAL'),
      player(3, 'unsaved-last', local, 'LOCAL'),
      player(4, 'bench', { id: 99, nombre: 'Legacy' }),
    ];
    const result = mapApiMatchSnapshot({ ...base, matchTeams: [teams[0]], matchType: MatchType.INTERNAL, players },
      { persisted: snapshot(['saved'], ['bench']) }, MatchStatus.CREATED);
    expect(result.homePlayers.map(p => p.uuid)).toEqual(['saved', 'unsaved-first', 'unsaved-last']);
    expect(result.awayPlayers.map(p => p.uuid)).toEqual(['bench']);
    expect(result.awayPlayers[0].teamId).toBe(99);
  });

  it('preserves empty API strings, zero ids, and the first stored order position', () => {
    // API boundary may be incomplete; nullish defaults do not replace empty strings.
    const empty = { ...player(1, '', local, 'LOCAL'), position: { id: 1, nombre: '' }, rol: '' as MatchPlayerSummary['rol'] };
    const zeroIdTeam = { id: 0, nombre: 'Legacy zero' };
    const response: MatchResponse = {
      ...base, matchType: MatchType.INTERNAL,
      matchTeams: [{ ...teams[0], team: zeroIdTeam }, teams[1]],
      players: [empty, player(2, 'unsaved', local, 'LOCAL'), player(3, 'legacy', { id: 99, nombre: 'Old' })],
    };
    const result = mapApiMatchSnapshot(response, { persisted: snapshot(['', 'unsaved', 'legacy'], []) }, MatchStatus.CREATED);
    expect(result.homePlayers.map(p => p.uuid)).toEqual(['', 'unsaved', 'legacy']);
    expect(result.homePlayers[0]).toEqual({ uuid: '', name: '', gender: undefined, position: '', role: '' as 'JUGADOR', teamId: 10 });
    expect(result.homePlayers[2].teamId).toBe(0);
  });

  it('distinguishes a one-sided saved legacy lineup from no usable saved lineup', () => {
    const response: MatchResponse = { ...base, matchType: MatchType.INTERNAL, matchTeams: teams,
      players: [player(1, 'l', local), player(2, 'a', away)] };
    const homeOnly = mapApiMatchSnapshot(response, { persisted: snapshot(['a'], []) }, MatchStatus.CREATED);
    expect(homeOnly.homePlayers.map(p => p.uuid)).toEqual(['a']);
    expect(homeOnly.awayPlayers).toEqual([]);
    const awayOnly = mapApiMatchSnapshot(response, { persisted: snapshot([], ['l']) }, MatchStatus.CREATED);
    expect(awayOnly.homePlayers).toEqual([]);
    expect(awayOnly.awayPlayers.map(p => p.uuid)).toEqual(['l']);
  });

  it('keeps external snapshots with no assigned sides governed by original membership fallback', () => {
    // The unrecognized memberships leave the backend-side set empty.
    const response: MatchResponse = { ...base, matchTeams: teams, matchType: MatchType.POINTS,
      players: [player(1, 'unknown', { id: 99, nombre: 'Otro' })] };
    const result = mapApiMatchSnapshot(response, { persisted: snapshot(['unknown'], []) }, MatchStatus.CREATED);
    expect(result.homePlayers).toEqual([]);
    expect(result.awayPlayers).toEqual([]);
  });
});
