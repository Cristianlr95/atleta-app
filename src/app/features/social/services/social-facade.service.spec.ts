import { signal } from '@angular/core';
import { Subject, of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { MatchStore } from 'src/app/features/matches/stores/match.store';
import { PlayerMatchHistoryItem } from 'src/app/features/matches/models/match.models';
import { MatchesApiService } from 'src/app/features/matches/services/matches-api.service';
import { TeamActiveMember, TeamSummary } from 'src/app/features/teams/models/team.models';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { ActivityService } from '../activity/services/activity.service';
import { SocialApiService } from './social-api.service';
import { MatchService } from 'src/app/features/matches/services/match.service';
import { SocialFacadeService } from './social-facade.service';
import { SocialPlayerLookupItem } from '../models/social.models';

describe('SocialFacadeService', () => {
  let activityService: jasmine.SpyObj<ActivityService>;
  let facade: SocialFacadeService;
  let matchesApi: jasmine.SpyObj<MatchesApiService>;
  let matchStore: jasmine.SpyObj<MatchStore>;
  let teams: ReturnType<typeof signal<TeamSummary[]>>;
  let teamApi: jasmine.SpyObj<TeamApiService>;

  beforeEach(() => {
    teams = signal<TeamSummary[]>([]);
    activityService = buildActivityServiceMock(teams);
    teamApi = jasmine.createSpyObj<TeamApiService>('TeamApiService', ['getActiveMembers']);
    teamApi.getActiveMembers.and.returnValue(of([]));
    matchesApi = jasmine.createSpyObj<MatchesApiService>('MatchesApiService', ['getByPlayerOrCreator']);
    matchesApi.getByPlayerOrCreator.and.returnValue(of([]));
    matchStore = jasmine.createSpyObj<MatchStore>('MatchStore', ['optimisticPatchByBackendMatchId', 'refreshByBackendMatchId', 'refresh']);
    matchStore.refresh.and.resolveTo(null);
    TestBed.configureTestingModule({
      providers: [
        SocialFacadeService,
        { provide: ActivityService, useValue: activityService },
        { provide: TeamApiService, useValue: teamApi },
        {
          provide: AuthSessionService,
          useValue: {
        currentSession: {
          user: {
            atletaUuid: 'me',
          },
        },
          } as AuthSessionService,
        },
        {
          provide: MatchStore,
          useValue: matchStore,
        },
        { provide: MatchesApiService, useValue: matchesApi },
        {
          provide: ErrorMapperService,
          useValue: {
            toUserMessage: jasmine.createSpy('toUserMessage').and.returnValue('No se pudo completar la accion.'),
          } as unknown as ErrorMapperService,
        },
      ],
    });
    facade = TestBed.inject(SocialFacadeService);
  });

  for (const { label, creator, role, allowed } of [
    { label: 'founding captain', creator: 'me', role: 'CAPITAN', allowed: true },
    { label: 'successor captain', creator: 'founder', role: 'CAPITAN', allowed: true },
    { label: 'former captain who founded the team', creator: 'me', role: 'JUGADOR', allowed: false },
    { label: 'regular member', creator: 'founder', role: 'JUGADOR', allowed: false },
    { label: 'outsider', creator: 'founder', role: undefined, allowed: false },
  ] as const) {
    it(`checks the active roster before sending for a ${label}`, async () => {
      teams.set([{ id: 7, nombre: 'Azul', creadorUuid: creator }]);
      const roster = allowed ? [member('me', 'CAPITAN')] : [member('other', 'CAPITAN'), ...(role ? [member('me', role)] : [])];
      teamApi.getActiveMembers.and.returnValue(of(roster));
      facade.setActiveTab('teams');
      await facade.initialize();
      expect(facade.inviteTeams.map(team => team.id)).toEqual(allowed ? [7] : []);
      await facade.sendTeamInvite(7, 'target');
      await facade.sendTeamInvite(99, 'target');
      expect(activityService.sendTeamInvite.calls.allArgs()).toEqual(
        allowed ? [[{ teamId: 7, requesterUuid: 'me', targetUuid: 'target' }]] : [],
      );
    });
  }

  it('refreshes the team permission after a rejected invitation and on reentry', async () => {
    teams.set([{ id: 7, nombre: 'Azul', creadorUuid: 'me' }]);
    teamApi.getActiveMembers.and.returnValue(of([member('me', 'CAPITAN')]));
    facade.setActiveTab('teams');
    await facade.initialize();

    teamApi.getActiveMembers.and.returnValue(of([member('me', 'JUGADOR'), member('other', 'CAPITAN')]));
    activityService.sendTeamInvite.and.rejectWith({ status: 403 });
    await facade.sendTeamInvite(7, 'target');
    expect(facade.errorMessage()).toContain('capitán activo');
    await facade.sendTeamInvite(7, 'target');
    expect(activityService.sendTeamInvite).toHaveBeenCalledTimes(1);

    const roster = new Subject<TeamActiveMember[]>();
    teamApi.getActiveMembers.and.returnValue(roster);
    activityService.sendTeamInvite.and.resolveTo();
    const entering = facade.initialize();
    expect(facade.inviteTeams).toEqual([]);
    await Promise.resolve();
    roster.next([member('me', 'CAPITAN')]);
    roster.complete();
    await entering;
    await facade.sendTeamInvite(7, 'target');
    expect(activityService.sendTeamInvite).toHaveBeenCalledTimes(2);
    expect(teamApi.getActiveMembers.calls.allArgs()).toEqual([[7], [7], [7]]);
  });

  it('shows full and live matches but not partial or finished matches', async () => {
    const full = { id: 12, estado: 'CREADO', modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: '2030-01-01T12:00:00', players: Array.from({ length: 10 }, () => ({ confirmado: true })) };
    const partial = { ...full, id: 13, players: full.players.slice(0, 2) };
    const live = { ...partial, id: 14, estado: 'INICIADO' };
    const finished = { ...full, id: 15, estado: 'FINALIZADO' };
    matchesApi.getByPlayerOrCreator.and.returnValue(of([full, partial, live, finished] as unknown as PlayerMatchHistoryItem[]));

    await facade.initialize();

    expect(matchesApi.getByPlayerOrCreator).toHaveBeenCalledOnceWith('me');
    expect(facade.confirmedMatches().map(match => match.id)).toEqual([12, 14]);
    expect(matchStore.refresh).not.toHaveBeenCalled();
  });

  it('loads a large list of full matches', async () => {
    const matches = Array.from({ length: 20 }, (_, index) => ({ id: index + 1, estado: 'CREADO', modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: '2030-01-01T12:00:00', players: Array.from({ length: 10 }, () => ({ confirmado: true })) })) as unknown as PlayerMatchHistoryItem[];
    matchesApi.getByPlayerOrCreator.and.returnValue(of(matches));
    await facade.initialize();
    expect(matchesApi.getByPlayerOrCreator).toHaveBeenCalledTimes(1);
    expect(facade.confirmedMatches().length).toBe(20);
    expect(matchStore.refresh).not.toHaveBeenCalled();
  });

  it('ignores an older successful search after a newer result', async () => {
    let finish!: (players: SocialPlayerLookupItem[]) => void;
    const older = new Promise<SocialPlayerLookupItem[]>(resolve => { finish = resolve; });
    activityService.searchPlayers.and.returnValues(older, Promise.resolve([{ atletaUuid: 'new', alias: 'Nuevo' }]));
    const first = facade.searchFriendCandidates('old');
    await facade.searchFriendCandidates('new');
    finish([{ atletaUuid: 'old', alias: 'Anterior' }]);
    await first;
    expect(facade.friendCandidates().map(item => item.atletaUuid)).toEqual(['new']);
    expect(facade.searchLoading()).toBeFalse();
  });

  it('ignores a stale failure without clearing a newer pending search', async () => {
    let fail!: (error: Error) => void;
    let finish!: (players: SocialPlayerLookupItem[]) => void;
    activityService.searchPlayers.and.returnValues(
      new Promise<SocialPlayerLookupItem[]>((_, reject) => { fail = reject; }),
      new Promise<SocialPlayerLookupItem[]>(resolve => { finish = resolve; }),
    );
    const first = facade.searchInviteCandidates('old');
    const second = facade.searchInviteCandidates('new');
    fail(new Error('stale'));
    await first;
    expect(facade.searchLoading()).toBeTrue();
    expect(facade.errorMessage()).toBeNull();
    finish([{ atletaUuid: 'new', alias: 'Nuevo' }]);
    await second;
    expect(facade.inviteCandidates().map(item => item.atletaUuid)).toEqual(['new']);
    expect(facade.searchLoading()).toBeFalse();
  });

  it('invalidates an in-flight friend search immediately during input debounce', async () => {
    let finish!: (players: SocialPlayerLookupItem[]) => void;
    activityService.searchPlayers.and.returnValue(new Promise(resolve => { finish = resolve; }));
    const first = facade.searchFriendCandidates('old');
    facade.invalidateSearch('friends', true);
    finish([{ atletaUuid: 'old', alias: 'Anterior' }]);
    await first;
    expect(facade.friendCandidates()).toEqual([]);
    expect(facade.searchLoading()).toBeTrue();
    await facade.searchFriendCandidates('');
    expect(facade.searchLoading()).toBeFalse();
  });

  it('keeps a cleared search empty when an older response arrives', async () => {
    let finish!: (players: SocialPlayerLookupItem[]) => void;
    activityService.searchPlayers.and.returnValue(new Promise(resolve => { finish = resolve; }));
    const first = facade.searchInviteCandidates('old');
    await facade.searchInviteCandidates('');
    finish([{ atletaUuid: 'old', alias: 'Anterior' }]);
    await first;
    expect(facade.inviteCandidates()).toEqual([]);
    expect(facade.searchLoading()).toBeFalse();
  });

  it('does not overlap background snapshots and does not reload the visible page', async () => {
    let finish!: () => void;
    activityService.fetchActivity.and.returnValue(new Promise<void>(resolve => { finish = resolve; }));
    const pending = facade.refreshSocialInBackground();
    await facade.refreshSocialInBackground();
    expect(activityService.fetchActivity).toHaveBeenCalledOnceWith('me', true);
    expect(matchesApi.getByPlayerOrCreator).not.toHaveBeenCalled();
    finish();
    await pending;
    activityService.fetchActivity.and.resolveTo();
    await facade.refreshSocialInBackground();
    expect(activityService.fetchActivity).toHaveBeenCalledTimes(2);
  });

  it('skips background refresh during a friendship write', async () => {
    let finish!: () => void;
    activityService.sendFriendRequest.and.returnValue(new Promise<void>(resolve => { finish = resolve; }));
    const pending = facade.sendFriendRequest('friend');
    await facade.refreshSocialInBackground();
    expect(activityService.fetchActivity).not.toHaveBeenCalled();
    finish();
    await pending;
    expect(activityService.fetchActivity).toHaveBeenCalledOnceWith('me');
  });

  it('serializes friendship writes until the refresh finishes', async () => {
    let finish!: () => void;
    activityService.sendFriendRequest.and.returnValue(new Promise<void>(resolve => { finish = resolve; }));
    const first = facade.sendFriendRequest('friend');
    expect(facade.friendActionPending()).toBeTrue();
    await facade.sendFriendRequest('friend');
    await facade.respondFriendRequest(1, true);
    expect(activityService.sendFriendRequest).toHaveBeenCalledTimes(1);
    expect(activityService.respondFriendRequest).not.toHaveBeenCalled();
    let finishRefresh!: () => void;
    activityService.fetchActivity.and.returnValue(new Promise<void>(resolve => { finishRefresh = resolve; }));
    finish();
    await Promise.resolve();
    expect(facade.friendActionPending()).toBeTrue();
    await facade.respondFriendRequest(1, false);
    expect(activityService.respondFriendRequest).not.toHaveBeenCalled();
    finishRefresh();
    await first;
    expect(facade.friendActionPending()).toBeFalse();
  });

  it('blocks contradictory decisions and releases the lock after a failure', async () => {
    let fail!: (error: Error) => void;
    activityService.respondFriendRequest.and.returnValue(new Promise<void>((_, reject) => { fail = reject; }));
    const first = facade.respondFriendRequest(1, true);
    await facade.respondFriendRequest(1, false);
    expect(activityService.respondFriendRequest).toHaveBeenCalledTimes(1);
    fail(new Error('failed'));
    await first;
    expect(facade.friendActionPending()).toBeFalse();
    expect(facade.errorMessage()).toBe('No se pudo completar la accion.');
    activityService.respondFriendRequest.and.resolveTo();
    await facade.respondFriendRequest(1, false);
    expect(activityService.respondFriendRequest).toHaveBeenCalledTimes(2);
    expect(facade.friendActionPending()).toBeFalse();
  });

  it('clears stale friend candidates when search fails', async () => {
    activityService.searchPlayers.and.resolveTo([{ atletaUuid: 'friend', alias: 'Nueve' }]);
    await facade.searchFriendCandidates('nueve');
    expect(facade.friendCandidates().length).toBe(1);

    activityService.searchPlayers.and.rejectWith(new Error('boom'));
    await facade.searchFriendCandidates('arquero');

    expect(facade.friendCandidates()).toEqual([]);
    expect(facade.errorMessage()).toBe('No se pudo completar la accion.');
  });

  it('clears stale team invite candidates when search fails', async () => {
    activityService.searchPlayers.and.resolveTo([{ atletaUuid: 'target', alias: 'Diez' }]);
    await facade.searchInviteCandidates('diez');
    expect(facade.inviteCandidates().length).toBe(1);

    activityService.searchPlayers.and.rejectWith(new Error('boom'));
    await facade.searchInviteCandidates('lateral');

    expect(facade.inviteCandidates()).toEqual([]);
    expect(facade.errorMessage()).toBe('No se pudo completar la accion.');
  });
});

describe('ActivityService silent social refresh', () => {
  let service: ActivityService;
  let friendships: jasmine.Spy;
  const pending = { id: 1, requesterUuid: 'other', targetUuid: 'me', requesterAlias: 'Other', targetAlias: 'Me', status: 'PENDIENTE', createdAt: '2026-01-01T00:00:00Z' };

  beforeEach(() => {
    friendships = jasmine.createSpy('getFriendships').and.returnValue(of([]));
    TestBed.configureTestingModule({ providers: [
      ActivityService,
      { provide: SocialApiService, useValue: { getFriendships: friendships, getTeamInvites: () => of([]), getMatchInvites: () => of([]), getNotifications: () => of([]) } },
      { provide: TeamApiService, useValue: { getByPlayer: () => of([]) } },
      { provide: MatchService, useValue: { activeMatches: () => [] } },
    ] });
    service = TestBed.inject(ActivityService);
  });

  it('updates friendships without a foreground spinner', async () => {
    const response = new Subject<unknown[]>();
    friendships.and.returnValue(response);
    const load = service.fetchActivity('me', true);
    expect(service.loading()).toBeFalse();
    response.next([pending]);
    response.complete();
    await load;
    expect(service.friendships().length).toBe(1);
    expect(service.activity().length).toBe(1);
    expect(service.error()).toBeNull();
  });

  it('ignores older background snapshots after a foreground refresh or clear', async () => {
    const old = new Subject<unknown[]>();
    friendships.and.returnValues(old, of([pending]));
    const background = service.fetchActivity('me', true);
    await service.fetchActivity('me');
    old.next([]);
    old.complete();
    await background;
    expect(service.friendships().length).toBe(1);
    const stale = new Subject<unknown[]>();
    friendships.and.returnValue(stale);
    const after = service.fetchActivity('me', true);
    service.clear();
    stale.next([pending]);
    stale.complete();
    await after;
    expect(service.friendships()).toEqual([]);
  });

  it('retains the visible snapshot on a background error', async () => {
    friendships.and.returnValue(of([pending]));
    await service.fetchActivity('me');
    const response = new Subject<unknown[]>();
    friendships.and.returnValue(response);
    const load = service.fetchActivity('me', true);
    response.error(new Error('offline'));
    await load;
    expect(service.friendships().length).toBe(1);
    expect(service.error()).toBeNull();
    expect(service.loading()).toBeFalse();
  });
});

function member(playerUuid: string, rol: 'CAPITAN' | 'JUGADOR') {
  return { playerUuid, alias: playerUuid, rol, primaryPositionId: null, primaryPositionName: null };
}

function buildActivityServiceMock(teams: ReturnType<typeof signal<TeamSummary[]>>): jasmine.SpyObj<ActivityService> {
  const empty = signal([]);
  return {
    loading: signal(false).asReadonly(),
    error: signal<string | null>(null).asReadonly(),
    activity: empty.asReadonly(),
    unreadCount: signal(0).asReadonly(),
    teams: teams.asReadonly(),
    friendships: empty.asReadonly(),
    teamInvites: empty.asReadonly(),
    matchInvites: empty.asReadonly(),
    notifications: empty.asReadonly(),
    fetchActivity: jasmine.createSpy('fetchActivity').and.resolveTo(),
    markAsRead: jasmine.createSpy('markAsRead').and.resolveTo(),
    markAllRead: jasmine.createSpy('markAllRead').and.resolveTo(),
    sendFriendRequest: jasmine.createSpy('sendFriendRequest').and.resolveTo(),
    respondFriendRequest: jasmine.createSpy('respondFriendRequest').and.resolveTo(),
    sendTeamInvite: jasmine.createSpy('sendTeamInvite').and.resolveTo(),
    respondTeamInvite: jasmine.createSpy('respondTeamInvite').and.resolveTo(),
    sendMatchInvite: jasmine.createSpy('sendMatchInvite').and.resolveTo(),
    respondMatchInvite: jasmine.createSpy('respondMatchInvite').and.resolveTo(),
    searchPlayers: jasmine.createSpy('searchPlayers'),
  } as unknown as jasmine.SpyObj<ActivityService>;
}
