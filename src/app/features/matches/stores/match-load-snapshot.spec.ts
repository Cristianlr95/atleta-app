import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { SocialApiService } from '../../social/services/social-api.service';
import { MatchResponse } from '../models/match.models';
import { InvitationService } from '../services/invitation.service';
import { MatchService } from '../services/match.service';
import { MatchTeamAssignmentPersistenceService } from '../services/match-team-assignment-persistence.service';
import { MatchTeamPositionService } from '../services/match-team-position.service';
import { MatchVenueResolverService } from '../services/match-venue-resolver.service';
import { MatchesApiService } from '../services/matches-api.service';
import { NotificationService } from '../services/notification.service';
import { InvitationsStore } from './invitations.store';
import { MatchStore } from './match.store';
import { Invitation, MatchStatus, PlayerInvitationStatus } from '../models/progressive-match.models';
import { SocialRequestItem } from '../../social/models/social.models';

describe('Match cold snapshot contract', () => {
  let api: jasmine.SpyObj<MatchesApiService>;
  let social: jasmine.SpyObj<SocialApiService>;
  let auth: {sessionRevision: number; currentSession: {user: {atletaUuid: string; nombre: string}}};
  let service: MatchService;
  let store: MatchStore;
  let hydrate: jasmine.Spy;
  const response = (patch: Partial<MatchResponse> = {}): MatchResponse => ({
    id:28, modalidad:'CINCO_VS_CINCO', estado:'CREADO', fechaHoraProgramada:'2027-02-01T18:00:00',
    creador:{atletaUuid:'captain',alias:'Capitán'},
    players:[{id:1,player:{atletaUuid:'captain',alias:'Capitán'},rol:'CAPITAN',confirmado:true,teamSide:'LOCAL'}],
    ...patch,
  } as MatchResponse);
  beforeEach(() => {
    api = jasmine.createSpyObj<MatchesApiService>('MatchesApiService',['getById','getClubManagement']);
    social = jasmine.createSpyObj<SocialApiService>('SocialApiService',['getMatchInvitesByMatch']);
    social.getMatchInvitesByMatch.and.returnValue(of([]));
    api.getById.and.returnValue(of(response())); api.getClubManagement.and.returnValue(of(response()));
    auth = {sessionRevision:0,currentSession:{user:{atletaUuid:'captain',nombre:'Capitán'}}};
    hydrate = jasmine.createSpy('hydrate');
    TestBed.configureTestingModule({providers:[
      MatchService,MatchStore,{provide:AuthSessionService,useValue:auth},{provide:MatchesApiService,useValue:api},
      {provide:SocialApiService,useValue:social},
      {provide:InvitationsStore,useValue:{invitations:signal<Invitation[]>([]),getMatchInvitations:()=>[],hydrateMatchInvitations:hydrate}},
      {provide:InvitationService,useValue:{}},{provide:NotificationService,useValue:{}},
      {provide:MatchTeamAssignmentPersistenceService,useValue:{loadAll:()=>({}),saveAll:()=>{},keyForBackendMatch:(id:number)=>`backend:${id}`}},
      {provide:MatchTeamPositionService,useValue:{fetchTeamPositionMap:async()=>({})}},
      {provide:MatchVenueResolverService,useValue:{resolveVenue:async()=>null}},
    ]});
    service=TestBed.inject(MatchService);store=TestBed.inject(MatchStore);
  });
  it('uses just one GET on cold route and revalidates a forced refresh', async () => {
    const first=await store.load('match-28');
    expect(first?.backendMatchId).toBe(28);expect(first?.confirmedParticipants.map(p=>p.userId)).toEqual(['captain']);
    expect(api.getById.calls.count()).toBe(1);expect(social.getMatchInvitesByMatch.calls.count()).toBe(1);
    expect(hydrate).toHaveBeenCalledWith('match-28',28,[]);
    api.getById.and.returnValue(of(response({estado:'FINALIZADO',finalScoreLocal:2,finalScoreAway:1})));
    const refreshed=await store.refresh('match-28',true);
    expect(refreshed?.match.status).toBe(MatchStatus.FINISHED);expect(refreshed?.match.finalScoreLocal).toBe(2);
    expect(api.getById.calls.count()).toBe(2);expect(social.getMatchInvitesByMatch.calls.count()).toBe(2);
  });
  it('does not cache an initial response beyond loading the match', async () => {
    const first=await service.ensureMatchSnapshotLoaded('28');
    expect(first?.response?.id).toBe(28);expect(first?.match.backendMatchId).toBe(28);
    expect((await service.ensureMatchSnapshotLoaded('match-28'))?.response).toBeNull();
    expect((await service.ensureMatchSnapshotLoaded('28'))?.response).toBeNull();
    expect((await service.ensureMatchLoaded('28'))?.backendMatchId).toBe(28);
    expect(api.getById.calls.count()).toBe(1);
  });
  it('preserves club management and eligible status on the cold route', async () => {
    const challenge=response({clubChallengeStatus:'ACCEPTED',homeLineupReady:true,awayLineupReady:true});
    api.getById.and.returnValue(of(challenge));api.getClubManagement.and.returnValue(of(challenge));
    const state=await store.load('28');
    expect(state?.clubManagement).toEqual(challenge);expect(state?.match.status).toBe(MatchStatus.CONFIRMED);
    expect(api.getById.calls.count()).toBe(1);expect(api.getClubManagement).toHaveBeenCalledOnceWith(28);
  });
  it('returns null before storing mismatched IDs or failed initial requests', async () => {
    api.getById.and.returnValue(of(response({id:99})));
    expect(await service.ensureMatchSnapshotLoaded('28')).toBeNull();expect(service.matches()).toEqual([]);
    api.getById.and.returnValue(throwError(()=>new Error('offline')));
    expect(await service.ensureMatchSnapshotLoaded('28')).toBeNull();expect(service.matches()).toEqual([]);
    expect(await service.ensureMatchSnapshotLoaded('invalid')).toBeNull();expect(api.getById.calls.count()).toBe(2);
  });
  it('drops cold response after session revision changes', async () => {
    const pending=new Subject<MatchResponse>();api.getById.and.returnValue(pending);
    const load=service.ensureMatchSnapshotLoaded('28');auth.sessionRevision++;
    pending.next(response());pending.complete();
    expect(await load).toBeNull();expect(service.matches()).toEqual([]);expect(hydrate).not.toHaveBeenCalled();
  });
  it('keeps prior match identity if the warm refresh returns a mismatched ID', async () => {
    await store.load('28');
    api.getById.and.returnValue(of(response({id:99})));
    const updated=await store.refresh('28',true);
    expect(updated?.match.backendMatchId).toBe(28);
    expect(service.matches().some(match=>match.backendMatchId===99)).toBeFalse();
    expect(api.getById.calls.count()).toBe(2);
  });
  it('groups invitation statuses and preserves optimistic participant transitions', async () => {
    const invite=(targetUuid:string,status:SocialRequestItem['status'])=>({id:targetUuid.length,type:'MATCH_INVITE',status,
      requesterUuid:'captain',requesterAlias:'Capitán',targetUuid,targetAlias:targetUuid,matchId:28,createdAt:'2026-12-28T22:00:00'} as SocialRequestItem);
    social.getMatchInvitesByMatch.and.returnValue(of([invite('pend','PENDIENTE'),invite('wait','LISTA_ESPERA'),invite('decl','RECHAZADA')]));
    const first=await store.load('28');
    expect(first?.confirmedParticipants.map(p=>p.userId)).toEqual(['captain']);
    expect(first?.pendingParticipants.map(p=>p.userId)).toEqual(['pend']);
    expect(first?.waitlistedParticipants.map(p=>p.userId)).toEqual(['wait']);
    expect(first?.declinedParticipants.map(p=>p.userId)).toEqual(['decl']);
    store.optimisticPatch('28',{actorUuid:'wait',status:PlayerInvitationStatus.ACCEPTED});
    const patched=store.getStateSnapshot('28').data;
    expect(patched?.confirmedParticipants.map(p=>p.userId)).toEqual(['captain','wait']);
    expect(patched?.waitlistedParticipants).toEqual([]);
  });
  it('falls back to the same club response if the management endpoint fails', async () => {
    const challenge=response({clubChallengeStatus:'PENDING'});
    api.getById.and.returnValue(of(challenge));api.getClubManagement.and.returnValue(throwError(()=>new Error('offline')));
    const state=await store.load('28');
    expect(state?.clubManagement).toEqual(challenge);expect(state?.match.status).toBe(MatchStatus.CREATED);
    expect(api.getById.calls.count()).toBe(1);
  });
  it('drops the state if the session changes during the initial match request', async () => {
    const pending=new Subject<MatchResponse>();api.getById.and.returnValue(pending);
    const load=store.load('28');await waitForCall(()=>api.getById.calls.count()>0);
    auth.sessionRevision++;pending.next(response());pending.complete();
    expect(await load).toBeNull();expect(hydrate).not.toHaveBeenCalled();
  });
  it('drops the state if session changes during invitation loading', async () => {
    const pending=new Subject<SocialRequestItem[]>();social.getMatchInvitesByMatch.and.returnValue(pending);
    const load=store.load('28');await waitForCall(()=>social.getMatchInvitesByMatch.calls.count()>0);
    auth.sessionRevision++;pending.next([]);pending.complete();
    expect(await load).toBeNull();expect(hydrate).not.toHaveBeenCalled();
  });
  it('drops the state if session changes during club management loading', async () => {
    const challenge=response({clubChallengeStatus:'PENDING'});api.getById.and.returnValue(of(challenge));
    const pending=new Subject<MatchResponse>();api.getClubManagement.and.returnValue(pending);
    const load=store.load('28');await waitForCall(()=>api.getClubManagement.calls.count()>0);
    auth.sessionRevision++;pending.next(challenge);pending.complete();
    expect(await load).toBeNull();expect(hydrate).not.toHaveBeenCalled();
  });
  it('does not request backend details for a locally cached draft without backend ID', async () => {
    const mockMatch=service.syncMatchFromApi(response());
    spyOn(service,'ensureMatchSnapshotLoaded').and.resolveTo({match:{...mockMatch,backendMatchId:undefined},response:null});
    expect(await store.load('draft')).toBeNull();
    expect(api.getById).not.toHaveBeenCalled();expect(hydrate).not.toHaveBeenCalled();
  });
  async function waitForCall(predicate:()=>boolean):Promise<void>{
    for(let i=0;i<30&&!predicate();i++) await Promise.resolve();
    expect(predicate()).toBeTrue();
  }
});
