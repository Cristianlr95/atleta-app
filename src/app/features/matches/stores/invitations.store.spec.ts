import { TestBed } from '@angular/core/testing';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import {
  InvitationDeliveryStatus,
  PlayerInvitationStatus,
} from '../models/progressive-match.models';
import { SocialRequestItem } from '../../social/models/social.models';
import { InvitationService } from '../services/invitation.service';
import { InvitationsStore } from './invitations.store';

describe('InvitationsStore', () => {
  let store: InvitationsStore;
  let api: jasmine.SpyObj<InvitationService>;

  beforeEach(() => {
    api = jasmine.createSpyObj('InvitationService', ['fetchInvitesForCurrentUser']);
    TestBed.configureTestingModule({
      providers: [
        InvitationsStore,
        { provide: InvitationService, useValue: api },
        { provide: ErrorMapperService, useValue: { toUserMessage: () => 'Error' } },
        {
          provide: AuthSessionService,
          useValue: { sessionRevision: 1, currentSession: { user: { atletaUuid: 'creator' } } },
        },
      ],
    });
    store = TestBed.inject(InvitationsStore);
  });

  it('shares one in-flight refresh between the badge and agenda and preserves unlinked invites', async () => {
    const received: SocialRequestItem = {
      id: 23, type: 'MATCH_INVITE', status: 'PENDIENTE', requesterUuid: 'other', requesterAlias: 'Otro',
      targetUuid: 'creator', targetAlias: 'Yo',
    };
    api.fetchInvitesForCurrentUser.and.resolveTo([received]);

    const [agenda, badge] = await Promise.all([store.loadInvitationsForAgenda(), store.loadPendingInvitations()]);

    expect(api.fetchInvitesForCurrentUser).toHaveBeenCalledTimes(1);
    expect(agenda).toEqual([received]);
    expect(badge).toBeTrue();
    expect(store.pendingInvitations()[0].backendMatchId).toBeUndefined();
    expect(store.pendingInvitations()[0].createdAt).toBe('');
  });

  it('hydrates confirmed deliveries and keeps unresolved failures for selective retry', () => {
    store.upsertInvitations([
      {
        id: 'inv-match-42-player-1',
        matchId: 'match-42',
        backendMatchId: 42,
        targetUuid: 'player-1',
        targetName: 'Uno',
        status: PlayerInvitationStatus.PENDING,
        deliveryStatus: InvitationDeliveryStatus.PENDING,
        createdAt: '2026-07-21T20:00:00.000Z',
      },
      {
        id: 'inv-match-42-player-2',
        matchId: 'match-42',
        backendMatchId: 42,
        targetUuid: 'player-2',
        targetName: 'Dos',
        status: PlayerInvitationStatus.PENDING,
        deliveryStatus: InvitationDeliveryStatus.FAILED,
        deliveryMessage: 'Entrega no confirmada',
        createdAt: '2026-07-21T20:00:00.000Z',
      },
    ]);

    store.hydrateMatchInvitations('match-42', 42, [
      {
        id: 101,
        type: 'MATCH_INVITE',
        status: 'PENDIENTE',
        requesterUuid: 'creator',
        requesterAlias: 'Creador',
        targetUuid: 'player-1',
        targetAlias: 'Uno',
        matchId: 42,
      },
    ]);

    const invitations = store.getMatchInvitations('match-42');
    expect(invitations.find((item) => item.targetUuid === 'player-1')?.deliveryStatus)
      .toBe(InvitationDeliveryStatus.SENT);
    expect(invitations.find((item) => item.targetUuid === 'player-2')?.deliveryStatus)
      .toBe(InvitationDeliveryStatus.FAILED);
  });
});
