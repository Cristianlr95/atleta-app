import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { toApiLocalDateTime } from 'src/app/shared/utils/date.utils';
import {
  Match,
  MatchGenderCategory,
  MatchSize,
  MatchDraftInput,
  Invitation,
  InvitationDeliveryStatus,
  MatchProgressView,
  MatchStatus,
  MatchType,
  Player,
  PlayerInvitationStatus,
  Venue,
} from '../models/progressive-match.models';
import { mapApiMatchSnapshot } from '../utils/match-api-mapping.util';
import { MatchResponse } from '../models/match.models';
import { MatchesApiService } from './matches-api.service';
import { NotificationService } from './notification.service';
import { InvitationService } from './invitation.service';
import { InvitationsStore } from '../stores/invitations.store';
import {
  MatchTeamAssignmentPersistenceService,
  TeamAssignmentSnapshot,
} from './match-team-assignment-persistence.service';

export interface MatchLoadSnapshot {
  match: Match;
  /** Only the response fetched during this call, never a persisted snapshot. */
  response: MatchResponse | null;
}

@Injectable({ providedIn: 'root' })
export class MatchService {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly matchesApiService = inject(MatchesApiService);
  private readonly invitationsStore = inject(InvitationsStore);
  private readonly invitationService = inject(InvitationService);
  private readonly notificationService = inject(NotificationService);
  private readonly teamAssignmentPersistenceService = inject(MatchTeamAssignmentPersistenceService);
  private readonly matchesStore = signal<Match[]>([]);
  private readonly isSubmittingStore = signal(false);
  private readonly teamAssignmentsStore = signal<Record<string, TeamAssignmentSnapshot>>(
    this.teamAssignmentPersistenceService.loadAll(),
  );
  private readonly pendingStatusRecalc = new Set<string>();
  private statusRecalcTimer?: ReturnType<typeof setTimeout>;

  readonly matches = this.matchesStore.asReadonly();
  readonly isSubmitting = this.isSubmittingStore.asReadonly();
  readonly activeMatches = computed(() =>
    this.matchesStore().filter(
      (match) => match.status !== MatchStatus.FINISHED && match.status !== MatchStatus.INVALID,
    ),
  );

  clearSessionState(): void {
    if (this.statusRecalcTimer) {
      clearTimeout(this.statusRecalcTimer);
      this.statusRecalcTimer = undefined;
    }
    this.pendingStatusRecalc.clear();
    this.matchesStore.set([]);
    this.isSubmittingStore.set(false);
    this.teamAssignmentsStore.set({});
    this.teamAssignmentPersistenceService.clear();
  }

  constructor() {
    effect(() => {
      const invitations = this.invitationsStore.invitations();
      const matchIds = [...new Set(invitations.map((item) => item.matchId))];
      this.queueStatusRecalculation(matchIds);
    });

    effect(() => {
      const assignments = this.teamAssignmentsStore();
      this.teamAssignmentPersistenceService.saveAll(assignments);
    });
  }

  createDraft(input: MatchDraftInput): Match {
    const session = this.authSessionService.currentSession;
    const creatorUuid = session?.user.atletaUuid ?? 'anon';
    const creatorName = session?.user.nombre ?? 'Jugador';

    const draftNonce = this.createDraftNonce();
    const draft: Match = {
      id: `match-${draftNonce}`,
      creationIdempotencyKey: `match-create-${creatorUuid}-${draftNonce}`,
      creatorUuid,
      creatorName,
      type: input.type,
      rotativeGoalkeeper: input.rotativeGoalkeeper ?? false,
      modality: input.modality,
      genderCategory: input.genderCategory,
      status: MatchStatus.CREATED,
      team: input.team,
      awayTeamId: input.awayTeam?.id,
      awayTeamName: input.awayTeam?.name,
      location: input.location,
      venueId: input.venue?.id,
      venueName: input.venue?.name,
      venueAddress: input.venue?.address,
      latitude: input.venue?.coordinates?.lat,
      longitude: input.venue?.coordinates?.lng,
      googlePlaceId: input.venue?.googlePlaceId,
      scheduledAt: input.scheduledAt,
      startedAt: undefined,
      finalizedAt: undefined,
      invitedCount: 0,
      minRequired: input.minRequired,
      maxPlayers: input.maxPlayers,
      themeId: input.themeId,
      homeKitColor: input.homeKitColor ?? 'Azul',
      awayKitColor: input.awayKitColor ?? 'Rojo',
      homePlayers: [],
      awayPlayers: [],
      createdAt: new Date().toISOString(),
    };

    this.matchesStore.update((matches) => [draft, ...matches]);
    return draft;
  }

