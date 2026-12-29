import { of, throwError } from 'rxjs';
import { MatchClosePage } from './match-close.page';
import type { MatchResponse } from '../../models/match.models';

interface Options {
  club?: boolean;
  phase?: 'edit' | 'validate' | 'finalize';
  state?: unknown;
  latest?: Partial<MatchResponse>;
  closed?: Partial<MatchResponse>;
  management?: Partial<MatchResponse>;
  baseline?: Record<string, number>;
  goals?: Record<string, number>;
  blocked?: boolean;
  stale?: boolean;
  registerError?: boolean;
  managementError?: boolean;
  noBackend?: boolean;
  noLocal?: boolean;
  noRoute?: boolean;
  noPermission?: boolean;
  noScoreAgreement?: boolean;
  saving?: boolean;
  draftGoals?: boolean;
}

function fixture(options: Options = {}) {
  const log: unknown[][] = [];
  const values: Record<string, unknown> = {};
  const initial: MatchResponse = {
    id: options.noBackend ? 0 : 1, modalidad: 'CINCO_VS_CINCO',
    fechaHoraProgramada: '2027-01-01T12:00:00Z', estado: 'INICIADO',
    startedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    clubChallengeStatus: options.club ? 'ACCEPTED' : undefined,
    homeParticipationConfirmed: true, awayParticipationConfirmed: true,
    homeResultConfirmed: true, awayResultConfirmed: true, events: [],
  };
  const latest = { ...initial, ...options.latest };
  const closed: MatchResponse = { ...initial, estado: 'FINALIZADO', validationStatus: 'VALID', finalScoreLocal: 2,
    finalScoreAway: 0, ...options.closed };
  const management: MatchResponse = { ...initial, ...options.management };
  const players = [
    { userId: 'one', name: 'One', teamId: 10, teamLabel: 'LOCAL', position: 'A' },
    { userId: 'two', name: 'Two', teamId: 20, teamLabel: 'VISITA', position: 'B' },
    { userId: 'noTeam', name: 'No team', teamLabel: 'LOCAL', position: 'C' },
  ];
  // These are real prototype methods exercised with deterministic, observable boundary doubles.
  const page = Object.create(MatchClosePage.prototype) as MatchClosePage;
  const mock = page as unknown as Record<string, unknown>;
  const setSignal = (key: string, value: unknown) => {
    values[key] = value;
    mock[key] = Object.assign(() => values[key], { set: (next: unknown) => {
      values[key] = next; log.push(['signal', key, next]);
    } });
  };
  Object.entries({
    loading: false, saving: options.saving ?? false, error: null, closeBlockedReason: options.blocked ? 'blocked' : null,
    stageMessage: null, assistByGoal: { one: ['two', ''] }, closedSuccess: false, rewardConfirmed: false,
    personalOvr: null, aiSummary: null, aiSummaryUnavailable: false, step: 1, clubPhase: options.phase ?? 'edit',
    routeMatchId: 'match-1', localMatchId: options.noLocal ? '' : 'match-local', closePreview: null, matchResponse: initial,
    homeColor: 'old-home', awayColor: 'old-away', homeName: 'Old home', awayName: 'Old away', isCreator: false,
    canManageClub: false, players, goalCounts: options.goals ?? { one: 2, noTeam: 1 },
    baselineGoalCounts: options.baseline ?? { one: 0 }, homeScore: 0, awayScore: 0,
  }).forEach(([key, value]) => setSignal(key, value));
  mock['previewRequest'] = 0;
  mock['clubClose'] = () => Boolean((values['matchResponse'] as MatchResponse)?.clubChallengeStatus);
  mock['canManageResult'] = () => !options.noPermission;
  mock['scoreboardMatchesAssignedGoals'] = () => !options.noScoreAgreement;
  mock['hasDraftGoals'] = () => !!options.draftGoals;
  mock['getCloseBlockedReason'] = (result: MatchResponse) => result.validationReason ?? null;
  mock['validateMatchForClose'] = async (id: number) => { log.push(['validate', id]); return latest; };
  mock['buildInitialGoalCounts'] = (response: MatchResponse) => {
    log.push(['baseline', response.id]);
    return (response.events ?? []).reduce<Record<string, number>>((acc, event) => {
      const uuid = event.player?.atletaUuid;
      if (event.eventType === 'GOL' && uuid) acc[uuid] = (acc[uuid] ?? 0) + 1;
      return acc;
    }, {});
  };
  mock['buildPlayers'] = () => players;
  mock['applyClubSnapshot'] = (response: MatchResponse, force: boolean) => {
    log.push(['snapshot', response.id, response.estado, force]);
  };
  mock['acceptFinalizedMatch'] = (response: MatchResponse) => { log.push(['accept', response.id, response.estado]); values['closedSuccess'] = true; };
  mock['loadAiSummary'] = async (id: number) => { log.push(['ai', id]); };
  mock['loadPersonalOvr'] = async (id: number, revision: number) => { log.push(['ovr', id, revision]); };
  const session = { sessionRevision: 1, currentSession: { user: { atletaUuid: 'creator' } } };
  mock['authSessionService'] = session;
  mock['route'] = { snapshot: { paramMap: { get: () => options.noRoute ? null : 'match-1' } } };
  mock['matchStore'] = {
    refresh: async (id: string, force: boolean) => {
      log.push(['refresh', id, force]);
      return options.state === undefined ? {
        backendMatchId: 1, localMatchId: 'match-local',
        match: { creatorUuid: 'creator', team: { name: 'Club' }, homeKitColor: 'Azul', awayKitColor: '' },
      } : options.state;
    },
  };
  mock['matchesApiService'] = {
    getById: (id: number) => { log.push(['getById', id]); return of(values['saving'] ? closed : latest); },
    getClubManagement: (id: number) => {
      log.push(['getClubManagement', id]);
      return options.managementError ? throwError(() => Error('unavailable')) : of(management);
    },
  };
  mock['matchService'] = {
    registerMatchEvent: async (event: unknown) => {
      log.push(['register', event]); if (options.registerError) throw Error('transport');
    },
    finishMatch: async (id: string) => { log.push(['finish', id]); if (options.stale) session.sessionRevision++; },
  };
  mock['appToast'] = {
    info: async (message: string) => { log.push(['info', message]); },
    error: async (message: string) => { log.push(['errorToast', message]); },
  };
  mock['errorMapper'] = { toUserMessage: (error: Error) => error.message };
  return { page, values, log, actions: () => log.filter(item => item[0] !== 'signal' && item[0] !== 'baseline') };
}

