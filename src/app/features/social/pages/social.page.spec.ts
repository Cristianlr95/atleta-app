import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { SocialFacadeService, SocialTabId } from '../services/social-facade.service';
import { SocialPage } from './social.page';
import { ActivityItem, ActivityType } from '../activity/models/activity.models';

describe('SocialPage', () => {
  let component: SocialPage;
  let fixture: ComponentFixture<SocialPage>;
  let facade: ReturnType<typeof buildSocialFacadeMock>;
  let routeSnapshot: {
    queryParamMap: { get: jasmine.Spy<(key: string) => string | null> };
    data: Record<string, unknown>;
  };
  let navigationService: jasmine.SpyObj<NavigationService>;
  let notificationBadgeService: ReturnType<typeof buildNotificationBadgeMock>;

  beforeEach(async () => {
    facade = buildSocialFacadeMock();
    routeSnapshot = {
      queryParamMap: {
        get: jasmine.createSpy('get').and.returnValue(null),
      },
      data: {},
    };
    navigationService = jasmine.createSpyObj<NavigationService>('NavigationService', [
      'safeNavigate',
      'safeNavigateByUrl',
      'goToMainBottomSection',
    ]);
    navigationService.safeNavigate.and.resolveTo(true);
    navigationService.safeNavigateByUrl.and.resolveTo(true);
    navigationService.goToMainBottomSection.and.resolveTo(true);
    notificationBadgeService = buildNotificationBadgeMock();

    await TestBed.configureTestingModule({
      imports: [SocialPage],
      providers: [
        {
          provide: SocialFacadeService,
          useValue: facade,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: routeSnapshot,
          },
        },
        {
          provide: NavigationService,
          useValue: navigationService,
        },
        {
          provide: NotificationBadgeService,
          useValue: notificationBadgeService,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SocialPage);
    component = fixture.componentInstance;
  });

  it('polls only while Social is visible and never creates duplicate timers', fakeAsync(() => {
    const hidden = spyOnProperty(document, 'hidden', 'get').and.returnValue(false);
    component.ionViewWillEnter();
    tick();
    component.ionViewWillEnter();
    tick();
    tick(10000);
    expect(facade.refreshSocialInBackground).toHaveBeenCalledTimes(1);
    hidden.and.returnValue(true);
    tick(10000);
    expect(facade.refreshSocialInBackground).toHaveBeenCalledTimes(1);
    hidden.and.returnValue(false);
    component.ionViewWillLeave();
    tick(20000);
    expect(facade.refreshSocialInBackground).toHaveBeenCalledTimes(1);
    component.ionViewWillEnter();
    tick(10000);
    expect(facade.refreshSocialInBackground).toHaveBeenCalledTimes(2);
    component.ngOnDestroy();
    tick(20000);
    expect(facade.refreshSocialInBackground).toHaveBeenCalledTimes(2);
  }));

  it('loads the route default social tab on enter', async () => {
    routeSnapshot.data['defaultSocialTab'] = 'matches';

    await (component as unknown as { loadOnEnter: () => Promise<void> }).loadOnEnter();

    expect(facade.setActiveTab).toHaveBeenCalledOnceWith('matches');
    expect(facade.initialize).toHaveBeenCalledTimes(1);
    expect(notificationBadgeService.refresh).toHaveBeenCalledTimes(1);
  });

  it('uses query param tab before route data', async () => {
    routeSnapshot.queryParamMap.get.and.returnValue('friends');
    routeSnapshot.data['defaultSocialTab'] = 'matches';

    await (component as unknown as { loadOnEnter: () => Promise<void> }).loadOnEnter();

    expect(facade.setActiveTab).toHaveBeenCalledOnceWith('friends');
  });

  it('ignores invalid tab query params', async () => {
    routeSnapshot.queryParamMap.get.and.returnValue('unknown');

    await (component as unknown as { loadOnEnter: () => Promise<void> }).loadOnEnter();

    expect(facade.setActiveTab).not.toHaveBeenCalled();
    expect(facade.initialize).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent enter loads', async () => {
    let resolveInitialize: (() => void) | undefined;
    facade.initialize.and.returnValue(new Promise<void>((resolve) => {
      resolveInitialize = resolve;
    }));

    const firstLoad = (component as unknown as { loadOnEnter: () => Promise<void> }).loadOnEnter();
    const secondLoad = (component as unknown as { loadOnEnter: () => Promise<void> }).loadOnEnter();

    expect(facade.initialize).toHaveBeenCalledTimes(1);
    resolveInitialize?.();
    await Promise.all([firstLoad, secondLoad]);
    expect(notificationBadgeService.refresh).toHaveBeenCalledTimes(1);
  });

  it('exposes only confirmed or live matches to the invitations panel', () => {
    expect(component.confirmedMatches()).toEqual([
      {
        id: 10,
        title: 'Rojo confirmado',
        scheduledAt: '2026-05-05T20:00:00',
      },
    ]);
  });

  it('shows only actionable match invitations in the matches badge', () => {
    notificationBadgeService.totalPending.set(2);
    facade.unreadCount.set(3);

    const matchesItem = component.bottomNavItems.find((item) => item.id === 'matches');

    expect(matchesItem?.badgeCount).toBe(2);
  });

  it('routes bottom nav actions through NavigationService', () => {
    component.onNavItemSelected('home');
    component.onNavItemSelected('matches');
    component.onNavItemSelected('ranking');
    component.onNavItemSelected('profile');

    expect(navigationService.goToMainBottomSection).toHaveBeenCalledWith('home');
    expect(navigationService.goToMainBottomSection).toHaveBeenCalledWith('matches');
    expect(navigationService.goToMainBottomSection).toHaveBeenCalledWith('ranking');
    expect(navigationService.goToMainBottomSection).toHaveBeenCalledWith('profile');
  });

  it('refreshes shared badges after responding to match invites', async () => {
    await component.onRespondMatchInvite({ inviteId: 21, accept: true });

    expect(facade.respondMatchInvite).toHaveBeenCalledOnceWith(21, true);
    expect(notificationBadgeService.refresh).toHaveBeenCalledTimes(1);
  });

  it('sends each accept/reject decision to its matching request handler and refreshes only match badges', fakeAsync(() => {
    const makeItem = (id: string, requestId?: number): ActivityItem => ({
      id, type: ActivityType.FRIEND_REQUEST_RECEIVED, createdAt: '', isRead: false,
      priority: 'MED', actor: { name: 'QA' }, target: { requestId },
      payload: null, actions: [], title: '', subtitle: '',
    });
    facade.activity.set([
      makeItem('friend-11', 11), makeItem('team-12', 12), makeItem('match-13', 13),
      makeItem('friend-0', 0), makeItem('team-missing'), makeItem('unknown-14', 14),
    ]);

    for (const action of ['ACCEPT', 'REJECT'] as const) {
      for (const activityId of ['friend-11', 'team-12', 'match-13', 'friend-0', 'team-missing', 'unknown-14', 'not-found']) {
        component.onActivityAction({ activityId, action });
      }
      tick();
    }

    expect(facade.respondFriendRequest.calls.allArgs()).toEqual([[11, true], [11, false]]);
    expect(facade.respondTeamInvite.calls.allArgs()).toEqual([[12, true], [12, false]]);
    expect(facade.respondMatchInvite.calls.allArgs()).toEqual([[13, true], [13, false]]);
    expect(notificationBadgeService.refresh).toHaveBeenCalledTimes(2);
    expect(navigationService.safeNavigate).not.toHaveBeenCalled();
  }));

  it('opens the exact player and team selected in Social', () => {
    component.onOpenProfile('22222222-2222-2222-2222-222222222222');
    component.onOpenTeam(77);

    expect(navigationService.safeNavigate).toHaveBeenCalledWith([
      '/players',
      '22222222-2222-2222-2222-222222222222',
    ]);
    expect(navigationService.safeNavigate).toHaveBeenCalledWith(['/teams', '77']);
  });

  it('opens activity context using its player or team identifier', () => {
    component.onOpenContext({ target: { teamId: 91 } } as never);
    component.onOpenContext({ target: { userId: 'player-uuid' } } as never);

    expect(navigationService.safeNavigate).toHaveBeenCalledWith(['/teams', '91']);
    expect(navigationService.safeNavigate).toHaveBeenCalledWith(['/players', 'player-uuid']);
  });
});

function buildSocialFacadeMock() {
  const activeTab = signal<SocialTabId>('activity');
  const unreadCount = signal(0);
  const facade = {
    activeTab: activeTab.asReadonly(),
    isLoading: signal(false).asReadonly(),
    isRefreshing: signal(false).asReadonly(),
    hasSnapshot: signal(true).asReadonly(),
    snapshotStale: signal(false).asReadonly(),
    canShowContent: signal(true).asReadonly(),
    loadError: signal<string | null>(null).asReadonly(),
    activity: signal<ActivityItem[]>([]),
    unreadCount: unreadCount.asReadonly(),
    teams: signal([]).asReadonly(),
    friendships: signal([]).asReadonly(),
    teamInvites: signal([]).asReadonly(),
    matchInvites: signal([]).asReadonly(),
    confirmedMatches: signal([{ id: 10, title: 'Rojo confirmado', scheduledAt: '2026-05-05T20:00:00' }]).asReadonly(),
    pendingFriends: signal([]).asReadonly(),
    pendingTeamInvites: signal([]).asReadonly(),
    pendingMatchInvites: signal([]).asReadonly(),
    inviteTeams: [],
    loadTeamInvitePermissions: jasmine.createSpy('loadTeamInvitePermissions').and.resolveTo(),
    friendCandidates: signal([]).asReadonly(),
    inviteCandidates: signal([]).asReadonly(),
    memberIdsByTeam: signal({}).asReadonly(),
    searchLoading: signal(false).asReadonly(),
    errorMessage: signal(null).asReadonly(),
    successMessage: signal(null).asReadonly(),
    initialize: jasmine.createSpy('initialize').and.resolveTo(),
    refreshSocialInBackground: jasmine.createSpy('refreshSocialInBackground').and.resolveTo(),
    setActiveTab: jasmine.createSpy('setActiveTab').and.callFake((tab: SocialTabId) => activeTab.set(tab)),
    markActivityRead: jasmine.createSpy('markActivityRead').and.resolveTo(),
    markAllActivityRead: jasmine.createSpy('markAllActivityRead').and.resolveTo(),
    friendActionPending: signal(false).asReadonly(),
    socialActionPending: signal(false).asReadonly(),
    invalidateSearch: jasmine.createSpy('invalidateSearch'),
    searchFriendCandidates: jasmine.createSpy('searchFriendCandidates').and.resolveTo(),
    searchInviteCandidates: jasmine.createSpy('searchInviteCandidates').and.resolveTo(),
    sendFriendRequest: jasmine.createSpy('sendFriendRequest').and.resolveTo(),
    respondFriendRequest: jasmine.createSpy('respondFriendRequest').and.resolveTo(),
    respondTeamInvite: jasmine.createSpy('respondTeamInvite').and.resolveTo(),
    respondMatchInvite: jasmine.createSpy('respondMatchInvite').and.resolveTo(),
    sendTeamInvite: jasmine.createSpy('sendTeamInvite').and.resolveTo(),
  };

  return {
    ...facade,
    unreadCount,
  } as unknown as typeof facade & { unreadCount: typeof unreadCount };
}

function buildNotificationBadgeMock() {
  const totalPending = signal(0);

  return {
    totalPending,
    refresh: jasmine.createSpy('refresh').and.resolveTo(),
  };
}