  async sendInvitations(matchId: string, invitedPlayers: Player[]): Promise<Match | null> {
    const revision = this.authSessionService.sessionRevision;
    const draft = this.matchesStore().find((item) => item.id === matchId);
    const session = this.authSessionService.currentSession;

    if (!draft || !session) {
      return null;
    }

    if (draft.awayTeamId) invitedPlayers = invitedPlayers.filter(player => player.teamId === draft.team.id);
    this.isSubmittingStore.set(true);

    try {
      const idempotencyKey = draft.creationIdempotencyKey ?? `match-create-${session.user.atletaUuid}-${draft.id}`;
      const result = await firstValueFrom(
        this.matchesApiService.createMatchOrchestrated(
          {
            match: {
              creadorUuid: session.user.atletaUuid,
              modalidad: draft.modality,
              matchType: draft.type,
              rotativeGoalkeeper: draft.rotativeGoalkeeper ?? false,
              homeKitColor: draft.homeKitColor,
              awayKitColor: draft.awayKitColor,
              categoriaGenero: draft.genderCategory,
              fechaHoraProgramada: this.toApiLocalDateTime(draft.scheduledAt),
              latitud: draft.latitude,
              longitud: draft.longitude,
            },
            teamId: draft.team.id,
            targetUuids: [...new Set(invitedPlayers.map(player => player.uuid))]
              .filter(uuid => uuid !== session.user.atletaUuid),
            ...(draft.awayTeamId ? {
              awayTeamId: draft.awayTeamId,
            } : {}),
            invitationMessage: `Te invito al partido del ${new Date(draft.scheduledAt).toLocaleString()}.`,
          },
          idempotencyKey,
        ).pipe(timeout(15000)),
      );

      if (revision !== this.authSessionService.sessionRevision) return null;
      const inviteTargets = new Set(invitedPlayers.map((item) => item.uuid));
      inviteTargets.add(session.user.atletaUuid);

      const updatedDraft: Match = {
        ...draft,
        rotativeGoalkeeper: result.match.rotativeGoalkeeper ?? draft.rotativeGoalkeeper ?? false,
        homeKitColor: result.match.homeKitColor ?? undefined,
        awayKitColor: result.match.awayKitColor ?? undefined,
        creationIdempotencyKey: idempotencyKey,
        backendMatchId: result.match.id,
        clubChallengeStatus: result.match.clubChallengeStatus,
        homeLineupReady: result.match.homeLineupReady,
        awayLineupReady: result.match.awayLineupReady,
        homeParticipationConfirmed: result.match.homeParticipationConfirmed,
        awayParticipationConfirmed: result.match.awayParticipationConfirmed,
        invitedCount: inviteTargets.size,
        status: MatchStatus.CREATED,
      };

      this.upsertMatch(updatedDraft);
      const optimisticInvites = this.buildOptimisticInvitations(updatedDraft, invitedPlayers);
      const serverInvitesByTarget = new Map(result.invitations.map((invite) => [invite.targetUuid, invite]));
      const committedInvites = optimisticInvites.map((invite) => {
        const serverInvite = serverInvitesByTarget.get(invite.targetUuid);
        if (!serverInvite) {
          return {
            ...invite,
            deliveryStatus:
              invite.targetUuid === session.user.atletaUuid
                ? InvitationDeliveryStatus.SENT
                : InvitationDeliveryStatus.FAILED,
            deliveryMessage:
              invite.targetUuid === session.user.atletaUuid
                ? undefined
                : 'El servidor no confirmo la entrega de esta invitacion.',
          };
        }
        return {
          ...invite,
          backendMatchId: result.match.id,
        clubChallengeStatus: result.match.clubChallengeStatus,
        homeLineupReady: result.match.homeLineupReady,
        awayLineupReady: result.match.awayLineupReady,
        homeParticipationConfirmed: result.match.homeParticipationConfirmed,
        awayParticipationConfirmed: result.match.awayParticipationConfirmed,
          backendInviteId: serverInvite.id,
          status:
            serverInvite.status === 'ACEPTADA'
              ? PlayerInvitationStatus.ACCEPTED
              : serverInvite.status === 'LISTA_ESPERA'
                ? PlayerInvitationStatus.WAITLIST
              : serverInvite.status === 'RECHAZADA'
                ? PlayerInvitationStatus.DECLINED
                : PlayerInvitationStatus.PENDING,
          deliveryStatus: InvitationDeliveryStatus.SENT,
          deliveryMessage: undefined,
        };
      });
      this.invitationsStore.upsertInvitations(committedInvites);
      this.recalculateStatus(updatedDraft.id);

      return this.getMatchById(updatedDraft.id);
    } finally {
      if (revision === this.authSessionService.sessionRevision) this.isSubmittingStore.set(false);
    }
  }

