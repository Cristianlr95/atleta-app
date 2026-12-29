import { Subject } from 'rxjs';
import type { LeaderboardPosition, RoleType } from '../../models/rating.models';
import type { LeaderboardViewSnapshot } from '../../services/leaderboard.service';
import type { TeamSummary, TeamExternalRecord } from 'src/app/features/teams/models/team.models';
import { LeaderboardPage } from './leaderboard.page';
import { RANKING_DEMO_ROWS, RANKING_DEMO_TEAM } from './leaderboard-demo.data';

const position: LeaderboardPosition = { rank: 42, score: 80, totalEligible: 100, unrankedReason: null };
const snapshot = (alias: string): LeaderboardViewSnapshot => ({ rows: [{ rank: 1, alias, scoreText: '80' }], position });
const record = { teamId: 10, teamName: 'A', matchesPlayed: 1, wins: 1, draws: 0, losses: 0, points: 3 } as TeamExternalRecord;
const teams = [{ id: 10, nombre: 'Uno' }, { id: 20, nombre: 'Dos' }];

function fixture(options: { user?: string | null; demo?: boolean; production?: boolean } = {}) {
  const page = Object.create(LeaderboardPage.prototype) as LeaderboardPage;
  const mock = page as unknown as Record<string, unknown>;
  const trace: unknown[][] = [];
  const roleRequests: Subject<LeaderboardViewSnapshot>[] = [];
  const teamRequests: Subject<TeamSummary[] | null>[] = [];
  const cached = new Map<string, { value: LeaderboardViewSnapshot; at: number; stale: boolean }>();
  const roleSnapshots = new Map<RoleType, { value: LeaderboardViewSnapshot; at: number }>();
  const roleChange = new Subject<void>();
  const leave = new Subject<void>();
  roleChange.subscribe(() => trace.push(['roleCancel']));
  const session = options.user === null ? null : { user: { atletaUuid: options.user ?? 'viewer' } };
  Object.assign(mock, {
    selectedScope: 'PLATFORM', selectedMode: 'ROLE', selectedRole: 'DEFENSA', selectedTeamId: null,
    byRoleRows: [], rolePosition: null, roleError: null, isLoadingByRole: false,
    isLoadingTeams: false, teams: [], teamsLoadedAt: 0, teamsError: null,
    teamRows: [], teamPosition: null, teamRecord: null, teamRowsError: null, teamRecordError: null, overallRows: [],
    snapshotTtl: 15_000, roleSnapshots, roleChange$: roleChange, leave$: leave,
    authSessionService: { currentSession: session, sessionRevision: 1 },
    appConfig: { environmentName: options.production ? 'production' : 'development' },
    route: { snapshot: { queryParamMap: { get: () => options.demo ? '1' : null } } },
    leaderboardService: {
      getPlatformSnapshot(role: RoleType) {
        trace.push(['platform', role]);
        const request = new Subject<LeaderboardViewSnapshot>(); roleRequests.push(request); return request;
      },
    },
    displayReadCache: {
      peek(scope: string | null, key: string) {
        trace.push(['peek', scope, key]); return cached.get(`${scope}:${key}`) ?? null;
      },
      read(scope: string | null, key: string, loader: () => Subject<LeaderboardViewSnapshot>, config: { force: boolean }) {
        trace.push(['read', scope, key, config.force]); return loader();
      },
      invalidate() { trace.push(['invalidate']); },
    },
    teamApiService: {
      getByPlayer(user: string) {
        trace.push(['teams', user]);
        const request = new Subject<TeamSummary[] | null>(); teamRequests.push(request); return request;
      },
    },
    loadTeam(...args: unknown[]) { trace.push(['loadTeam', ...args]); },
  });
  return { page, mock, trace, cached, roleSnapshots, roleRequests, teamRequests, leave,
    role: (force?: boolean) => page['loadByRole'](force), teams: (force?: boolean) => page['loadTeams'](force) };
}

