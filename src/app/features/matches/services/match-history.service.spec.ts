import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { RatingHistoryEntry } from '../../ratings/models/rating.models';
import { RatingsApiService } from '../../ratings/services/ratings-api.service';
import { MatchesApiService } from './matches-api.service';
import { MatchHistoryService } from './match-history.service';
import { SocialApiService } from '../../social/services/social-api.service';
import { MatchPlayerSummary, PlayerMatchHistoryItem } from '../models/match.models';
import { MatchType } from '../models/progressive-match.models';

describe('MatchHistoryService', () => {
  let service: MatchHistoryService;
  let matchesApiService: jasmine.SpyObj<MatchesApiService>;
  let ratingsApiService: jasmine.SpyObj<RatingsApiService>;

  beforeEach(() => {
    matchesApiService = jasmine.createSpyObj<MatchesApiService>('MatchesApiService', [
      'getByPlayerOrCreator',
      'getByPlayer',
      'getById',
    ]);
    ratingsApiService = jasmine.createSpyObj<RatingsApiService>('RatingsApiService', ['getHistory']);

    TestBed.configureTestingModule({
      providers: [
        MatchHistoryService,
        { provide: MatchesApiService, useValue: matchesApiService },
        { provide: RatingsApiService, useValue: ratingsApiService },
        {
          provide: SocialApiService,
          useValue: {
            getMatchInvites: () => of([]),
          },
        },
      ],
    });

    service = TestBed.inject(MatchHistoryService);
  });

  it('propagates a failed ratings history when profile statistics require it', (done) => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([]));
    ratingsApiService.getHistory.and.returnValue(throwError(() => ({ status: 500 })));
    service.getPlayerHistory('ath-1', { requireRatings: true }).subscribe({
      next: () => done.fail('A statistics failure must not become an empty history'),
      error: error => { expect(error.status).toBe(500); done(); },
    });
  });

  it('preserves the existing optional ratings fallback for other callers', (done) => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([]));
    ratingsApiService.getHistory.and.returnValue(throwError(() => ({ status: 500 })));
    service.getPlayerHistory('ath-1').subscribe(history => { expect(history).toEqual([]); done(); });
  });

  it('does not count invalid matches as outcomes even if they have result data', (done) => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(
      of([
        {
          id: 10,
          modalidad: 'CINCO_VS_CINCO',
          fechaHoraProgramada: '2026-03-19T10:00:00',
          estado: 'INVALIDO',
          resultado: 'GANADO',
          finalScoreLocal: 3,
          finalScoreAway: 1,
          players: [],
        },
      ]),
    );
    ratingsApiService.getHistory.and.returnValue(of([buildRatingHistory(10, 'GANADO')]));

    service.getPlayerHistory('ath-1').subscribe((history) => {
      expect(history[0].status).toBe('INVALIDO');
      expect(history[0].outcome).toBeNull();
      done();
    });
  });

  const athlete = { atletaUuid: 'other-athlete', alias: 'Visita' };
  const participant: MatchPlayerSummary = {
    id: 1,
    player: athlete,
    confirmado: true,
    teamSide: 'VISITA',
    team: { id: 2, nombre: 'Visita' },
    position: { id: 1, nombre: 'Ataque' },
  };

  function finalized(id: number, overrides: Partial<PlayerMatchHistoryItem> = {}): PlayerMatchHistoryItem {
    return {
      id,
      modalidad: 'CINCO_VS_CINCO',
      matchType: MatchType.INTERNAL,
      estado: 'FINALIZADO',
      fechaHoraProgramada: '2026-03-19T10:00:00',
      finalScoreLocal: 0,
      finalScoreAway: 0,
      players: [participant],
      events: [],
      ...overrides,
    };
  }

  it('supplies one deduplicated match list to both the agenda and history', async () => {
    const players = Array.from({ length: 9 }, (_, index): MatchPlayerSummary => ({
      id: index + 1, confirmado: true, player: { atletaUuid: 'player-' + index, alias: 'Jugador' },
    }));
    const match = finalized(1, { estado: 'CREADO', players: [...players, players[0]] });
    const withCreator = { ...match, id: 2, creador: athlete };
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([match, match, withCreator]));
    ratingsApiService.getHistory.and.returnValue(of([]));

    const { matches, history } = await firstValueFrom(service.getPlayerMatchContext(athlete.atletaUuid));
    expect(matches.map(item => item.id)).toEqual([1, 2]);
    expect(matchesApiService.getByPlayerOrCreator).toHaveBeenCalledOnceWith(athlete.atletaUuid);
    expect(history.map(item => item.displayStatusKey)).toEqual(['CREATED', 'CONFIRMED']);
  });

  it('keeps pending closure distinct and ignores results without effective participation', async () => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([
      finalized(1, { estado: 'INICIADO', closePending: true, resultado: 'GANADO' }),
      finalized(2, { players: [], resultado: 'GANADO' }),
      finalized(3, { players: [{ ...participant, confirmado: false, rol: 'CAPITAN' }], creador: athlete }),
      finalized(4, { players: [{ ...participant, id: -4 }] }),
      finalized(5, { players: [{ ...participant, teamSide: undefined, team: undefined, position: undefined }] }),
    ]));
    ratingsApiService.getHistory.and.returnValue(of([buildRatingHistory(1, 'GANADO')]));

    const history = await firstValueFrom(service.getPlayerHistory(athlete.atletaUuid));
    expect(history[0].displayStatusKey).toBe('CLOSE_PENDING');
    expect(history[0].statusLabel).toBe('Cierre pendiente');
    expect(history.map(item => item.outcome)).toEqual([null, null, null, null, null]);
    expect(history.every(item => item.goals === null)).toBeTrue();
  });

  it('uses the athlete being viewed and preserves score rules across match types', async () => {
    const teams = [
      { id: 11, esLocal: true, goles: 1, team: { id: 1, nombre: 'Local' } },
      { id: 12, esLocal: false, goles: 2, team: participant.team },
    ];
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([
      finalized(1, { finalScoreLocal: 1, finalScoreAway: 3 }),
      finalized(2, { matchType: MatchType.FRIENDLY, finalScoreLocal: null, finalScoreAway: null, matchTeams: teams }),
      finalized(3, { matchType: MatchType.POINTS, finalScoreLocal: 2, finalScoreAway: 0, matchTeams: teams }),
      finalized(4, { matchType: MatchType.POINTS, matchTeams: teams, players: [{ ...participant, team: { id: 3, nombre: 'Otro' } }] }),
    ]));
    ratingsApiService.getHistory.and.returnValue(of([]));

    const history = await firstValueFrom(service.getPlayerHistory(athlete.atletaUuid));
    expect(history.map(item => item.outcome)).toEqual(['GANADO', 'GANADO', 'PERDIDO', null]);
    expect(history.map(item => item.scoreLabel)).toEqual(['3 - 1', '2 - 1', '0 - 2', '0 - 0']);
  });

  it('identifies the real rival for each verified external participant and never invents one', () => {
    const homeTeam = { id: 1, nombre: 'Atleta QA Local' };
    const awayTeam = { id: 2, nombre: 'Atleta QA Visita' };
    const teams = [
      { id: 11, esLocal: true, goles: 3, team: homeTeam },
      { id: 12, esLocal: false, goles: 2, team: awayTeam },
    ];
    const home = { ...participant, id: 2, teamSide: 'LOCAL' as const, team: homeTeam, player: { atletaUuid: 'home', alias: 'Local' } };
    const away = { ...participant, team: awayTeam };
    const match = finalized(28, { matchType: MatchType.FRIENDLY, players: [home, away], matchTeams: teams });
    const [homeHistory] = service.buildHistory([match], 'home', []);
    const [awayHistory] = service.buildHistory([match], athlete.atletaUuid, []);
    expect(homeHistory).toEqual(jasmine.objectContaining({ teamLabel: homeTeam.nombre, opponentLabel: awayTeam.nombre }));
    expect(awayHistory).toEqual(jasmine.objectContaining({ teamLabel: awayTeam.nombre, opponentLabel: homeTeam.nombre }));

    const [internal, missingRival, unknownSide, ambiguousRival] = service.buildHistory([
      { ...match, matchType: MatchType.INTERNAL },
      { ...match, matchTeams: [teams[0]] },
      { ...match, players: [{ ...home, team: { id: 99, nombre: 'Otro' } }] },
      { ...match, matchTeams: [...teams, { ...teams[1], id: 13, team: { id: 3, nombre: 'Otro' } }] },
    ], 'home', []);
    for (const row of [internal, missingRival, unknownSide, ambiguousRival]) {
      expect(row).not.toEqual(jasmine.objectContaining({ opponentLabel: jasmine.any(String) }));
    }
  });

  it('shows each participant’s own goals first without mutating the shared match', async () => {
    const match = finalized(26, {
      finalScoreLocal: 1, finalScoreAway: 3,
      players: [participant, { ...participant, id: 2, teamSide: 'LOCAL', player: { ...athlete, atletaUuid: 'home' } }],
    });
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([match]));
    ratingsApiService.getHistory.and.returnValue(of([]));

    const [away] = await firstValueFrom(service.getPlayerHistory(athlete.atletaUuid));
    const [home] = await firstValueFrom(service.getPlayerHistory('home'));
    expect([away.scoreLabel, away.outcome]).toEqual(['3 - 1', 'GANADO']);
    expect([home.scoreLabel, home.outcome]).toEqual(['1 - 3', 'PERDIDO']);
    expect(home.scoreOrderLabel).toBe('Tu equipo primero');
  });

  it('preserves genuine zeroes and leaves missing scores and ratings unavailable', async () => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([
      finalized(1, { finalScoreLocal: null, finalScoreAway: null }),
      finalized(2),
    ]));
    ratingsApiService.getHistory.and.returnValue(of([
      { ...buildRatingHistory(1, 'EMPATE'), playerProfileId: athlete.atletaUuid, newRating: null as unknown as number },
      { ...buildRatingHistory(2, 'EMPATE'), playerProfileId: athlete.atletaUuid, newRating: 0, goalsScored: 0 },
    ]));

    const [missing, zero] = await firstValueFrom(service.getPlayerHistory(athlete.atletaUuid));
    expect(missing.scoreLabel).toBe('N/D');
    expect(missing.matchRatingLabel).toBe('N/D');
    expect(zero.scoreLabel).toBe('0 - 0');
    expect(zero.matchRatingLabel).toBe('0.0');
    expect(zero.goals).toBe(0);
  });

  it('does not let the later rotative goalkeeper update erase goals, assists and position rating', () => {
    const match = finalized(31);
    const regular: RatingHistoryEntry = {
      ...buildRatingHistory(31, 'GANADO'), goalsScored: 2, assistsMade: 1, newRating: 82,
    };
    const rotative: RatingHistoryEntry = {
      ...buildRatingHistory(31, 'GANADO'), id: 32, roleType: 'ARQUERO', rotativeGoalkeeperMode: true,
      goalsScored: 0, assistsMade: 0, newRating: 71,
    };
    for (const ratings of [[rotative, regular], [regular, rotative]]) {
      const [history] = service.buildHistory([match], athlete.atletaUuid, ratings);
      expect([history.goals, history.assists, history.matchRatingLabel]).toEqual([2, 1, '82.0']);
    }
    const [onlyRotative] = service.buildHistory([
      finalized(31, { events: undefined }),
    ], athlete.atletaUuid, [rotative]);
    expect(onlyRotative.played).toBeTrue();
    expect([onlyRotative.goals, onlyRotative.assists, onlyRotative.matchRatingLabel]).toEqual([null, null, 'N/D']);
  });

  it('uses the official winner after the vote instead of the pre-vote rating flag', async () => {
    const home = { atletaUuid: 'home', alias: 'Local' };
    const match = finalized(27, {
      finalScoreLocal: 1, finalScoreAway: 3, mvpUser: athlete,
      players: [participant, { ...participant, id: 2, teamSide: 'LOCAL', player: home }],
    });
    matchesApiService.getByPlayerOrCreator.and.returnValue(of([match]));
    ratingsApiService.getHistory.and.returnValue(of([
      { ...buildRatingHistory(27, 'GANADO'), playerProfileId: athlete.atletaUuid, wasMvp: false },
    ]));
    const [winner] = await firstValueFrom(service.getPlayerHistory(athlete.atletaUuid));
    expect(winner.mvpLabel).toBe('Si');

    ratingsApiService.getHistory.and.returnValue(of([
      { ...buildRatingHistory(27, 'PERDIDO'), playerProfileId: home.atletaUuid, wasMvp: true },
    ]));
    const [other] = await firstValueFrom(service.getPlayerHistory(home.atletaUuid));
    expect(other.mvpLabel).toBe('No');
  });

  it('keeps historical MVP flags where the official winner is absent and excludes invalid matches', () => {
    const ratings = [{ ...buildRatingHistory(27, 'GANADO'), wasMvp: true }];
    const [legacy, invalid] = service.buildHistory([
      finalized(27), finalized(28, { estado: 'INVALIDO', mvpUser: athlete }),
    ], athlete.atletaUuid, ratings);
    expect(legacy.mvpLabel).toBe('Si');
    expect(invalid.mvpLabel).toBe('N/D');
  });

  it('requires actual played club participation, retaining legacy roster labels for a nonparticipant', () => {
    const p = { ...participant, teamSide: 'VISITA' as const };
    const fixtures = [
      finalized(50, { clubChallengeStatus: 'ACCEPTED', players: [{ ...p, played: false }] }),
      finalized(51, { clubChallengeStatus: 'ACCEPTED', players: [{ ...p, played: true }] }),
      finalized(52, { players: [{ ...p, teamSide: undefined }] }),
      finalized(53, { players: [{ ...p, id: 0 }] }),
      finalized(54, { players: [{ ...p, confirmado: false }] }),
    ];
    const history = service.buildHistory(fixtures, athlete.atletaUuid, []);
    expect(history.map(row => row.played)).toEqual([false, true, true, false, false]);
    expect(history.map(row => row.teamLabel)).toEqual(['Visita', 'Visita', 'Visita', 'Visita', 'Visita']);
    expect(history.map(row => row.positionLabel)).toEqual(['Ataque', 'Ataque', 'Ataque', 'Ataque', 'Ataque']);
    expect(history[0].goals).toBeNull();
    expect(history[1].goals).toBe(0);
    expect(history[1].assists).toBe(0);
  });

  it('counts only confirmed goal attribution from events when a performance rating is missing', () => {
    const other = { atletaUuid: 'other', alias: 'Otro' };
    const event = { id: 1, eventType: 'GOL' as const, player: athlete, confirmedByLocal: true, confirmedByVisitante: true };
    const [history] = service.buildHistory([finalized(55, {
      events: [
        event, { ...event, id: 2, player: other, assistPlayer: athlete },
        { ...event, id: 3, confirmedByVisitante: false },
        { ...event, id: 4, confirmedByLocal: false },
        { ...event, id: 5, eventType: 'ASISTENCIA' },
      ],
    })], athlete.atletaUuid, []);
    expect(history.goals).toBe(1);
    expect(history.assists).toBe(1);
    expect(history.matchRatingLabel).toBe('N/D');
  });

  it('preserves an invalid date string, unknown roster labels, and local-first score perspective', () => {
    const [history] = service.buildHistory([finalized(56, {
      fechaHoraProgramada: 'not-a-date', players: [], finalScoreLocal: 1, finalScoreAway: 2,
    })], athlete.atletaUuid, []);
    expect(history.scheduledAtEpoch).toBeNull();
    expect(history.dateLabel).toBe('not-a-date');
    expect(history.teamLabel).toBe('N/D');
    expect(history.positionLabel).toBe('N/D');
    expect(history.outcome).toBeNull();
    expect(history.scoreLabel).toBe('1 - 2');
    expect(history.scoreOrderLabel).toBe('Local primero');
  });

  it('keeps finalized matches countable as outcomes', (done) => {
    matchesApiService.getByPlayerOrCreator.and.returnValue(
      of([
        {
          id: 11,
          modalidad: 'CINCO_VS_CINCO',
          matchType: MatchType.POINTS,
          fechaHoraProgramada: '2026-03-19T10:00:00',
          estado: 'FINALIZADO',
          resultado: 'GANADO',
          finalScoreLocal: 3,
          finalScoreAway: 1,
          players: [],
        },
      ]),
    );
    ratingsApiService.getHistory.and.returnValue(of([buildRatingHistory(11, 'GANADO')]));

    service.getPlayerHistory('ath-1').subscribe((history) => {
      expect(history[0].outcome).toBe('GANADO');
      expect(history[0].matchType).toBe(MatchType.POINTS);
      expect(history[0].typeLabel).toBe('Por los puntos');
      done();
    });
  });

  it('counts a finalized internal match with confirmed roster participation', () => {
    const match: PlayerMatchHistoryItem = {
      id: 64,
      modalidad: 'CINCO_VS_CINCO',
      matchType: MatchType.INTERNAL,
      estado: 'FINALIZADO',
      fechaHoraProgramada: '2026-03-19T10:00:00',
      finalScoreLocal: 0,
      finalScoreAway: 0,
      players: [{
        id: 1,
        confirmado: true,
        teamSide: 'LOCAL',
        player: { atletaUuid: 'ath-flow', alias: 'CapitanDev' },
        team: { id: 10, nombre: 'Atleta Dev FC' },
        position: { id: 1, nombre: 'Delantero' },
      }],
      events: [],
    };

    const history = service.buildHistory([match], 'ath-flow', []);

    expect(history).toHaveSize(1);
    expect(history[0].displayStatusKey).toBe('FINISHED');
    expect(history[0].played).toBeTrue();
  });
});

function buildRatingHistory(matchId: number, matchResult: RatingHistoryEntry['matchResult']): RatingHistoryEntry {
  return {
    id: matchId,
    playerProfileId: 'ath-1',
    roleType: 'ATAQUE',
    priorityLevel: 'PRINCIPAL',
    matchId,
    newRating: 70,
    goalsScored: 1,
    assistsMade: 0,
    wasMvp: false,
    matchResult,
    createdAt: '2026-03-19T10:00:00Z',
  };
}