  async retryFailedInvitations(matchId: string): Promise<{ sent: number; failed: number }> {
    const revision = this.authSessionService.sessionRevision;
    const match = this.getMatchById(matchId);
    if (!match) {
      throw new Error('No se encontro el partido para reintentar invitaciones.');
    }

    const failed = this.invitationsStore
      .getMatchInvitations(matchId)
      .filter((item) => item.deliveryStatus === InvitationDeliveryStatus.FAILED);
    if (failed.length === 0) {
      return { sent: 0, failed: 0 };
    }

    const failedIds = failed.map((item) => item.id);
    this.invitationsStore.setDeliveryStatus(failedIds, InvitationDeliveryStatus.RETRYING);
    try {
      const retried = await this.invitationService.retryFailedInvitations(match, failed);
      if (revision !== this.authSessionService.sessionRevision) return { sent: 0, failed: 0 };
      this.invitationsStore.upsertInvitations(retried);
      return {
        sent: retried.filter((item) => item.deliveryStatus === InvitationDeliveryStatus.SENT).length,
        failed: retried.filter((item) => item.deliveryStatus === InvitationDeliveryStatus.FAILED).length,
      };
    } catch (error) {
      if (revision !== this.authSessionService.sessionRevision) throw error;
      this.invitationsStore.setDeliveryStatus(
        failedIds,
        InvitationDeliveryStatus.FAILED,
        'No fue posible completar el reintento.',
      );
      throw error;
    }
  }

  getMatchById(matchId: string): Match | null {
    return this.matchesStore().find((item) => item.id === matchId) ?? null;
  }

  async ensureMatchLoaded(routeMatchId: string): Promise<Match | null> {
    return (await this.ensureMatchSnapshotLoaded(routeMatchId))?.match ?? null;
  }

  async ensureMatchSnapshotLoaded(routeMatchId: string): Promise<MatchLoadSnapshot | null> {
    const direct = this.getMatchById(routeMatchId);
    if (direct) {
      return { match: direct, response: null };
    }

    const backendId = this.extractBackendMatchId(routeMatchId);
    if (!backendId) {
      return null;
    }

    const existingByBackend = this.matchesStore().find((item) => item.backendMatchId === backendId) ?? null;
    if (existingByBackend) {
      return { match: existingByBackend, response: null };
    }

    try {
      const revision = this.authSessionService.sessionRevision;
      const response = await firstValueFrom(this.matchesApiService.getById(backendId));
      if (revision !== this.authSessionService.sessionRevision || response?.id !== backendId) return null;
      const hydrated = this.mapApiMatchToLocal(response);
      this.upsertMatch(hydrated);
      return { match: hydrated, response };
    } catch {
      return null;
    }
  }

