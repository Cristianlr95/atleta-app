import { Page } from '@playwright/test';

export type ProfileScenario = 'data' | 'empty' | 'error' | 'loading';

export async function installH0H3Fixture(page: Page, initial: ProfileScenario, actorUuid = 'ath-h3') {
  let scenario = initial;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requests: Array<{ path: string; status: number }> = [];
  await page.addInitScript((actorUuid) => {
    const session = {
      user: { atletaUuid: actorUuid, email: 'h3@atleta.test', nombre: 'Ana Torres' },
      tokens: { accessToken: 'h0-h3-local-fixture' },
    };
    localStorage.setItem('atleta.dev.access-token', session.tokens.accessToken);
    localStorage.setItem('atleta.dev.auth-session', JSON.stringify(session));
  }, actorUuid);
  await page.route('**/assets/app-config.json', route => route.fulfill({ json: {
    apiBaseUrl: 'http://127.0.0.1:8080/api/v1', storagePrefix: 'atleta.dev', environmentName: 'test', uploadsEnabled: false,
  } }));
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const stats = path.includes('/ratings/') || /\/matches\/by-player/.test(path);
    if (scenario === 'loading' && stats) await pending;
    let status = 200;
    let body: unknown = [];
    const empty = scenario === 'empty';
    if (path.endsWith(`/athletes/${actorUuid}`)) {
      body = { atletaUuid: actorUuid, nombre: 'Ana Torres', email: 'h3@atleta.test', genero: 'FEMENINO' };
    } else if (path.endsWith(`/player-profiles/${actorUuid}`)) {
      body = { atletaUuid: actorUuid, alias: empty ? 'Jugadora nueva' : 'Ana', nombre: 'Ana Torres', genero: 'FEMENINO', trustScore: 100 };
    } else if (path.endsWith(`/player-profiles/${actorUuid}/positions`)) {
      body = ['Delantero', 'Mediocampo', 'Defensa'].map((nombre, i) => ({
        id: i + 1, prioridad: i + 1, xp: empty ? 0 : 120, position: { id: i + 1, nombre },
      }));
    } else if (path.endsWith(`/player-profiles/${actorUuid}/achievements`)) {
      body = empty ? [] : [{ code: 'MATCH_VETERAN', title: 'Partidos jugados', description: 'Compite en partidos finalizados.',
        metricLabel: 'partidos', currentValue: 1, nextThreshold: 5, progressPercent: 20, tier: null, unlocked: false }];
    } else if (path.endsWith(`/teams/by-player/${actorUuid}`)) {
      body = empty ? [] : [{ id: 10, nombre: 'Atleta Prueba FC', anioFundacion: 2026 }];
    } else if (path.endsWith('/teams/10')) {
      body = { id: 10, nombre: 'Atleta Prueba FC', anioFundacion: 2026 };
    } else if (path.endsWith(`/player-profiles/${actorUuid}/public`)) {
      body = { alias: 'Ana', nombre: 'Ana Torres', pictureUrl: null };
    } else if (path.endsWith('/teams/10/members/active')) {
      body = [{ playerUuid: actorUuid, alias: 'Ana', rol: 'JUGADOR', primaryPositionName: 'Delantero' }];
    } else if (/\/teams\/[^/]+\/members\/active\/enrichment$/.test(path)) {
      // Existing H0-H3 fixtures intentionally model the pre-batch API. Unknown
      // optional routes must return unsupported 404, not a successful [] body.
      status = 404;
      body = { status: 404, error: 'Not Found' };
    } else if (path.endsWith('/teams/10/leaderboard')) {
      body = [{ rank: 1, playerProfileId: actorUuid, alias: 'Ana', score: 68.1, matchesPlayed: 1, rated: true }];
    } else if (path.endsWith('/teams/10/external-record')) {
      body = { teamId: 10, matchesPlayed: 1, wins: 1, draws: 0, losses: 0, points: 3 };
    } else if (path.endsWith(`/ratings/player/${actorUuid}/overall`)) {
      status = empty ? 404 : 200;
      body = empty ? {} : { playerProfileId: actorUuid, alias: 'Ana', hybridOVR: 68.1, weightedOVR: 68.1, simpleOVR: 39.5,
        classification: 'Avanzado', versatilityIndex: 0.5, consistencyScore: 0.7, bestRole: 'ATAQUE', bestRoleRating: 79,
        totalRatings: 2, totalMatchesPlayed: 1, roleBreakdown: { ATAQUE: 79, MEDIOCAMPO: 0 } };
    } else if (path.endsWith(`/ratings/player/${actorUuid}`)) {
      body = empty ? [] : ['ATAQUE', 'MEDIOCAMPO'].map((roleType, i) => ({
        id: i + 1, playerProfileId: actorUuid, alias: 'Ana', roleType, priorityLevel: 'PRINCIPAL', currentRating: i ? 0 : 79, matchesPlayed: 1,
      }));
    } else if (path.endsWith(`/ratings/player/${actorUuid}/history`)) {
      body = empty ? [] : [{ id: 1, playerProfileId: actorUuid, roleType: 'ATAQUE', priorityLevel: 'PRINCIPAL', matchId: 64,
        newRating: 79, goalsScored: 1, assistsMade: 0, wasMvp: true, matchResult: 'GANADO', createdAt: '2026-11-15T20:00:00Z' }];
    } else if (path.includes('/ratings/leaderboard')) {
      body = empty ? [] : [{ playerProfileId: actorUuid, alias: 'Ana', score: 68.1, matchesPlayed: 1, roleType: 'ATAQUE' }];
    } else if ([`/matches/by-player/${actorUuid}`, `/matches/by-player-or-creator/${actorUuid}`].some(suffix => path.endsWith(suffix))) {
      body = empty ? [] : [fixtureMatch(64, true, actorUuid), fixtureMatch(65, false, actorUuid)];
    }
    if (scenario === 'error' && stats) { status = 500; body = {}; }
    requests.push({ path, status });
    await route.fulfill({ status, json: body });
  });
  return { requests, setScenario: (value: ProfileScenario) => { scenario = value; }, release: () => { scenario = 'data'; release(); } };
}

function fixtureMatch(id: number, finished: boolean, actorUuid: string) {
  return { id, modalidad: 'CINCO_VS_CINCO', matchType: 'INTERNAL', estado: finished ? 'FINALIZADO' : 'CREADO',
    fechaHoraProgramada: finished ? '2026-11-15T19:00:00Z' : new Date(Date.now() + 86_400_000).toISOString(),
    resultado: finished ? 'GANADO' : undefined, finalScoreLocal: finished ? 2 : undefined, finalScoreAway: finished ? 1 : undefined,
    matchTeams: [{ id: 1, esLocal: true, goles: 2, team: { id: 10, nombre: 'Atleta Prueba FC' } },
      { id: 2, esLocal: false, goles: 1, team: { id: 11, nombre: 'Rival FC' } }],
    players: [{ id: 1, confirmado: true, teamSide: 'LOCAL', player: { atletaUuid: actorUuid, alias: 'Ana', genero: 'FEMENINO' },
      team: { id: 10, nombre: 'Atleta Prueba FC' }, position: { id: 1, nombre: 'Delantero' } }], events: [] };
}
