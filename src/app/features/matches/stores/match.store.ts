import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, map, of, timeout } from 'rxjs';
import { ResourceStore } from 'src/app/core/store/resource-store';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { SocialRequestItem } from 'src/app/features/social/models/social.models';
import { SocialApiService } from '../../social/services/social-api.service';
import { MatchResponse } from '../models/match.models';
import { MatchLiveEvent } from '../models/match-live-event.models';
import {
  Match,
  MatchParticipant,
  MatchStatus,
  PlayerInvitationStatus,
  Venue,
} from '../models/progressive-match.models';
import { MatchLifecycleState, MatchState, resolveLifecycleState } from '../models/match-state.models';
import { MatchLoadSnapshot, MatchService } from '../services/match.service';
import { MatchLiveEventRegistryService } from '../services/match-live-event-registry.service';
import { MatchTeamPositionService } from '../services/match-team-position.service';
import { MatchVenueResolverService } from '../services/match-venue-resolver.service';
import { MatchesApiService } from '../services/matches-api.service';
import { buildConfirmedPlayers, buildMatchProgress } from '../utils/match-state-presenter.util';
import { buildUnifiedMatchParticipants } from '../utils/match-participant-mapper.util';
import { withLocalMatchInviteFallback } from '../utils/match-invite-fallback.util';
import { isClosePendingFallback, mapBackendMatchStatus } from '../utils/match-backend-state.util';
import { InvitationsStore } from './invitations.store';

interface MatchStorePatch {
  actorUuid: string;
  status: PlayerInvitationStatus;
}

@Injectable({ providedIn: 'root' })
export class MatchStore extends ResourceStore<MatchState> {
  private readonly ttlMs = 20000;
  private readonly requestTimeoutMs = 5000;
  private readonly matchService = inject(MatchService);
  private readonly authSession = inject(AuthSessionService);
  private readonly liveEventRegistry = inject(MatchLiveEventRegistryService);
  private readonly matchTeamPositionService = inject(MatchTeamPositionService);
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly socialApiService = inject(SocialApiService);
  private readonly matchVenueResolverService = inject(MatchVenueResolverService);
  private readonly invitationsStore = inject(InvitationsStore);
  private readonly liveVersionStore = signal<Record<string, number>>({});

  readonly liveVersion = this.liveVersionStore.asReadonly();
  readonly hasData = (matchId: string) => computed(() => !!this.selectState(matchId)().data);

  constructor() {
    super();
  }

  load(matchId: string): Promise<MatchState | null> {
    return this.loadWithPolicy(matchId, () => this.fetchMatchState(matchId), { ttlMs: this.ttlMs });
  }

  refresh(matchId: string, force = false): Promise<MatchState | null> {
    return this.loadWithPolicy(matchId, () => this.fetchMatchState(matchId), { force, ttlMs: this.ttlMs });
  }

  optimisticPatch(matchId: string, patch: MatchStorePatch): void {
    const current = this.getData(matchId);
    if (!current) {
      return;
    }

    const nextParticipants = current.participants.map((item) =>
      item.userId === patch.actorUuid ? { ...item, status: patch.status } : item,
    );

    this.setData(matchId, this.rebuildDerivedState(current, nextParticipants));
  }

  optimisticPatchByBackendMatchId(backendMatchId: number, patch: MatchStorePatch): void {
    if (!backendMatchId) {
      return;
    }

    const entries = this.entries();
    for (const [key, entry] of Object.entries(entries)) {
      if (!entry.data || entry.data.backendMatchId !== backendMatchId) {
        continue;
      }
      this.optimisticPatch(key, patch);
    }
  }

  async refreshByBackendMatchId(backendMatchId: number, force = true): Promise<void> {
    if (!backendMatchId) {
      return;
    }

    const entries = this.entries();
    const targets = Object.entries(entries)
      .filter(([, entry]) => entry.data?.backendMatchId === backendMatchId)
      .map(([key]) => key);

    if (targets.length === 0) {
      await this.refresh(String(backendMatchId), force);
      await this.refresh(`match-${backendMatchId}`, force);
      return;
    }

    await Promise.all(
      targets.map((key) =>
        this.refresh(key, force).catch(() => null),
      ),
    );
  }

  acknowledgeLiveUpdate(matchId: string): void {
    this.liveVersionStore.update((state) => ({
      ...state,
      [matchId]: (state[matchId] ?? 0) + 1,
    }));
  }