  syncMatchFromApi(response: import('../models/match.models').MatchResponse): Match {
    const hydrated = this.mapApiMatchToLocal(response);
    this.upsertMatch(hydrated);
    return hydrated;
  }

  getProgress(matchId: string): MatchProgressView {
    const invitations = this.invitationsStore.getMatchInvitations(matchId);
    const match = this.getMatchById(matchId);

    if (!match) {
      return {
        confirmed: 0,
        invited: 0,
        minRequired: 0,
        percentage: 0,
        missing: 0,
        statusMessage: 'Partido no encontrado.',
      };
    }

    const confirmed = invitations.filter((item) => item.status === PlayerInvitationStatus.ACCEPTED).length;
    const invited = invitations.length || match.invitedCount;
    const missing = Math.max(match.minRequired - confirmed, 0);
    const percentage = match.minRequired > 0 ? Math.min((confirmed / match.minRequired) * 100, 100) : 0;

    return {
      confirmed,
      invited,
      minRequired: match.minRequired,
      percentage,
      missing,
      statusMessage: this.resolveStatusMessage(match, missing, confirmed),
    };
  }

  getConfirmedPlayers(matchId: string): Player[] {
    const invitations = this.invitationsStore
      .getMatchInvitations(matchId)
      .filter((item) => item.status === PlayerInvitationStatus.ACCEPTED);

    return invitations.map((invitation) => ({
      uuid: invitation.targetUuid,
      name: invitation.targetName,
      gender: undefined,
      role: 'JUGADOR',
      position: 'Sin posicion',
    }));
  }

  async setTeams(
    matchId: string,
    homePlayers: Player[],
    awayPlayers: Player[],
    formations?: { homeFormationId?: string; awayFormationId?: string },
  ): Promise<void> {
    const match = this.getMatchById(matchId);
    if (!match) {
      return;
    }
    this.validateTeamGenderBalance(match, homePlayers, awayPlayers);

    const updated = { ...match, homePlayers, awayPlayers, ...formations };
    this.upsertMatch(updated);
    this.persistTeamAssignment(updated, homePlayers, awayPlayers);
    await this.persistTeamAssignmentsToBackend(updated, homePlayers, awayPlayers);
  }

  setTheme(matchId: string, themeId: string): void {
    const match = this.getMatchById(matchId);
    if (!match) {
      return;
    }

    this.upsertMatch({ ...match, themeId });
  }

  setVenue(matchId: string, venue: Venue): void {
    const match = this.getMatchById(matchId);
    if (!match) {
      return;
    }

    this.upsertMatch({
      ...match,
      venueId: venue.id,
      venueName: venue.name,
      venueAddress: venue.address,
      location: venue.address || venue.name || match.location,
      latitude: venue.coordinates?.lat ?? match.latitude,
      longitude: venue.coordinates?.lng ?? match.longitude,
    });
  }

  async finishMatch(matchId: string): Promise<void> {
    const revision = this.authSessionService.sessionRevision;
    const match = this.getMatchById(matchId);
    if (!match) {
      throw new Error('Partido no encontrado.');
    }

    if (!match.backendMatchId) {
      this.upsertMatch({ ...match, status: MatchStatus.FINISHED });
      return;
    }

    const actorUuid = this.authSessionService.currentSession?.user.atletaUuid;
    if (!actorUuid) {
      throw new Error('Sesion no disponible.');
    }

    await firstValueFrom(this.matchesApiService.updateMatchStatus(match.backendMatchId, 'FINALIZADO', actorUuid));
    if (revision !== this.authSessionService.sessionRevision) return;
    this.upsertMatch({ ...match, status: MatchStatus.FINISHED, closePending: false });
  }

