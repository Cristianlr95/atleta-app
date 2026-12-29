import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthSession } from 'src/app/core/models/auth-session.model';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { RatingsApiService } from '../../../ratings/services/ratings-api.service';
import { OverallRating } from '../../../ratings/models/rating.models';
import { SocialApiService } from '../../../social/services/social-api.service';
import { buildMatchAgenda } from '../../models/match-agenda.models';
import { MatchPlayerSummary, PlayerMatchHistoryItem } from '../../models/match.models';
import { Invitation, MatchType, PlayerInvitationStatus } from '../../models/progressive-match.models';
import { MatchesApiService } from '../../services/matches-api.service';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { InvitationsStore } from '../../stores/invitations.store';
import { MatchesHubPage } from './matches-hub.page';

const day = 86_400_000;

function roster(prefix: string, size: number): MatchPlayerSummary[] {
  return Array.from({ length: size }, (_, index) => ({
    id: index + 1, confirmado: true, player: { atletaUuid: prefix + index, alias: prefix + index },
  }));
}

function match(id: number, offset: number, players: MatchPlayerSummary[] = []): PlayerMatchHistoryItem {
  return {
    id, modalidad: 'CINCO_VS_CINCO', estado: 'CREADO',
    fechaHoraProgramada: new Date(Date.now() + offset * day).toISOString(), players,
  };
}

function agenda(matches: PlayerMatchHistoryItem[], ovr = new Map<string, number | null>()) {
  return buildMatchAgenda({
    matches, ovr, history: [], invitations: [], mvp: new Map(), viewerUuid: 'viewer', now: Date.now(),
  });
}

describe('MatchesHubPage competitive level', () => {
  it('excludes missing OVR and includes a genuine zero in the confirmed squad average', () => {
    const players = roster('a', 10);
    const ratings = new Map(players.map((entry, index) =>
      [entry.player!.atletaUuid, index === 0 ? 80 : index === 1 ? 0 : null] as const));
    expect(agenda([match(1, 1, players)], ratings).upcoming[0].ovr).toEqual({ state: 'PARTIAL', value: 40 });
  });

  it('keeps each roster OVR with its match after grouping and sorting', () => {
    const a = roster('a', 10);
    const b = roster('b', 10);
    const ratings = new Map([...a, ...b].map(({ player }) =>
      [player!.atletaUuid, player!.atletaUuid.startsWith('a') ? 80 : 60] as const));
    const groups = agenda([{ ...match(1, 1), estado: 'INVALIDO' }, match(2, 3, b), match(3, 2, a)], ratings);
    expect(groups.upcoming.map(item => [item.backendId, item.ovr.value])).toEqual([[3, 80], [2, 60]]);
  });

  it('counts unique confirmed players and the explicit creator without counting another captain', () => {
    const players = roster('a', 8);
    const creator = { atletaUuid: 'a-creator', alias: 'Creador' };
    players.push(
      players[0],
      { id: 9, confirmado: false, rol: 'CAPITAN', player: creator },
      { id: 10, confirmado: false, rol: 'CAPITAN', player: { atletaUuid: 'b-captain', alias: 'Capitán' } },
      { id: 11, confirmado: true },
    );
    const [item] = agenda([{ ...match(1, 1, players), creador: creator }]).upcoming;
    expect(item.confirmedCount).toBe(9);
    expect(item.sportStatus).toBe('CREATED');
  });

  it('does not fill the last slot with the viewer and keeps a pending closure visible', () => {
    const groups = agenda([
      match(1, 1, roster('a', 9)),
      { ...match(2, -1), estado: 'INICIADO', closePending: true },
    ]);
    expect(groups.attention.map(item => [item.backendId, item.confirmedCount, item.sportStatus])).toEqual([
      [2, 0, 'CLOSE_PENDING'],
    ]);
    expect(groups.upcoming.map(item => [item.backendId, item.confirmedCount, item.sportStatus])).toEqual([
      [1, 9, 'CREATED'],
    ]);
  });
});