  applyLiveEvent(event: MatchLiveEvent): boolean {
    if (!event.id || this.liveEventRegistry.hasProcessed(event.id)) {
      return false;
    }

    if (
      (event.type === 'INVITE_ACCEPTED' ||
        event.type === 'INVITE_DECLINED' ||
        event.type === 'INVITE_PENDING') &&
      event.actorUuid &&
      event.status
    ) {
      this.optimisticPatchByBackendMatchId(event.backendMatchId, {
        actorUuid: event.actorUuid,
        status: event.status,
      });
    }

    if (event.type === 'MATCH_STATUS_CHANGED' && event.nextMatchStatus) {
      const entries = this.entries();
      for (const [key, entry] of Object.entries(entries)) {
        const data = entry.data;
        if (!data || data.backendMatchId !== event.backendMatchId) {
          continue;
        }

        const rebuilt = this.rebuildDerivedState(
          { ...data, match: { ...data.match, status: event.nextMatchStatus } },
          data.participants,
        );
        this.setData(key, rebuilt);
      }
    }

    this.liveEventRegistry.markProcessed(event.id);
    return true;
  }

  override clear(matchId?: string): void {
    super.clear(matchId);
    if (!matchId) {
      this.liveEventRegistry.clear();
      this.liveVersionStore.set({});
    }
  }

  private async fetchMatchState(routeMatchId: string): Promise<MatchState | null> {
    const revision = this.authSession.sessionRevision;
    const snapshot = await this.matchService.ensureMatchSnapshotLoaded(routeMatchId);
    if (revision !== this.authSession.sessionRevision) return null;
    if (!snapshot) {
      throw new Error('No se pudo cargar el partido.');
    }

    const loadedMatch = snapshot.match;
    const backendMatchId = loadedMatch.backendMatchId;
    if (!backendMatchId) {
      throw new Error('El partido no tiene identificador de backend.');
    }

    const inputs = await this.loadMatchInputs(snapshot, backendMatchId);
    if (revision !== this.authSession.sessionRevision) return null;

    const clubManagement = await this.loadClubManagement(inputs[0], backendMatchId);
    if (revision !== this.authSession.sessionRevision) return null;
    return this.assembleMatchState(routeMatchId, loadedMatch, backendMatchId, inputs, clubManagement);
  }

  private assembleMatchState(routeMatchId: string, loadedMatch: Match, backendMatchId: number,
                             inputs: Awaited<ReturnType<MatchStore['loadMatchInputs']>>,
                             clubManagement: MatchResponse | null): MatchState {
    const [matchResponse, invites, positionMap, venue] = inputs;
    const localMatchId = loadedMatch.id;
    const apiHydratedMatch = matchResponse ? this.matchService.syncMatchFromApi(matchResponse) : loadedMatch;
    this.invitationsStore.hydrateMatchInvitations(apiHydratedMatch.id, backendMatchId, invites);
    const effectiveInvites = withLocalMatchInviteFallback(
      apiHydratedMatch,
      invites,
      this.invitationsStore.getMatchInvitations(apiHydratedMatch.id),
    );
    const participants = buildUnifiedMatchParticipants(apiHydratedMatch, matchResponse, effectiveInvites, positionMap);
    const grouped = this.groupParticipants(participants);
    const accepted = grouped.confirmedParticipants.length;
    const pending = grouped.pendingParticipants.length;
    const totalInvited = participants.length;

    this.matchService.recalculateStatusFromCounts(localMatchId, accepted, pending, totalInvited);
    const refreshedMatch = this.matchService.getMatchById(localMatchId) ?? apiHydratedMatch;
    const hydratedFromApi = this.hydrateMatchStatus(refreshedMatch, matchResponse, accepted, pending, totalInvited);
    const lifecycleState = resolveLifecycleState(
      hydratedFromApi.status,
      accepted,
      pending,
      totalInvited,
      !!hydratedFromApi.closePending,
    );
    const progress = buildMatchProgress(
      hydratedFromApi.status,
      accepted,
      totalInvited,
      hydratedFromApi.minRequired,
      hydratedFromApi.closePending,
    );
    const confirmedPlayers = buildConfirmedPlayers(hydratedFromApi, grouped.confirmedParticipants);

    return {
      routeMatchId,
      localMatchId,
      backendMatchId,
      match: { ...hydratedFromApi, invitedCount: totalInvited },
      clubManagement,
      participants,
      ...grouped,
      confirmedPlayers,
      progress,
      venue,
      lifecycleState,
    };
  }