  recalculateStatusFromCounts(matchId: string, accepted: number, pending: number, totalInvited: number): void {
    const match = this.getMatchById(matchId);
    if (!match || match.status === MatchStatus.FINISHED || match.status === MatchStatus.INVALID) {
      return;
    }

    const nextStatus = this.resolveLifecycleStatus(match, accepted, pending, totalInvited);
    if (nextStatus === match.status && Math.max(match.invitedCount, totalInvited) === match.invitedCount) {
      return;
    }

    this.upsertMatch({
      ...match,
      status: nextStatus,
      invitedCount: Math.max(match.invitedCount, totalInvited),
    });
  }

  private recalculateStatus(matchId: string): void {
    const match = this.getMatchById(matchId);
    if (!match || match.status === MatchStatus.FINISHED || match.status === MatchStatus.INVALID) {
      return;
    }

    const invitations = this.invitationsStore.getMatchInvitations(matchId);
    const acceptedInvitations = invitations.filter((item) => item.status === PlayerInvitationStatus.ACCEPTED);
    // El creador ocupa y confirma un cupo por definicion. No suele existir como
    // invitacion, pero datos heredados pueden incluirlo: se cuenta exactamente una vez.
    const creatorAlreadyIncluded = acceptedInvitations.some((item) => item.targetUuid === match.creatorUuid);
    const accepted = acceptedInvitations.length + (match.creatorUuid && !creatorAlreadyIncluded ? 1 : 0);
    const pending = invitations.filter(
      (item) => item.status === PlayerInvitationStatus.PENDING || item.status === PlayerInvitationStatus.INVITED,
    ).length;
    const effectiveRosterSize = invitations.length + (
      match.creatorUuid && !invitations.some((item) => item.targetUuid === match.creatorUuid) ? 1 : 0
    );
    const nextInvitedCount = Math.max(match.invitedCount, effectiveRosterSize);
    const nextStatus = this.resolveLifecycleStatus(match, accepted, pending, effectiveRosterSize);

    const changed = match.status !== nextStatus;
    if (!changed && nextInvitedCount === match.invitedCount) {
      return;
    }

    this.upsertMatch({ ...match, status: nextStatus, invitedCount: nextInvitedCount });

    if (changed && nextStatus === MatchStatus.CONFIRMED) {
      void this.notificationService.notifyMatchConfirmed();
    }
  }

  private upsertMatch(match: Match): void {
    this.matchesStore.update((items) => {
      const index = items.findIndex((item) => item.id === match.id);
      if (index < 0) {
        return [match, ...items];
      }

      const clone = [...items];
      clone[index] = match;
      return clone;
    });
  }

  private queueStatusRecalculation(matchIds: string[]): void {
    for (const matchId of matchIds) {
      if (matchId) {
        this.pendingStatusRecalc.add(matchId);
      }
    }

    if (this.statusRecalcTimer) {
      return;
    }

    const processChunk = (): void => {
      const iterator = this.pendingStatusRecalc.values();
      let processed = 0;
      while (processed < 25) {
        const next = iterator.next();
        if (next.done) {
          break;
        }
        this.pendingStatusRecalc.delete(next.value);
        this.recalculateStatus(next.value);
        processed += 1;
      }

      if (this.pendingStatusRecalc.size > 0) {
        this.statusRecalcTimer = setTimeout(processChunk, 0);
      } else {
        this.statusRecalcTimer = undefined;
      }
    };

    this.statusRecalcTimer = setTimeout(processChunk, 0);
  }

  private toApiLocalDateTime(value: string): string {
    return toApiLocalDateTime(value);
  }

  private resolveStatusMessage(match: Match, missing: number, confirmed: number): string {
    if (match.status === MatchStatus.INVALID) {
      return 'Partido inválido por tiempo o confirmaciones insuficientes.';
    }

    if (match.status === MatchStatus.LIVE) {
      return 'El partido está en juego.';
    }

    if (match.status === MatchStatus.CONFIRMED) {
      return 'Partido confirmado. Ya puedes formar equipos.';
    }

    if (match.status === MatchStatus.PARTIAL_CONFIRMATIONS) {
      return 'Armándose el partido.';
    }

    if (match.status === MatchStatus.CREATED) {
      return 'Invitaciones enviadas.';
    }

    return missing > 0 ? `Faltan ${missing} para confirmar el partido` : 'Partido finalizado.';
  }

