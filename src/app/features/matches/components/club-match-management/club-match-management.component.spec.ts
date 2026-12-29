
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { TeamApiService } from '../../../teams/services/team-api.service';
import { MatchResponse } from '../../models/match.models';
import { MatchesApiService } from '../../services/matches-api.service';
import { ClubMatchManagementComponent } from './club-match-management.component';

describe('QA7 independent club match management', () => {
  let component: ClubMatchManagementComponent;
  let api: jasmine.SpyObj<MatchesApiService>;
  let teams: jasmine.SpyObj<TeamApiService>;
  const roster = (prefix: string, side: 'LOCAL' | 'VISITA') => Array.from({length: 7}, (_, index) => ({
    id: index + (side === 'LOCAL' ? 1 : 21), teamSide: side, confirmado: true,
    player: {atletaUuid: prefix + index, alias: prefix + index},
    team: {id: side === 'LOCAL' ? 10 : 20, nombre: prefix},
    starter: index < 5,
  }));
  const match = (patch: Partial<MatchResponse> = {}): MatchResponse => ({
    id: 9, estado: 'CREADO', modalidad: 'CINCO_VS_CINCO',
    fechaHoraProgramada: '2026-12-29T17:00:00', clubChallengeStatus: 'ACCEPTED',
    canManageClub: true, myClubSide: 'VISITA',
    matchTeams: [{id: 1, esLocal: true, goles: null, team: {id: 10, nombre: 'Casa'}}, {id: 2, esLocal: false, goles: null, team: {id: 20, nombre: 'Visita'}}],
    players: [...roster('L', 'LOCAL'), ...roster('V', 'VISITA')], ...patch,
  });
  beforeEach(() => {
    api = jasmine.createSpyObj<MatchesApiService>('MatchesApiService', ['respondClubChallenge', 'inviteClubRoster', 'saveClubLineup', 'confirmClubParticipation', 'confirmClubResult', 'getClubManagement', 'rejectClubEvent', 'confirmEvent']);
    teams = jasmine.createSpyObj<TeamApiService>('TeamApiService', ['getActiveMembers']);
    TestBed.configureTestingModule({providers: [
      {provide: MatchesApiService, useValue: api}, {provide: TeamApiService, useValue: teams},
      {provide: AuthSessionService, useValue: {sessionRevision: 1, currentSession: {user: {atletaUuid: 'captain'}}}},
      {provide: ErrorMapperService, useValue: {toUserMessage: () => 'Error'}},
    ]});
    component = TestBed.runInInjectionContext(() => new ClubMatchManagementComponent());
  });

  it('gives only the visitor captain challenge acceptance authority', () => {
    component.response = match({clubChallengeStatus: 'PENDING', myClubSide: 'LOCAL'});
    expect(component.canRespond()).toBeFalse();
    component.respond(true);
    expect(api.respondClubChallenge).not.toHaveBeenCalled();
    component.response = match({clubChallengeStatus: 'PENDING', myClubSide: 'VISITA'});
    expect(component.canRespond()).toBeTrue();
    expect(component.canInvite()).toBeFalse();
    api.respondClubChallenge.and.returnValue(of(match()));
    component.respond(true);
    expect(api.respondClubChallenge).toHaveBeenCalledWith(9, true);
  });

  it('loads only visitor team roster and never lets a captain choose opposing players', async () => {
    component.response = match();
    teams.getActiveMembers.and.returnValue(of([{playerUuid: 'new', alias: 'Nuevo', rol: 'JUGADOR'} as never]));
    await component.openInvites();
    expect(teams.getActiveMembers).toHaveBeenCalledOnceWith(20);
    expect(component.candidates().map(player => player.uuid)).toEqual(['new']);
    component.toggleInvite('L1');
    expect(component.invited()).toEqual([]);
    component.onToggleStarter('L0');
    expect(component.starters().length).toBe(5);
    component.onToggleStarter('V0');
    component.onToggleStarter('V6');
    expect(component.starters()).toEqual(['V1', 'V2', 'V3', 'V4', 'V6']);
    api.saveClubLineup.and.returnValue(of(match()));
    component.saveLineup();
    expect(api.saveClubLineup).toHaveBeenCalledOnceWith(9, ['V1', 'V2', 'V3', 'V4', 'V6']);
  });

  it('saves participation without minutes and confirms the actual score separately', () => {
    component.response = match({estado: 'INICIADO'});
    component.closingWindow = true;
    for (let i = 0; i < 6; i++) component.onTogglePlayed('V' + i);
    component.onTogglePlayed('L0');
    api.confirmClubParticipation.and.returnValue(of(match({estado: 'INICIADO', homeParticipationConfirmed: true, awayParticipationConfirmed: true})));
    component.saveParticipation();
    expect(api.confirmClubParticipation).toHaveBeenCalledOnceWith(9, ['V0','V1','V2','V3','V4','V5']);
  });

  it('blocks blind result attestations until pending events are validated and allows disputed events to be withdrawn', () => {
    component.closingWindow = true;
    const pending = match({estado: 'INICIADO', homeParticipationConfirmed: true, awayParticipationConfirmed: true, events: [
      {id: 5, eventType: 'GOL', confirmedByLocal: true, confirmedByVisitante: false, team: {id: 10, nombre: 'Casa'}},
    ]});
    component.response = pending;
    component.confirmResult();
    expect(api.confirmClubResult).not.toHaveBeenCalled();
    api.rejectClubEvent.and.returnValue(of(undefined));
    api.getClubManagement.and.returnValue(of({...pending, events: []}));
    component.rejectEvent(5);
    expect(api.rejectClubEvent).toHaveBeenCalledOnceWith(5);
  });
});