describe('MatchClosePage submission orchestration', () => {
  it('registers each positive delta only for players with teams, then confirms server result and loads readouts', async () => {
    const f = fixture();
    await f.page.onConfirmClose();
    expect(f.actions()).toEqual([
      ['validate', 1],
      ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10, eventType: 'GOL' }],
      ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10, eventType: 'GOL' }],
      ['finish', 'match-local'], ['getById', 1], ['accept', 1, 'FINALIZADO'], ['refresh', 'match-1', true],
      ['ai', 1], ['ovr', 1, 1],
    ]);
    expect(f.values['saving']).toBeFalse();
  });

  it('club edit records assists and refreshes validation without finalizing', async () => {
    const f = fixture({ club: true });
    await f.page.onConfirmClose();
    expect(f.actions()).toEqual([
      ['validate', 1],
      ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10, eventType: 'GOL', assistPlayerUuid: 'two' }],
      ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10, eventType: 'GOL' }],
      ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', true],
    ]);
  });

  it('only finalizes a fully validated club result with no new draft goals', async () => {
    const f = fixture({ club: true, phase: 'finalize', goals: {}, baseline: {} });
    await f.page.onConfirmClose();
    expect(f.actions()).toEqual([
      ['validate', 1], ['finish', 'match-local'], ['getById', 1], ['accept', 1, 'FINALIZADO'],
      ['refresh', 'match-1', true], ['ai', 1], ['ovr', 1, 1],
    ]);
    for (const invalid of [{ draftGoals: true }, { latest: { homeResultConfirmed: false } },
      { latest: { awayResultConfirmed: false } }]) {
      const blocked = fixture({ club: true, phase: 'finalize', ...invalid });
      await blocked.page.onConfirmClose();
      expect(blocked.actions()).toEqual([
        ['validate', 1], ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', true],
        ['info', 'El resultado ya no está validado por ambos clubes. Revisa el marcador.'],
      ]);
    }
  });

  it('does not write when there are pending club events or a changed baseline', async () => {
    const events = [{ id: 1, eventType: 'GOL' as const, player: { atletaUuid: 'one', alias: 'One' }, confirmedByLocal: true,
      confirmedByVisitante: false }];
    const pending = fixture({ club: true, latest: { events } });
    await pending.page.onConfirmClose();
    expect(pending.actions()).toEqual([
      ['validate', 1], ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', true],
      ['info', 'Hay eventos pendientes. Valídalos antes de registrar nuevos goles.'],
    ]);
    const changed = fixture({ club: true, latest: { events: events.map(event => ({ ...event, confirmedByVisitante: true })) } });
    await changed.page.onConfirmClose();
    expect(changed.actions()).toEqual([
      ['validate', 1], ['errorToast', 'El resultado cambió. Actualiza los datos antes de continuar.'],
      ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', true],
    ]);
  });

  it('rejects prohibited actions before writing and ignores a stale post-finish session', async () => {
    for (const blocked of [{ noPermission: true }, { noLocal: true }, { blocked: true },
      { noScoreAgreement: true }, { saving: true }, { club: true, phase: 'validate' as const }]) {
      const f = fixture(blocked);
      await f.page.onConfirmClose();
      expect(f.actions()).toEqual([]);
    }
    const stale = fixture({ stale: true, goals: {} });
    await stale.page.onConfirmClose();
    expect(stale.actions()).toEqual([['validate', 1], ['finish', 'match-local'], ['getById', 1]]);
    expect(stale.values['closedSuccess']).toBeFalse();
  });

  it('never writes without a backend identity and does not recover an unresolved club id', async () => {
    const unresolved = fixture({ noBackend: true, club: true });
    await unresolved.page.onConfirmClose();
    expect(unresolved.actions()).toEqual([['errorToast', 'No se pudo resolver el partido en backend.']]);
    expect(unresolved.values['saving']).toBeFalse();
    const missing = fixture();
    missing.page.matchResponse.set(null);
    await missing.page.onConfirmClose();
    expect(missing.actions()).toEqual([['errorToast', 'No se pudo resolver el partido en backend.']]);
  });

  it('reloads the editable club state after a partial transport failure without awarding a closure', async () => {
    const f = fixture({ club: true, registerError: true });
    await f.page.onConfirmClose();
    expect(f.actions()).toEqual([
      ['validate', 1], ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10,
        eventType: 'GOL', assistPlayerUuid: 'two' }],
      ['errorToast', 'transport'], ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', true],
    ]);
    expect(f.values['closedSuccess']).toBeFalse();
    expect(f.values['saving']).toBeFalse();
  });

  it('never accepts unverified server closure and recovers from a partially saved club write', async () => {
    const invalid = fixture({ closed: { validationStatus: 'INVALID_STATE', validationReason: 'invalid' }, goals: {} });
    await invalid.page.onConfirmClose();
    expect(invalid.actions()).toEqual([['validate', 1], ['finish', 'match-local'], ['getById', 1], ['errorToast', 'invalid']]);
    const recovered = fixture({ club: true, registerError: true, management: { estado: 'FINALIZADO', validationStatus: 'VALID' } });
    await recovered.page.onConfirmClose();
    expect(recovered.actions()).toEqual([
      ['validate', 1], ['register', { matchId: 'match-local', playerUuid: 'one', teamId: 10, eventType: 'GOL', assistPlayerUuid: 'two' }],
      ['errorToast', 'transport'], ['getClubManagement', 1], ['accept', 1, 'FINALIZADO'],
    ]);
    const unavailable = fixture({ club: true, registerError: true, managementError: true });
    await unavailable.page.onConfirmClose();
    expect(unavailable.values['error']).toBe('No se pudo verificar el resultado después del intento. Actualiza antes de continuar.');
    expect(unavailable.values['saving']).toBeFalse();
  });
});