describe('MatchesHubPage loading', () => {
  function session(atletaUuid: string): AuthSession {
    return { user: { atletaUuid, email: '', nombre: atletaUuid }, tokens: { accessToken: 'token' } };
  }

  let page: MatchesHubPage;
  let matches: jasmine.SpyObj<MatchesApiService>;
  let ratings: jasmine.SpyObj<RatingsApiService>;
  let auth: { currentSession: AuthSession | null; sessionRevision: number; session$: BehaviorSubject<AuthSession | null> };
  let invitations: Invitation[];
  let loadInvitations: jasmine.Spy;

  beforeEach(() => {
    const viewer = session('viewer');
    auth = { currentSession: viewer, sessionRevision: 0, session$: new BehaviorSubject<AuthSession | null>(viewer) };
    matches = jasmine.createSpyObj('MatchesApiService', ['getByPlayerOrCreator', 'getByPlayer', 'getById', 'getMatchMvp', 'getClubChallenges']);
    matches.getClubChallenges.and.returnValue(of([]));
    ratings = jasmine.createSpyObj('RatingsApiService', ['getHistory', 'getOverall']);
    invitations = [];
    loadInvitations = jasmine.createSpy().and.resolveTo([]);
    matches.getByPlayerOrCreator.and.returnValue(of([]));
    ratings.getHistory.and.returnValue(of([]));
    TestBed.configureTestingModule({providers: [
      { provide: AuthSessionService, useValue: auth },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}), data: {} } } },
      { provide: MatchesApiService, useValue: matches },
      { provide: RatingsApiService, useValue: ratings },
      { provide: SocialApiService, useValue: {} },
      { provide: NavigationService, useValue: {} },
      { provide: NotificationBadgeService, useValue: { refresh: async () => {} } },
      { provide: InvitationsStore, useValue: { loadInvitationsForAgenda: loadInvitations, invitations: () => invitations } },
    ]});
    page = TestBed.runInInjectionContext(() => new MatchesHubPage());
  });

  afterEach(() => page.ngOnDestroy());

  function flush(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  it('keeps a finalized match in history even if agenda mapping has no linked history', async () => {
    const finished: PlayerMatchHistoryItem = {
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
        player: { atletaUuid: 'viewer', alias: 'CapitanDev' },
        team: { id: 10, nombre: 'Atleta Dev FC' },
        position: { id: 1, nombre: 'Delantero' },
      }],
      events: [],
    };
    matches.getByPlayerOrCreator.and.returnValue(of([finished]));
    ratings.getHistory.and.returnValue(of([]));

    page.ionViewWillEnter();
    await flush();

    expect(page.allMatchHistoryItems.map(item => item.id)).toEqual([64]);
    expect(page.matchHistoryItems.map(item => item.id)).toEqual([64]);
  });

  it('passes the real opposing club to the visible competition history row', async () => {
    matches.getByPlayerOrCreator.and.returnValue(of([{
      ...match(28, -1), estado: 'FINALIZADO', matchType: MatchType.FRIENDLY,
      finalScoreLocal: 3, finalScoreAway: 2,
      players: [{
        id: 1, confirmado: true, teamSide: 'LOCAL',
        player: { atletaUuid: 'viewer', alias: 'Capitan' },
        team: { id: 10, nombre: 'Atleta QA Local' },
        position: { id: 1, nombre: 'Delantero' },
      }],
      matchTeams: [
        { id: 10, esLocal: true, goles: 3, team: { id: 10, nombre: 'Atleta QA Local' } },
        { id: 20, esLocal: false, goles: 2, team: { id: 20, nombre: 'Atleta QA Visita' } },
      ],
    }]));
    page.ionViewWillEnter();
    await flush();
    expect(page.matchHistoryItems[0]).toEqual(jasmine.objectContaining({
      id: 28, teamLabel: 'Atleta QA Local', opponentLabel: 'Atleta QA Visita', scoreLabel: '3 - 2',
    }));
  });

  it('keeps agenda and invitations when ratings history fails, and retries ratings independently', async () => {
    matches.getByPlayerOrCreator.and.returnValue(of([match(1, 1)]));
    ratings.getHistory.and.returnValue(throwError(() => new Error('offline')));
    invitations = [{
      id: 'unlinked', matchId: 'match-0', backendInviteId: 4, targetUuid: 'viewer', targetName: 'Yo',
      status: PlayerInvitationStatus.PENDING, createdAt: '',
    }];
    page.ionViewWillEnter();
    await flush();

    expect(page.viewModel.sources).toEqual({ agenda: 'ready', invitations: 'ready', history: 'error' });
    expect(page.viewModel.groups.upcoming[0].backendId).toBe(1);
    expect(page.viewModel.groups.attention[0].key).toBe('invite:4');
    ratings.getHistory.and.returnValue(of([]));
    page.onRetryLoad('history');
    await flush();

    expect(page.viewModel.sources.history).toBe('empty');
    expect(ratings.getHistory).toHaveBeenCalledTimes(2);
    expect(matches.getByPlayerOrCreator).toHaveBeenCalledTimes(1);
    expect(loadInvitations).toHaveBeenCalledTimes(1);
  });

  it('retains invitations when both agenda endpoints fail and hydrates only previously missing ids', async () => {
    const unavailable = throwError(() => new Error('offline'));
    matches.getByPlayerOrCreator.and.returnValue(unavailable);
    matches.getByPlayer.and.returnValue(unavailable);
    matches.getById.and.returnValue(of(match(8, 1)));
    invitations = [1, 2].map(id => ({
      id: 'invite-' + id, matchId: 'match-8', backendInviteId: id, backendMatchId: 8, targetUuid: 'viewer',
      targetName: 'Yo', status: PlayerInvitationStatus.PENDING, createdAt: '',
    }));
    page.ionViewWillEnter();
    await flush();

    expect(matches.getById).toHaveBeenCalledOnceWith(8);
    expect(page.viewModel.sources.agenda).toBe('partial');
    expect(page.viewModel.groups.attention.map(item => item.backendId)).toEqual([8]);
    expect(page.viewModel.groups.upcoming).toEqual([]);
  });

  it('preserves history controls on reentry and resets them for a different viewer', async () => {
    page.ionViewWillEnter();
    await flush();
    page.historyFiltersOpen = true;
    page.expandedHistoryId = 42;
    page.selectedModalityFilter = 'SIETE_VS_SIETE';
    page.ionViewWillLeave();
    page.ionViewWillEnter();
    await flush();
    expect(page.historyFiltersOpen).toBeTrue();
    expect(page.expandedHistoryId).toBe(42);
    expect(page.selectedModalityFilter).toBe('SIETE_VS_SIETE');
    auth.currentSession = session('other-viewer');
    auth.sessionRevision++;
    auth.session$.next(auth.currentSession);
    await flush();
    expect(page.historyFiltersOpen).toBeFalse();
    expect(page.expandedHistoryId).toBeNull();
    expect(page.selectedModalityFilter).toBe('ALL');
  });

  it('discards late OVR after reentry and session change', async () => {
    const oldOvr = new Subject<OverallRating>();
    const newOvr = new Subject<OverallRating>();
    const oldPlayers = roster('old', 10);
    const newPlayers = roster('new', 10);
    matches.getByPlayerOrCreator.and.returnValues(of([match(1, 1, oldPlayers)]), of([match(2, 1, newPlayers)]), of([]));
    ratings.getOverall.and.callFake(uuid => uuid.startsWith('old') ? oldOvr : newOvr);

    page.ionViewWillEnter();
    await flush();
    expect(page.viewModel.groups.upcoming[0].ovr.state).toBe('LOADING');

    page.ionViewWillLeave();
    page.ionViewWillEnter();
    await flush();
    oldOvr.next({ hybridOVR: 99 } as OverallRating);
    await flush();
    expect(page.viewModel.groups.upcoming.map(item => [item.backendId, item.ovr.value])).toEqual([[2, null]]);

    auth.currentSession = session('new-viewer');
    auth.sessionRevision++;
    auth.session$.next(auth.currentSession);
    newOvr.next({ hybridOVR: 55 } as OverallRating);
    await flush();

    expect(matches.getByPlayerOrCreator).toHaveBeenCalledWith('new-viewer');
    expect(page.viewModel.groups.upcoming).toEqual([]);
    expect(page.viewModel.sources.agenda).toBe('empty');
  });
});
