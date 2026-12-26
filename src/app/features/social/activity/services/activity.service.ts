import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, forkJoin, timeout } from 'rxjs';
import { MatchService } from 'src/app/features/matches/services/match.service';
import { TeamSummary } from 'src/app/features/teams/models/team.models';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import {
  CreateFriendRequestPayload,
  CreateMatchInvitePayload,
  CreateTeamInvitePayload,
  RespondRequestPayload,
  SocialNotificationItem,
  SocialPlayerLookupItem,
  SocialRequestItem,
} from '../../models/social.models';
import { SocialApiService } from '../../services/social-api.service';
import { ActivityItem } from '../models/activity.models';
import { buildActivityItems, dedupeActivityById, groupSimilarActivityEvents } from '../utils/activity-feed-mapper.util';

@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly socialApiService = inject(SocialApiService);
  private readonly teamApiService = inject(TeamApiService);
  private readonly matchService = inject(MatchService);
  private readonly playerUuid = signal<string | null>(null);
  private revision = 0;
  private fetchRevision = 0;
  private readonly loadingStore = signal(false);
  private readonly errorStore = signal<string | null>(null);
  private readonly activityStore = signal<ActivityItem[]>([]);
  private readonly friendshipsStore = signal<SocialRequestItem[]>([]);
  private readonly teamInvitesStore = signal<SocialRequestItem[]>([]);
  private readonly matchInvitesStore = signal<SocialRequestItem[]>([]);
  private readonly notificationsStore = signal<SocialNotificationItem[]>([]);
  private readonly teamsStore = signal<TeamSummary[]>([]);

  readonly loading = this.loadingStore.asReadonly();
  readonly error = this.errorStore.asReadonly();
  readonly activity = this.activityStore.asReadonly();
  readonly friendships = this.friendshipsStore.asReadonly();
  readonly teamInvites = this.teamInvitesStore.asReadonly();
  readonly matchInvites = this.matchInvitesStore.asReadonly();
  readonly notifications = this.notificationsStore.asReadonly();
  readonly teams = this.teamsStore.asReadonly();
  readonly unreadCount = computed(() => this.activityStore().filter((item) => !item.isRead).length);

  async fetchActivity(playerUuid: string, background = false): Promise<void> {
    if (background && this.loadingStore()) return;
    const revision = this.revision;
    const fetchRevision = ++this.fetchRevision;
    const isCurrent = () => revision === this.revision && fetchRevision === this.fetchRevision;
    this.playerUuid.set(playerUuid);
    if (!background) {
      this.loadingStore.set(true);
      this.errorStore.set(null);
    }

    try {
      const snapshot$ = forkJoin({
          teams: this.teamApiService.getByPlayer(playerUuid),
          friendships: this.socialApiService.getFriendships(playerUuid),
          teamInvites: this.socialApiService.getTeamInvites(playerUuid),
          matchInvites: this.socialApiService.getMatchInvites(playerUuid),
          notifications: this.socialApiService.getNotifications(playerUuid),
        });
      const snapshot = await firstValueFrom(background ? snapshot$.pipe(timeout(8000)) : snapshot$);
      if (!isCurrent()) return;

      this.errorStore.set(null);
      this.teamsStore.set(snapshot.teams);
      this.friendshipsStore.set(snapshot.friendships);
      this.teamInvitesStore.set(snapshot.teamInvites);
      this.matchInvitesStore.set(snapshot.matchInvites);
      this.notificationsStore.set(snapshot.notifications);

      const raw = buildActivityItems(
        {
          ...snapshot,
          activeMatches: this.matchService.activeMatches(),
        },
        playerUuid,
      );

      const previous = new Map(this.activityStore().map(item => [item.id, item]));
      const items = this.groupSimilarEvents(dedupeActivityById(raw));
      // Keep locally read synthetic events read while their content is unchanged.
      // Persisted notifications always follow the server's read state.
      this.activityStore.set(background ? items.map(item => {
        const old = previous.get(item.id);
        return item.target.notificationId == null && old?.isRead && old.type === item.type &&
          old.title === item.title && old.subtitle === item.subtitle
          ? { ...item, isRead: true } : item;
      }) : items);
    } catch {
      if (isCurrent() && !background) this.errorStore.set('No se pudo cargar la actividad social.');
    } finally {
      if (isCurrent() && !background) this.loadingStore.set(false);
    }
  }

  async markAsRead(activityId: string): Promise<void> {
    const item = this.activityStore().find((entry) => entry.id === activityId);
    if (!item) {
      return;
    }

    this.activityStore.update((items) => items.map((entry) => (entry.id === activityId ? { ...entry, isRead: true } : entry)));

    const playerUuid = this.playerUuid();
    if (item.target.notificationId && playerUuid) {
      try {
        await firstValueFrom(this.socialApiService.markNotificationRead(item.target.notificationId, playerUuid));
      } catch {
        return;
      }
    }
  }

  async markAllRead(): Promise<void> {
    const revision = this.revision;
    const unread = this.activityStore().filter((item) => !item.isRead);
    for (const item of unread) {
      if (revision !== this.revision) return;
      await this.markAsRead(item.id);
    }
  }

  getUnreadCount(): number {
    return this.unreadCount();
  }

  async sendFriendRequest(payload: CreateFriendRequestPayload): Promise<void> {
    await firstValueFrom(this.socialApiService.createFriendRequest(payload));
  }

  async respondFriendRequest(requestId: number, payload: RespondRequestPayload): Promise<void> {
    await firstValueFrom(this.socialApiService.respondFriendRequest(requestId, payload));
  }

  async sendTeamInvite(payload: CreateTeamInvitePayload): Promise<void> {
    await firstValueFrom(this.socialApiService.createTeamInvite(payload));
  }

  async respondTeamInvite(inviteId: number, payload: RespondRequestPayload): Promise<void> {
    await firstValueFrom(this.socialApiService.respondTeamInvite(inviteId, payload));
  }

  async sendMatchInvite(payload: CreateMatchInvitePayload): Promise<void> {
    await firstValueFrom(this.socialApiService.createMatchInvite(payload));
  }

  async respondMatchInvite(inviteId: number, payload: RespondRequestPayload): Promise<SocialRequestItem> {
    return firstValueFrom(this.socialApiService.respondMatchInvite(inviteId, payload));
  }

  async searchPlayers(query: string): Promise<SocialPlayerLookupItem[]> {
    return firstValueFrom(this.socialApiService.searchPlayers(query));
  }

  groupSimilarEvents(items: ActivityItem[]): ActivityItem[] {
    return groupSimilarActivityEvents(items);
  }

  clear(): void {
    this.revision++;
    this.playerUuid.set(null);
    this.loadingStore.set(false);
    this.errorStore.set(null);
    this.activityStore.set([]);
    this.friendshipsStore.set([]);
    this.teamInvitesStore.set([]);
    this.matchInvitesStore.set([]);
    this.notificationsStore.set([]);
    this.teamsStore.set([]);
  }
}