describe('MatchClosePage loading orchestration', () => {
  it('resolves identity, preserves zero scores and loads legacy names without club fetch', async () => {
    const f = fixture({ latest: { finalScoreLocal: 0, finalScoreAway: 1,
      matchTeams: [{ id: 1, esLocal: true, goles: 5, team: { id: 10, nombre: 'Local' } },
        { id: 2, esLocal: false, goles: 4, team: { id: 20, nombre: 'Visita' } }] } });
    await f.page['load']();
    expect(f.actions()).toEqual([['refresh', 'match-1', true], ['getById', 1]]);
    expect(f.values['homeScore']).toBe(0);
    expect(f.values['awayScore']).toBe(1);
    expect(f.values['homeName']).toBe('Local');
    expect(f.values['awayName']).toBe('Visita');
    expect(f.values['homeColor']).toBe('Azul');
    expect(f.values['awayColor']).toBe('Sin color');
    expect(f.values['isCreator']).toBeTrue();
    expect(f.values['loading']).toBeFalse();
  });

  it('reuses a verified matching club snapshot, without fetching duplicate detail or management', async () => {
    const club: Partial<MatchResponse> = { id: 1, estado: 'INICIADO', clubChallengeStatus: 'ACCEPTED', canManageClub: true,
      matchTeams: [], players: [], events: [] };
    const f = fixture({ state: { backendMatchId: 1, localMatchId: 'match-local', clubManagement: club,
      match: { creatorUuid: 'other', team: { name: 'Club' } } } });
    await f.page['load']();
    expect(f.actions()).toEqual([['refresh', 'match-1', true], ['snapshot', 1, 'INICIADO', false]]);
    expect(f.values['canManageClub']).toBeTrue();
    expect(f.values['isCreator']).toBeFalse();
    expect(f.values['homeName']).toBe('Club Local');
  });

  it('fetches separate club management if not included and recognizes already finalized valid club matches', async () => {
    const live = fixture({ club: true });
    await live.page['load']();
    expect(live.actions()).toEqual([['refresh', 'match-1', true], ['getById', 1], ['getClubManagement', 1], ['snapshot', 1, 'INICIADO', false]]);
    const finalized = fixture({ club: true, latest: { estado: 'FINALIZADO', validationStatus: 'VALID' } });
    await finalized.page['load']();
    expect(finalized.actions()).toEqual([['refresh', 'match-1', true], ['getById', 1], ['accept', 1, 'FINALIZADO'], ['ovr', 1, 1]]);
  });

  it('stops on missing route, missing backend or blocked close and always releases loading', async () => {
    const none = fixture({ noRoute: true });
    await none.page['load']();
    expect(none.actions()).toEqual([]);
    const absent = fixture({ state: null });
    await absent.page['load']();
    expect(absent.values['error']).toBe('No se pudo resolver el partido en backend.');
    expect(absent.values['loading']).toBeFalse();
    const blocked = fixture({ latest: { validationReason: 'closed window' } });
    await blocked.page['load']();
    expect(blocked.values['closeBlockedReason']).toBe('closed window');
    expect(blocked.actions()).toEqual([['refresh', 'match-1', true], ['getById', 1]]);
    expect(blocked.values['loading']).toBeFalse();
  });
});