  private loadMatchInputs(snapshot: MatchLoadSnapshot, backendMatchId: number) {
    return Promise.all([
      snapshot.response ? Promise.resolve(snapshot.response) : firstValueFrom(
        this.matchesApiService.getById(backendMatchId).pipe(
          timeout(this.requestTimeoutMs), map(response => response.id === backendMatchId ? response : null),
          catchError(() => of(null)),
        ),
      ),
      firstValueFrom(
        this.socialApiService.getMatchInvitesByMatch(backendMatchId).pipe(
          timeout(this.requestTimeoutMs), catchError(() => of([])),
        ),
      ),
      this.matchTeamPositionService.fetchTeamPositionMap(snapshot.match.team.id),
      this.matchVenueResolverService.resolveVenue(snapshot.match),
    ] as const);
  }

  private loadClubManagement(matchResponse: MatchResponse | null, backendMatchId: number): Promise<MatchResponse | null> {
    return matchResponse?.clubChallengeStatus
      ? firstValueFrom(this.matchesApiService.getClubManagement(backendMatchId).pipe(
          timeout(this.requestTimeoutMs), catchError(() => of(matchResponse)),
        ))
      : Promise.resolve(null);
  }

  private hydrateMatchStatus(refreshedMatch: Match, matchResponse: MatchResponse | null,
                             accepted: number, pending: number, totalInvited: number): Match {
    if (!matchResponse) return refreshedMatch;
    return {
      ...refreshedMatch,
      status: this.resolveMatchStatus(matchResponse, accepted, pending, totalInvited, refreshedMatch.minRequired),
      startedAt: matchResponse.startedAt ?? refreshedMatch.startedAt,
      finalizedAt: matchResponse.finalizedAt ?? refreshedMatch.finalizedAt,
      closePending: !!matchResponse.closePending || (!matchResponse.clubChallengeStatus &&
        isClosePendingFallback(matchResponse.estado, matchResponse.fechaHoraProgramada, accepted, pending, totalInvited, Date.now(), refreshedMatch.minRequired)),
    };
  }

  private resolveMatchStatus(matchResponse: MatchResponse, accepted: number, pending: number,
                             totalInvited: number, minRequired: number): MatchStatus {
    if (matchResponse.clubChallengeStatus && matchResponse.estado === 'CREADO') {
      return matchResponse.clubChallengeStatus === 'ACCEPTED' && matchResponse.homeLineupReady && matchResponse.awayLineupReady
        ? MatchStatus.CONFIRMED : MatchStatus.CREATED;
    }
    return mapBackendMatchStatus(matchResponse.estado, accepted, pending, totalInvited, minRequired);
  }

  private groupParticipants(participants: MatchParticipant[]) {
    const groups = {
      confirmedParticipants: [] as MatchParticipant[], pendingParticipants: [] as MatchParticipant[],
      waitlistedParticipants: [] as MatchParticipant[], declinedParticipants: [] as MatchParticipant[],
    };
    for (const participant of participants) {
      switch (participant.status) {
        case PlayerInvitationStatus.ACCEPTED: groups.confirmedParticipants.push(participant); break;
        case PlayerInvitationStatus.PENDING:
        case PlayerInvitationStatus.INVITED: groups.pendingParticipants.push(participant); break;
        case PlayerInvitationStatus.WAITLIST: groups.waitlistedParticipants.push(participant); break;
        case PlayerInvitationStatus.DECLINED: groups.declinedParticipants.push(participant); break;
      }
    }
    return groups;
  }

  private rebuildDerivedState(current: MatchState, participants: MatchParticipant[]): MatchState {
    const grouped = this.groupParticipants(participants);
    const accepted = grouped.confirmedParticipants;
    const pending = grouped.pendingParticipants;
    const totalInvited = participants.length;
    this.matchService.recalculateStatusFromCounts(current.localMatchId, accepted.length, pending.length, totalInvited);
    const refreshedMatch = this.matchService.getMatchById(current.localMatchId) ?? current.match;
    const lifecycleState = resolveLifecycleState(
      refreshedMatch.status,
      accepted.length,
      pending.length,
      totalInvited,
      !!refreshedMatch.closePending,
    );
    const progress = buildMatchProgress(
      refreshedMatch.status,
      accepted.length,
      totalInvited,
      refreshedMatch.minRequired,
    );
    const confirmedPlayers = buildConfirmedPlayers(refreshedMatch, accepted);

    return {
      ...current,
      participants,
      ...grouped,
      confirmedPlayers,
      progress,
      lifecycleState,
      match: {
        ...refreshedMatch,
        invitedCount: totalInvited,
      },
    };
  }

}