describe('Leaderboard role read orchestration', () => {
  it('restores only scoped fresh cache before network', () => {
    const f = fixture(), saved = snapshot('cached');
    f.cached.set('1:viewer:ranking:role:DEFENSA', { value: saved, at: Date.now(), stale: false });
    f.roleSnapshots.set('DEFENSA', { value: snapshot('legacy'), at: Date.now() });
    f.role();
    expect(f.trace).toEqual([['roleCancel'], ['peek', '1:viewer', 'ranking:role:DEFENSA']]);
    expect(f.page.byRoleRows).toEqual(saved.rows);
    expect(f.page.rolePosition).toEqual(position);
    expect(f.roleSnapshots.get('DEFENSA')?.value).toBe(saved);
  });

  it('never uses unscoped snapshots for authenticated viewer but preserves legacy unscoped fallback', () => {
    const auth = fixture(), saved = snapshot('legacy');
    auth.roleSnapshots.set('DEFENSA', { value: saved, at: Date.now() });
    auth.role();
    expect(auth.page.byRoleRows).toEqual([]);
    expect(auth.roleSnapshots.has('DEFENSA')).toBeFalse();
    expect(auth.trace).toEqual([['roleCancel'], ['peek', '1:viewer', 'ranking:role:DEFENSA'],
      ['read', '1:viewer', 'ranking:role:DEFENSA', false], ['platform', 'DEFENSA']]);
    const legacy = fixture({ user: null });
    legacy.roleSnapshots.set('DEFENSA', { value: saved, at: Date.now() });
    legacy.role();
    expect(legacy.trace).toEqual([['roleCancel'], ['peek', null, 'ranking:role:DEFENSA']]);
    expect(legacy.page.byRoleRows).toEqual(saved.rows);
  });

  it('retains verified stale data on transient failure; clears and invalidates 401/403', () => {
    for (const status of [500, 401, 403]) {
      const f = fixture(), saved = snapshot('verified');
      f.cached.set('1:viewer:ranking:role:DEFENSA', { value: saved, at: Date.now() - 16_000, stale: true });
      f.role();
      expect(f.page.isLoadingByRole).toBeTrue();
      expect(f.page.byRoleRows).toEqual(saved.rows);
      f.roleRequests[0].error({ status });
      expect(f.page.roleError).toBe('No se pudo cargar el ranking por posición.');
      expect(f.page.isLoadingByRole).toBeFalse();
      if (status === 500) {
        expect(f.page.byRoleRows).toEqual(saved.rows);
        expect(f.page.rolePosition).toEqual(position);
        expect(f.roleSnapshots.has('DEFENSA')).toBeTrue();
        expect(f.trace.some(item => item[0] === 'invalidate')).toBeFalse();
      } else {
        expect(f.page.byRoleRows).toEqual([]);
        expect(f.page.rolePosition).toBeNull();
        expect(f.roleSnapshots.has('DEFENSA')).toBeFalse();
        expect(f.trace[f.trace.length - 1]).toEqual(['invalidate']);
      }
    }
  });

  it('does not retain incomplete cold result or cached demo after transport failure', () => {
    const cold = fixture();
    cold.role();
    cold.roleRequests[0].next(snapshot('partial'));
    cold.roleRequests[0].error({ status: 500 });
    expect(cold.page.byRoleRows).toEqual([]);
    expect(cold.page.rolePosition).toBeNull();
    expect(cold.roleSnapshots.has('DEFENSA')).toBeFalse();
    const demo = fixture({ demo: true });
    demo.cached.set('1:viewer:ranking:role:DEFENSA', {
      value: { rows: RANKING_DEMO_ROWS.filter(row => row.roleText === 'Defensa'), position: null },
      at: Date.now() - 16_000, stale: true,
    });
    demo.role();
    expect(demo.page.usesDevelopmentDemo).toBeTrue();
    demo.roleRequests[0].error({ status: 500 });
    expect(demo.page.byRoleRows).toEqual([]);
    expect(demo.roleSnapshots.has('DEFENSA')).toBeFalse();
  });

  it('force refreshes warm cache and cancels the previous request', () => {
    const f = fixture();
    f.cached.set('1:viewer:ranking:role:DEFENSA', { value: snapshot('warm'), at: Date.now(), stale: false });
    f.role(true);
    expect(f.trace[2]).toEqual(['read', '1:viewer', 'ranking:role:DEFENSA', true]);
    f.page.selectedRole = 'ARQUERO';
    f.role();
    f.roleRequests[0].error({ status: 403 });
    expect(f.page.roleError).toBeNull();
    expect(f.page.isLoadingByRole).toBeTrue();
    const latest = snapshot('keeper');
    f.roleRequests[1].next(latest);
    f.roleRequests[1].complete();
    expect(f.page.byRoleRows).toBe(latest.rows);
    expect(f.page.rolePosition).toBe(position);
    expect(f.page.isLoadingByRole).toBeFalse();
  });

  it('limits demonstration rows to explicitly enabled development', () => {
    for (const production of [false, true]) {
      const f = fixture({ demo: true, production });
      f.role();
      f.roleRequests[0].next({ rows: [], position: null });
      f.roleRequests[0].complete();
      expect(f.page.byRoleRows).toEqual(production ? [] : RANKING_DEMO_ROWS.filter(row => row.roleText === 'Defensa'));
    }
  });

  it('cancels role updates on leave', () => {
    const f = fixture();
    f.role(); f.leave.next();
    f.roleRequests[0].next(snapshot('late'));
    expect(f.page.byRoleRows).toEqual([]);
    expect(f.page.isLoadingByRole).toBeFalse();
    expect(f.page.roleError).toBeNull();
  });
});

