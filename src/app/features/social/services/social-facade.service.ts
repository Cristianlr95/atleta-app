import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, lastValueFrom } from 'rxjs';
import { ApiError } from 'src/app/core/models/api-error.model';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { DisplayReadCache } from 'src/app/core/services/display-read-cache.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { PlayerInvitationStatus } from 'src/app/features/matches/models/progressive-match.models';
import { MatchStore } from 'src/app/features/matches/stores/match.store';
import { MatchesApiService } from 'src/app/features/matches/services/matches-api.service';
import { PlayerMatchHistoryItem } from 'src/app/features/matches/models/match.models';
import { TEAM_INVITE_FORBIDDEN, TeamInvitationAccessService } from 'src/app/features/teams/services/team-invitation-access.service';
import { ActivityService } from '../activity/services/activity.service';
import { SocialPlayerLookupItem } from '../models/social.models';

export type SocialTabId = 'activity' | 'friends' | 'teams' | 'matches';

const FRIEND_REQUEST_MESSAGES: Readonly<Record<string, string>> = {
  FRIENDSHIP_ALREADY_ACCEPTED: 'Ya son amigos.',
  FRIENDSHIP_REQUEST_PENDING: 'Ya hay una solicitud pendiente.',
  FRIENDSHIP_REQUEST_ALREADY_DECIDED: 'La solicitud ya fue respondida.',
};

@Injectable({ providedIn: 'root' })
export class SocialFacadeService {
  private readonly activityService = inject(ActivityService);
  private readonly displayReadCache = inject(DisplayReadCache);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly teamInvitationAccess = inject(TeamInvitationAccessService);
  private readonly matchStore = inject(MatchStore);
  private readonly matchesApi = inject(MatchesApiService);
  private readonly playerMatchesStore = signal<PlayerMatchHistoryItem[]>([]);
  private readonly errorMapper = inject(ErrorMapperService);
  private readonly activeTabStore = signal<SocialTabId>('activity');
  private readonly friendCandidatesStore = signal<SocialPlayerLookupItem[]>([]);
  private readonly inviteCandidatesStore = signal<SocialPlayerLookupItem[]>([]);
  private readonly friendSearchLoadingStore = signal(false);
  private readonly inviteSearchLoadingStore = signal(false);
  private friendSearchRevision = 0;
  private inviteSearchRevision = 0;
  private readonly socialActionStore = signal<symbol | null>(null);
  private backgroundRefresh: symbol | null = null;
  private visibleSession: { uuid: string; revision: number } | null = null;
  private playerMatchesRefresh: { uuid: string; revision: number; generation: number; promise: Promise<void> } | null = null;
  private readonly successMessageStore = signal<string | null>(null);
  private readonly errorMessageStore = signal<string | null>(null);
  private readonly pendingFriendActions = new Set<string>();

  readonly activeTab = this.activeTabStore.asReadonly();
  readonly friendCandidates = this.friendCandidatesStore.asReadonly();
  readonly inviteCandidates = this.inviteCandidatesStore.asReadonly();
  readonly searchLoading = computed(() => this.friendSearchLoadingStore() || this.inviteSearchLoadingStore());
  readonly socialActionPending = computed(() => this.socialActionStore() !== null);
  // The existing friendship controls share the lock with other Social writes.
  readonly friendActionPending = this.socialActionPending;
  readonly successMessage = this.successMessageStore.asReadonly();
  readonly errorMessage = this.errorMessageStore.asReadonly();

  readonly isLoading = this.activityService.loading;
  readonly isRefreshing = this.activityService.refreshing;
  readonly hasSnapshot = this.activityService.hasSnapshot;
  readonly snapshotStale = this.activityService.snapshotStale;
  readonly canShowContent = this.hasSnapshot;
  readonly loadError = this.activityService.error;
  readonly activity = this.activityService.activity;
  readonly unreadCount = this.activityService.unreadCount;
  readonly teams = this.activityService.teams;
  readonly friendships = this.activityService.friendships;
  readonly teamInvites = this.activityService.teamInvites;
  readonly matchInvites = this.activityService.matchInvites;
  readonly notifications = this.activityService.notifications;
  readonly confirmedMatches = computed(() => this.playerMatchesStore().filter((match) => {
    const required = match.modalidad === 'SIETE_VS_SIETE' ? 14 : match.modalidad === 'SEIS_VS_SEIS' ? 12 : 10;
    return match.estado === 'INICIADO' || (match.estado === 'CREADO' &&
      (match.players ?? []).filter((player) => player.confirmado || player.rol === 'CAPITAN').length >= required);
  }).map((match) => ({
    id: match.id,
    title: `${match.matchTeams?.find((team) => team.esLocal)?.team?.nombre ?? match.matchTeams?.[0]?.team?.nombre ?? 'Equipo'} ${match.estado === 'INICIADO' ? 'en juego' : 'confirmado'}`,
    scheduledAt: match.fechaHoraProgramada,
  })));