  private extractBackendMatchId(routeMatchId: string): number | null {
    if (!routeMatchId) {
      return null;
    }

    if (/^\d+$/.test(routeMatchId)) {
      return Number(routeMatchId);
    }

    const prefixed = /^match-(\d+)$/.exec(routeMatchId);
    if (prefixed) {
      return Number(prefixed[1]);
    }

    return null;
  }

  private mapApiMatchToLocal(response: import('../models/match.models').MatchResponse): Match {
    const initial = mapApiMatchSnapshot(response, {
      existing: this.matchesStore().find(item => item.backendMatchId === response.id),
      sessionUser: this.authSessionService.currentSession?.user,
      persisted: this.getTeamAssignmentByBackendId(response.id) ?? undefined,
    }, this.mapBackendStatus(response.estado, response.fechaHoraProgramada));

    if (response.estado === 'CREADO') {
      const accepted = (response.players ?? []).filter((item) => Boolean(item.confirmado) || item.rol === 'CAPITAN').length;
      const total = response.players?.length ?? 0;
      const pending = Math.max(total - accepted, 0);
      return {
        ...initial,
        status: this.resolveLifecycleStatus(initial, accepted, pending, total),
      };
    }

    return initial;
  }

  private mapBackendStatus(status: import('../models/match.models').MatchStatus, _scheduledAt?: string): MatchStatus {
    if (status === 'FINALIZADO') {
      return MatchStatus.FINISHED;
    }
    if (status === 'INVALIDO') {
      return MatchStatus.INVALID;
    }
    if (status === 'INICIADO') {
      return MatchStatus.LIVE;
    }
    return MatchStatus.CREATED;
  }

  private resolveLifecycleStatus(match: Match, accepted: number, pending: number, totalInvited: number): MatchStatus {
    if (match.status === MatchStatus.FINISHED || match.status === MatchStatus.INVALID) {
      return match.status;
    }

    if (match.clubChallengeStatus) {
      if (match.status === MatchStatus.LIVE) return MatchStatus.LIVE;
      if (match.clubChallengeStatus === 'ACCEPTED' && match.homeLineupReady && match.awayLineupReady) return MatchStatus.CONFIRMED;
      return accepted > 0 ? MatchStatus.PARTIAL_CONFIRMATIONS : MatchStatus.CREATED;
    }
    const scheduled = new Date(match.scheduledAt).getTime();
    // Las invitaciones adicionales pueden terminar en lista de espera. El
    // partido queda confirmado al completar los cupos de la modalidad, aunque
    // aún existan respuestas pendientes para reemplazos.
    const rosterComplete = accepted >= match.minRequired;

    if (Number.isFinite(scheduled) && scheduled <= Date.now() && rosterComplete) {
      return MatchStatus.LIVE;
    }

    if (rosterComplete) {
      return MatchStatus.CONFIRMED;
    }

    if (accepted > 0) {
      return MatchStatus.PARTIAL_CONFIRMATIONS;
    }

    if (totalInvited > 0 || match.invitedCount > 0) {
      return MatchStatus.CREATED;
    }

    return MatchStatus.CREATED;
  }

  async registerMatchEvent(input: {
    matchId: string;
    playerUuid: string;
    teamId: number;
    eventType: 'GOL' | 'ASISTENCIA';
    assistPlayerUuid?: string;
  }): Promise<void> {
    const match = this.getMatchById(input.matchId);
    if (!match?.backendMatchId) {
      throw new Error('Partido no disponible para registrar evento.');
    }

    await firstValueFrom(
      this.matchesApiService.registerEvent({
        matchId: match.backendMatchId,
        playerUuid: input.playerUuid,
        teamId: input.teamId,
        eventType: input.eventType,
        assistPlayerUuid: input.assistPlayerUuid,
      }),
    );
  }