describe('Leaderboard team membership orchestration', () => {
  it('reuses fresh list and skips overlapping unforced load', () => {
    const f = fixture();
    f.mock['teamsLoadedAt'] = Date.now();
    f.page.selectedTeamId = 10;
    f.teams();
    expect(f.trace).toEqual([['loadTeam', 10]]);
    f.mock['teamsLoadedAt'] = 0;
    f.page.isLoadingTeams = true;
    f.teams();
    expect(f.trace).toEqual([['loadTeam', 10]]);
  });

  it('refreshes at exact TTL and preserves zero-id legacy fallback without navigation', () => {
    const now = 1_800_000_000_000;
    spyOn(Date, 'now').and.returnValue(now);
    const f = fixture();
    f.mock['teamsLoadedAt'] = now - 15_000;
    f.page.selectedTeamId = 10;
    f.teams();
    expect(f.trace).toEqual([['teams', 'viewer']]);
    f.teamRequests[0].next([{ id: 0, nombre: 'Legacy' }]);
    f.teamRequests[0].complete();
    expect(f.page.selectedTeamId).toBe(0);
    expect(f.trace).toEqual([['teams', 'viewer']]);
    expect(f.page.teamRows).toEqual([]);
  });

  it('preserves selected membership, picks first if removed and forwards force', () => {
    const f = fixture();
    f.page.selectedTeamId = 20;
    f.teams();
    f.teamRequests[0].next(teams); f.teamRequests[0].complete();
    expect(f.trace).toEqual([['teams', 'viewer'], ['loadTeam', 20, false]]);
    expect(f.page.teams).toBe(teams);
    expect(f.page.isLoadingTeams).toBeFalse();
    f.teams(true);
    f.teamRequests[1].next([teams[0]]); f.teamRequests[1].complete();
    expect(f.page.selectedTeamId).toBe(10);
    expect(f.trace[f.trace.length - 1]).toEqual(['loadTeam', 10, true]);
  });

  it('distinguishes anonymous list clearing from authenticated empty response', () => {
    const authMissing = fixture({ user: null });
    authMissing.page.teams = teams; authMissing.page.selectedTeamId = 10;
    authMissing.page.teamRows = snapshot('old').rows; authMissing.page.teamPosition = position;
    authMissing.page.teamRecord = record;
    authMissing.teams();
    expect(authMissing.trace).toEqual([]);
    expect(authMissing.page.teams).toEqual([]);
    expect(authMissing.page.selectedTeamId).toBeNull();
    expect(authMissing.page.teamRows).toEqual([]);
    expect(authMissing.page.teamPosition).toBeNull();
    // The existing session synchronizer owns the record reset.
    expect(authMissing.page.teamRecord).toBe(record);

    const f = fixture(); f.page.teamRecord = record;
    f.teams(); f.teamRequests[0].next(null); f.teamRequests[0].complete();
    expect(f.page.selectedTeamId).toBeNull();
    expect(f.page.teamRecord).toBeNull();
    expect(f.page.isLoadingTeams).toBeFalse();
  });

  it('clears membership and record on 404 and preserves error text', () => {
    const f = fixture();
    f.page.teams = teams; f.page.selectedTeamId = 20;
    f.page.teamRows = snapshot('old').rows; f.page.teamPosition = position; f.page.teamRecord = record;
    f.teams(true); f.teamRequests[0].error({ status: 404 });
    expect(f.page.teamsError).toBe('No se pudieron cargar tus equipos.');
    expect(f.page.teams).toEqual([]);
    expect(f.page.selectedTeamId).toBeNull();
    expect(f.page.teamRows).toEqual([]);
    expect(f.page.teamPosition).toBeNull();
    expect(f.page.teamRecord).toBeNull();
    expect(f.page.isLoadingTeams).toBeFalse();
  });

  it('limits demo team to development and cancels team loads on leave', () => {
    const demo = fixture({ demo: true });
    demo.teams(); demo.teamRequests[0].next([]); demo.teamRequests[0].complete();
    expect(demo.page.teams).toEqual([RANKING_DEMO_TEAM]);
    expect(demo.trace[1]).toEqual(['loadTeam', RANKING_DEMO_TEAM.id, false]);
    const prod = fixture({ demo: true, production: true });
    prod.teams(); prod.leave.next();
    prod.teamRequests[0].next(teams);
    expect(prod.page.teams).toEqual([]);
    expect(prod.page.isLoadingTeams).toBeFalse();
  });
});
