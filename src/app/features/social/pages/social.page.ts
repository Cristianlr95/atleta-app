import { CommonModule, Location } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { PageLoadGuard } from 'src/app/core/utils/page-load-guard';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';
import { ActivityFeedComponent } from '../activity/components/activity-feed/activity-feed.component';
import { ActivityActionType, ActivityItem } from '../activity/models/activity.models';
import { FriendsPanelComponent } from '../components/friends-panel/friends-panel.component';
import {
  MatchInvitationsPanelComponent,
} from '../components/match-invitations-panel/match-invitations-panel.component';
import { SocialTabsComponent } from '../components/social-tabs/social-tabs.component';
import { TeamsPanelComponent } from '../components/teams-panel/teams-panel.component';
import { SocialFacadeService, SocialTabId } from '../services/social-facade.service';

@Component({
  selector: 'app-social-page',
  standalone: true,
  templateUrl: './social.page.html',
  styleUrls: ['./social.page.scss'],
  imports: [
    CommonModule,
    IonicModule,
    MetallicCardComponent,
    MetallicBottomNavComponent,
    PageNavComponent,
    SocialTabsComponent,
    ActivityFeedComponent,
    FriendsPanelComponent,
    TeamsPanelComponent,
    MatchInvitationsPanelComponent,
  ],
})
export class SocialPage implements OnDestroy {
  @ViewChild('archiveFeedback') private archiveFeedback?: ElementRef<HTMLElement>;
  readonly facade = inject(SocialFacadeService);
  private readonly route = inject(ActivatedRoute);
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);
  private readonly location = inject(Location);

  get showBack(): boolean { return this.route.snapshot.data?.['defaultSocialTab'] === 'matches'; }

  readonly socialIconAsset = 'assets/icons/atleta-raster-v1/ic_social_friends_96.png';

  private socialRefreshHandle?: number;
  private friendSearchHandle?: number;
  private inviteSearchHandle?: number;
  private readonly enterLoadGuard = new PageLoadGuard();
  private lastRequestedTab: SocialTabId | null | undefined;
  private rememberedTab?: SocialTabId;


  readonly pendingFriends = this.facade.pendingFriends;
  readonly pendingTeams = this.facade.pendingTeamInvites;
  readonly pendingMatches = this.facade.pendingMatchInvites;

  readonly acceptedFriendships = computed(() =>
    this.facade.friendships().filter((item) => item.status === 'ACEPTADA'),
  );

  readonly principalTeam = computed(() => this.facade.teams()[0] ?? null);
  readonly otherTeams = computed(() => this.facade.teams().slice(1));
  archivedTeamName = '';

  readonly confirmedMatches = this.facade.confirmedMatches;

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('social', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    const state = this.location.getState() as { archivedTeamName?: unknown } | null;
    this.archivedTeamName = typeof state?.archivedTeamName === 'string' ? state.archivedTeamName : '';
    void this.loadOnEnter();
    this.startSocialRefresh();
  }

  private startSocialRefresh(): void {
    this.stopSocialRefresh();
    this.socialRefreshHandle = window.setInterval(() => {
      if (!document.hidden) void this.facade.refreshSocialInBackground();
    }, 10000);
  }

  private stopSocialRefresh(): void {
    if (this.socialRefreshHandle !== undefined) {
      window.clearInterval(this.socialRefreshHandle);
      this.socialRefreshHandle = undefined;
    }
  }

  ionViewDidEnter(): void {
    if (this.archivedTeamName) this.archiveFeedback?.nativeElement.focus();
  }

  private async loadOnEnter(): Promise<void> {
    await this.enterLoadGuard.runSingle(async () => {
      const requestedTab = this.resolveRequestedTab();
      const tab = requestedTab !== this.lastRequestedTab || this.archivedTeamName
        ? requestedTab
        : this.rememberedTab;
      this.lastRequestedTab = requestedTab;
      if (tab) this.facade.setActiveTab(tab);
      await Promise.all([this.facade.initialize(), this.notificationBadgeService.refresh()]);
    });
  }

  private resolveRequestedTab(): 'activity' | 'friends' | 'teams' | 'matches' | null {
    const requestedTab = this.route.snapshot.queryParamMap.get('tab') ?? this.route.snapshot.data['defaultSocialTab'];
    if (requestedTab === 'activity' || requestedTab === 'friends' || requestedTab === 'teams' || requestedTab === 'matches') {
      return requestedTab;
    }
    return null;
  }

  ngOnDestroy(): void {
    this.stopSocialRefresh();
    this.clearSearchTimers();
  }

  ionViewWillLeave(): void {
    this.stopSocialRefresh();
    this.rememberedTab = this.facade.activeTab();
    this.clearSearchTimers();
  }

  private clearSearchTimers(): void {
    this.facade.invalidateSearch();
    if (this.friendSearchHandle) {
      window.clearTimeout(this.friendSearchHandle);
      this.friendSearchHandle = undefined;
    }
    if (this.inviteSearchHandle) {
      window.clearTimeout(this.inviteSearchHandle);
      this.inviteSearchHandle = undefined;
    }
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }

  onTabSelected(tab: SocialTabId): void {
    if (tab !== this.facade.activeTab()) this.clearSearchTimers();
    this.facade.setActiveTab(tab);
    void this.facade.loadTeamInvitePermissions();
  }

  onActivityAction(event: { activityId: string; action: ActivityActionType }): void {
    const item = this.facade.activity().find((entry) => entry.id === event.activityId);
    if (!item) {
      return;
    }

    if (event.action === 'MARK_READ') {
      void this.facade.markActivityRead(event.activityId);
      return;
    }

    if (event.action === 'ACCEPT') {
      this.onAcceptItem(item);
      return;
    }

    if (event.action === 'REJECT') {
      this.onRejectItem(item);
      return;
    }

    this.onOpenContext(item);
  }

  onOpenContext(item: ActivityItem): void {
    if (item.target.matchId) {
      void this.navigationService.safeNavigate(['/matches', String(item.target.matchId)]);
      return;
    }
    if (item.target.teamId) {
      void this.navigationService.safeNavigate(['/teams', String(item.target.teamId)]);
      return;
    }
    if (item.target.userId) {
      void this.navigationService.safeNavigate(['/players', item.target.userId]);
    }
  }

  onFriendSearch(query: string): void {
    this.facade.invalidateSearch('friends', query.trim().length >= 2);
    if (this.friendSearchHandle) {
      window.clearTimeout(this.friendSearchHandle);
    }
    this.friendSearchHandle = window.setTimeout(() => {
      this.friendSearchHandle = undefined;
      void this.facade.searchFriendCandidates(query);
    }, 320);
  }

  onInviteSearch(query: string): void {
    this.facade.invalidateSearch('teams', query.trim().length >= 2);
    if (this.inviteSearchHandle) {
      window.clearTimeout(this.inviteSearchHandle);
    }
    this.inviteSearchHandle = window.setTimeout(() => {
      this.inviteSearchHandle = undefined;
      void this.facade.searchInviteCandidates(query);
    }, 320);
  }

  onOpenProfile(playerUuid: string): void {
    void this.navigationService.safeNavigate(['/players', playerUuid]);
  }

  onCreateTeam(): void {
    void this.navigationService.safeNavigate(['/sessions/create/team']);
  }

  onOpenTeam(teamId: number): void {
    void this.navigationService.safeNavigate(['/teams', String(teamId)]);
  }

  onOpenMatch(matchId: number): void {
    void this.navigationService.safeNavigate(['/matches', String(matchId)]);
  }

  async onRespondMatchInvite(event: { inviteId: number; accept: boolean }): Promise<void> {
    await this.respondMatchInvite(event.inviteId, event.accept);
  }

  onRetryLoad(): void {
    void this.loadOnEnter();
  }

  onSendTeamInvite(payload: { teamId: number; targetUuid: string }): void {
    void this.facade.sendTeamInvite(payload.teamId, payload.targetUuid);
  }

  private onAcceptItem(item: ActivityItem): void {
    if (!item.target.requestId) {
      return;
    }
    if (item.id.startsWith('friend-')) {
      void this.facade.respondFriendRequest(item.target.requestId, true);
      return;
    }
    if (item.id.startsWith('team-')) {
      void this.facade.respondTeamInvite(item.target.requestId, true);
      return;
    }
    if (item.id.startsWith('match-')) {
      void this.respondMatchInvite(item.target.requestId, true);
    }
  }

  private onRejectItem(item: ActivityItem): void {
    if (!item.target.requestId) {
      return;
    }
    if (item.id.startsWith('friend-')) {
      void this.facade.respondFriendRequest(item.target.requestId, false);
      return;
    }
    if (item.id.startsWith('team-')) {
      void this.facade.respondTeamInvite(item.target.requestId, false);
      return;
    }
    if (item.id.startsWith('match-')) {
      void this.respondMatchInvite(item.target.requestId, false);
    }
  }

  private async respondMatchInvite(inviteId: number, accept: boolean): Promise<void> {
    await this.facade.respondMatchInvite(inviteId, accept);
    await this.notificationBadgeService.refresh();
  }
}