  private persistTeamAssignment(match: Match, homePlayers: Player[], awayPlayers: Player[]): void {
    const key = this.teamAssignmentPersistenceService.keyForMatch(match);
    if (!key) {
      return;
    }

    this.teamAssignmentsStore.update((state) => ({
      ...state,
      [key]: this.teamAssignmentPersistenceService.createSnapshot(homePlayers, awayPlayers, new Date().toISOString(), {
        homeFormationId: match.homeFormationId,
        awayFormationId: match.awayFormationId,
      }),
    }));
  }

  private getTeamAssignmentByBackendId(backendMatchId: number): TeamAssignmentSnapshot | null {
    return this.teamAssignmentsStore()[this.teamAssignmentPersistenceService.keyForBackendMatch(backendMatchId)] ?? null;
  }

  private buildOptimisticInvitations(match: Match, invitedPlayers: Player[]): Invitation[] {
    const session = this.authSessionService.currentSession;
    const creatorUuid = session?.user.atletaUuid ?? match.creatorUuid;
    const creatorName = session?.user.nombre ?? match.creatorName;

    const uniqueTargets = new Map<string, Player>();
    uniqueTargets.set(creatorUuid, {
      uuid: creatorUuid,
      name: creatorName,
      role: 'CAPITAN',
      position: 'Creador',
    });
    for (const player of invitedPlayers) {
      uniqueTargets.set(player.uuid, player);
    }

    const now = new Date().toISOString();
    return Array.from(uniqueTargets.values()).map((player) => ({
      id: `inv-${match.id}-${player.uuid}`,
      matchId: match.id,
      backendMatchId: match.backendMatchId,
      targetUuid: player.uuid,
      targetName: player.name,
      status: player.uuid === creatorUuid ? PlayerInvitationStatus.ACCEPTED : PlayerInvitationStatus.PENDING,
      deliveryStatus: InvitationDeliveryStatus.PENDING,
      createdAt: now,
    }));
  }

  private createDraftNonce(): string {
    const cryptoApi = globalThis.crypto;
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
      return cryptoApi.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  private async persistTeamAssignmentsToBackend(match: Match, homePlayers: Player[], awayPlayers: Player[]): Promise<void> {
    if (!match.backendMatchId) {
      return;
    }

    const actorUuid = this.authSessionService.currentSession?.user?.atletaUuid;
    if (!actorUuid) {
      return;
    }

    const response = await firstValueFrom(
      this.matchesApiService.updateTeamAssignments(match.backendMatchId, {
        actorUuid,
        homePlayerUuids: homePlayers.map((player) => player.uuid),
        awayPlayerUuids: awayPlayers.map((player) => player.uuid),
      }),
    );

    const hydrated = this.mapApiMatchToLocal(response);
    this.upsertMatch(hydrated);
  }

  private validateTeamGenderBalance(match: Match, homePlayers: Player[], awayPlayers: Player[]): void {
    const countByGender = (players: Player[]) => ({
      women: players.filter((player) => player.gender === 'FEMENINO').length,
      men: players.filter((player) => player.gender === 'MASCULINO').length,
      unknown: players.filter((player) => !player.gender).length,
    });

    const home = countByGender(homePlayers);
    const away = countByGender(awayPlayers);

    if (home.unknown > 0 || away.unknown > 0) {
      throw new Error('Hay jugadores sin genero definido. Completa su perfil para armar equipos.');
    }

    if (match.genderCategory === MatchGenderCategory.WOMEN_ONLY && (home.men > 0 || away.men > 0)) {
      throw new Error('La convocatoria es solo mujeres. No puedes asignar hombres.');
    }

    if (match.genderCategory === MatchGenderCategory.MEN_ONLY && (home.women > 0 || away.women > 0)) {
      throw new Error('La convocatoria es solo hombres. No puedes asignar mujeres.');
    }

    if (
      match.genderCategory === MatchGenderCategory.MIXED &&
      (Math.abs(home.women - home.men) > 1 || Math.abs(away.women - away.men) > 1)
    ) {
      throw new Error(
        'En mixto, cada equipo debe tener balance por genero (misma cantidad o diferencia maxima de 1).',
      );
    }
  }
}