  readonly pendingFriends = computed(() =>
    this.activityService
      .friendships()
      .filter((item) => item.status === 'PENDIENTE' && item.targetUuid === this.playerUuid),
  );

  readonly pendingTeamInvites = computed(() =>
    this.activityService
      .teamInvites()
      .filter((item) => item.status === 'PENDIENTE' && item.targetUuid === this.playerUuid),
  );

  readonly pendingMatchInvites = computed(() =>
    this.activityService
      .matchInvites()
      .filter((item) => item.status === 'PENDIENTE' && item.targetUuid === this.playerUuid),
  );

  readonly socialBadgeCount = computed(
    () => this.pendingFriends().length + this.pendingTeamInvites().length + this.pendingMatchInvites().length,
  );

  readonly friendsCount = computed(() =>
    this.activityService.friendships().filter((item) => item.status === 'ACEPTADA').length,
  );

  readonly memberIdsByTeam = this.teamInvitationAccess.memberIdsByTeam;

  get inviteTeams() {
    return this.teams().filter(team => this.teamInvitationAccess.canInvite(team.id));
  }

  get playerUuid(): string | null {
    return this.authSessionService.currentSession?.user.atletaUuid ?? null;
  }

  async initialize(): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    const uuid = this.playerUuid;
    this.clearMessages();
    if (!uuid) {
      this.clearSessionState();
      this.errorMessageStore.set('No se encontro una sesion valida.');
      return;
    }
    if (this.visibleSession && (this.visibleSession.uuid !== uuid || this.visibleSession.revision !== revision)) {
      const tab = this.activeTab();
      this.clearSessionState();
      this.setActiveTab(tab);
    }
    this.visibleSession = { uuid, revision };
    this.teamInvitationAccess.clear();
    try {
      await Promise.all([
        this.activityService.fetchActivity(uuid).then(async () => {
          if (revision === this.authSessionService.sessionRevision) await this.loadTeamInvitePermissions();
        }),
        this.loadPlayerMatches(uuid),
      ]);
    } catch (error) {
      if (revision === this.authSessionService.sessionRevision) this.errorMessageStore.set(this.errorMapper.toUserMessage(error, 'social'));
    }
  }

  setActiveTab(tab: SocialTabId): void {
    this.activeTabStore.set(tab);
  }

  async refresh(): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    const uuid = this.playerUuid;
    if (!uuid) return;
    try {
      await Promise.all([
        this.activityService.fetchActivity(uuid).then(async () => {
          if (revision === this.authSessionService.sessionRevision) await this.loadTeamInvitePermissions();
        }),
        this.loadPlayerMatches(uuid),
      ]);
    } catch (error) {
      if (revision === this.authSessionService.sessionRevision) this.errorMessageStore.set(this.errorMapper.toUserMessage(error, 'social'));
    }
  }

  async refreshSocialInBackground(): Promise<void> {
    const playerUuid = this.playerUuid;
    if (!playerUuid || this.isLoading() || this.socialActionPending() || this.backgroundRefresh !== null) return;
    const token = Symbol('social-refresh');
    this.backgroundRefresh = token;
    try {
      await this.activityService.fetchActivity(playerUuid, true);
    } finally {
      if (this.backgroundRefresh === token) this.backgroundRefresh = null;
    }
  }

  async loadTeamInvitePermissions(): Promise<void> {
    if (!this.playerUuid || this.activeTab() !== 'teams' || this.isLoading() || this.isRefreshing() || this.snapshotStale() || this.loadError()) return;
    await Promise.all(this.teams().map(team => this.loadTeamInvitePermission(team.id)));
  }

  private async loadTeamInvitePermission(teamId: number): Promise<void> {
    await lastValueFrom(this.teamInvitationAccess.loadMembers(teamId)).catch(() => undefined);
  }

  private loadPlayerMatches(playerUuid: string): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    const generation = this.displayReadCache.generation;
    const current = this.playerMatchesRefresh;
    if (current?.uuid === playerUuid && current.revision === revision && current.generation === generation) return current.promise;
    const promise = firstValueFrom(this.matchesApi.getByPlayerOrCreator(playerUuid)).then(matches => {
      if (revision === this.authSessionService.sessionRevision && this.playerUuid === playerUuid && generation === this.displayReadCache.generation) this.playerMatchesStore.set(matches);
    }).finally(() => {
      if (this.playerMatchesRefresh?.promise === promise) this.playerMatchesRefresh = null;
    });
    this.playerMatchesRefresh = { uuid: playerUuid, revision, generation, promise };
    return promise;
  }

  async markActivityRead(activityId: string): Promise<void> {
    await this.activityService.markAsRead(activityId);
  }

  async markAllActivityRead(): Promise<void> {
    await this.activityService.markAllRead();
  }

  async sendFriendRequest(targetUuid: string): Promise<void> {
    const requesterUuid = this.playerUuid;
    if (!requesterUuid || requesterUuid === targetUuid) return;
    if (this.friendships().some(item =>
      (item.status === 'ACEPTADA' || item.status === 'PENDIENTE') &&
      ((item.requesterUuid === requesterUuid && item.targetUuid === targetUuid) ||
       (item.requesterUuid === targetUuid && item.targetUuid === requesterUuid)))) return;
    await this.executeFriendAction(`send:${targetUuid}`, async () => {
      await this.activityService.sendFriendRequest({ requesterUuid, targetUuid });
    }, 'Solicitud enviada.');
  }

  async respondFriendRequest(requestId: number, accept: boolean): Promise<void> {
    const actorUuid = this.playerUuid;
    if (!actorUuid) return;
    await this.executeFriendAction(`decision:${requestId}`, async () => {
      await this.activityService.respondFriendRequest(requestId, { actorUuid, accept });
    }, accept ? 'Solicitud aceptada.' : 'Solicitud rechazada.');
  }

  async respondTeamInvite(inviteId: number, accept: boolean): Promise<void> {
    await this.executeAction(
      async (isCurrent) => {
        if (!this.playerUuid) {
          return;
        }
        await this.activityService.respondTeamInvite(inviteId, { actorUuid: this.playerUuid, accept });
        if (!isCurrent()) return;
        if (accept) this.teamInvitationAccess.clear();
        this.successMessageStore.set(accept ? 'Invitacion aceptada.' : 'Invitacion rechazada.');
        await this.refresh();
      },
      'social',
    );
  }

  async sendTeamInvite(teamId: number, targetUuid: string): Promise<void> {
    const requesterUuid = this.playerUuid;
    if (!requesterUuid || !this.inviteTeams.some(team => team.id === teamId) || this.teamInvitationAccess.isMember(teamId, targetUuid)) return;

    await this.executeAction(
      async (isCurrent) => {
        try {
          await this.activityService.sendTeamInvite({ teamId, requesterUuid, targetUuid });
        } catch (error) {
          if ((error as ApiError | null)?.status !== 403) throw error;
          if (isCurrent()) {
            this.teamInvitationAccess.invalidate(teamId);
            this.errorMessageStore.set(TEAM_INVITE_FORBIDDEN);
            await this.loadTeamInvitePermission(teamId);
          }
          return;
        }
        if (!isCurrent()) return;
        this.successMessageStore.set('Invitacion de equipo enviada.');
        await this.refresh();
      },
      'social',
    );
  }

  async respondMatchInvite(inviteId: number, accept: boolean): Promise<void> {
    await this.executeAction(async (isCurrent) => {
      const actorUuid = this.playerUuid;
      if (!actorUuid) return;
      const invite = this.matchInvites().find((item) => item.id === inviteId);
      if (invite?.matchId && invite.targetUuid === actorUuid) {
        this.matchStore.optimisticPatchByBackendMatchId(invite.matchId, {
          actorUuid,
          status: accept ? PlayerInvitationStatus.ACCEPTED : PlayerInvitationStatus.DECLINED,
        });
      }

      try {
        const response = await this.activityService.respondMatchInvite(inviteId, { actorUuid, accept });
        if (!isCurrent()) return;
        this.successMessageStore.set(
          !accept
            ? 'Invitacion rechazada.'
            : response.status === 'LISTA_ESPERA'
              ? 'El cupo esta completo. Quedaste en lista de espera.'
              : 'Invitacion aceptada.',
        );
      } finally {
        if (isCurrent()) {
          if (invite?.matchId) {
            await this.matchStore.refreshByBackendMatchId(invite.matchId, true);
          }
          if (isCurrent()) await this.refresh();
        }
      }
    }, 'social', false);
  }

  async sendMatchInvite(matchId: number, targetUuid: string, teamId?: number): Promise<void> {
    await this.executeAction(
      async (isCurrent) => {
        if (!this.playerUuid) {
          return;
        }
        await this.activityService.sendMatchInvite({
          matchId,
          teamId,
          requesterUuid: this.playerUuid,
          targetUuid,
        });
        if (!isCurrent()) return;
        this.successMessageStore.set('Invitacion de partido enviada.');
        await this.refresh();
      },
      'social',
    );
  }

  async searchFriendCandidates(query: string): Promise<void> {
    await this.searchCandidates(query, 'friends');
  }

  async searchInviteCandidates(query: string): Promise<void> {
    await this.searchCandidates(query, 'teams');
  }

  // Invalidate immediately on input, not only after the page debounce expires.
  invalidateSearch(scope?: 'friends' | 'teams', pending = false): void {
    if (!scope || scope === 'friends') {
      this.friendSearchRevision++;
      this.friendCandidatesStore.set([]);
      this.friendSearchLoadingStore.set(pending);
    }
    if (!scope || scope === 'teams') {
      this.inviteSearchRevision++;
      this.inviteCandidatesStore.set([]);
      this.inviteSearchLoadingStore.set(pending);
    }
  }

  private async searchCandidates(query: string, scope: 'friends' | 'teams'): Promise<void> {
    const normalized = query.trim();
    const sessionRevision = this.authSessionService.sessionRevision;
    const isFriend = scope === 'friends';
    const candidates = isFriend ? this.friendCandidatesStore : this.inviteCandidatesStore;
    const loading = isFriend ? this.friendSearchLoadingStore : this.inviteSearchLoadingStore;
    this.invalidateSearch(scope);
    const searchRevision = isFriend ? this.friendSearchRevision : this.inviteSearchRevision;
    const isCurrent = () => sessionRevision === this.authSessionService.sessionRevision &&
      searchRevision === (isFriend ? this.friendSearchRevision : this.inviteSearchRevision);
    if (!this.playerUuid || normalized.length < 2) return;
    loading.set(true);
    try {
      const players = await this.activityService.searchPlayers(normalized);
      if (!isCurrent()) return;
      candidates.set(players.filter(item => item.atletaUuid !== this.playerUuid));
      this.errorMessageStore.set(null);
    } catch (error) {
      if (!isCurrent()) return;
      candidates.set([]);
      this.errorMessageStore.set(this.errorMapper.toUserMessage(error, 'social'));
    } finally {
      if (isCurrent()) loading.set(false);
    }
  }

  clearMessages(): void {
    this.successMessageStore.set(null);
    this.errorMessageStore.set(null);
  }

  clearSessionState(): void {
    this.backgroundRefresh = null;
    this.visibleSession = null;
    this.playerMatchesRefresh = null;
    this.socialActionStore.set(null);
    this.activityService.clear();
    this.teamInvitationAccess.clear();
    this.playerMatchesStore.set([]);
    this.activeTabStore.set('activity');
    this.invalidateSearch();
    this.clearMessages();
  }

  private async executeFriendAction(key: string, action: () => Promise<void>, success: string): Promise<void> {
    const operation = `${this.authSessionService.sessionRevision}:${key}`;
    if (this.pendingFriendActions.has(operation)) return;
    this.pendingFriendActions.add(operation);
    this.successMessageStore.set(null);

    try {
      await this.executeAction(async (isCurrent) => {
        try {
          await action();
        } catch (error) {
          const apiError = error as ApiError | null;
          const conflict = apiError?.status === 409 &&
            Object.entries(FRIEND_REQUEST_MESSAGES).find(([code]) => code === apiError.code);
          if (!conflict) throw error;
          if (!isCurrent()) return;
          await this.refresh();
          if (isCurrent() && !this.errorMessageStore() && !this.loadError()) {
            this.errorMessageStore.set(conflict[1]);
          }
          return;
        }
        if (!isCurrent()) return;
        this.successMessageStore.set(success);
        await this.refresh();
      }, 'social');
    } finally {
      this.pendingFriendActions.delete(operation);
    }
  }

  private async executeAction(action: (isCurrent: () => boolean) => Promise<void>, context: 'social', refreshOnConflict = true): Promise<void> {
    if (!this.playerUuid || this.socialActionStore() !== null || this.isRefreshing() || this.snapshotStale()) return;
    const token = Symbol('social-action');
    this.socialActionStore.set(token);
    const revision = this.authSessionService.sessionRevision;
    const isCurrent = () => revision === this.authSessionService.sessionRevision && this.socialActionStore() === token;
    this.clearMessages();
    try {
      await action(isCurrent);
    } catch (error) {
      if (isCurrent()) {
        const code = (error as ApiError | null)?.code;
        if (refreshOnConflict && (code === 'SOCIAL_CONFLICT' || code === 'SOCIAL_REQUEST_INVALID')) {
          await this.refresh();
        }
        if (isCurrent()) this.errorMessageStore.set(this.errorMapper.toUserMessage(error, context));
      }
    } finally {
      if (this.socialActionStore() === token) this.socialActionStore.set(null);
    }
  }
}
