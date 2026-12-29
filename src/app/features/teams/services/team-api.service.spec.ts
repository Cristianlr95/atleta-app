import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideAppConfigMock, provideHttpTesting } from 'src/test/testbed-providers';
import { TeamApiService } from './team-api.service';

describe('TeamApiService.updateTeamName', () => {
  it('PATCHes only the name and returns the updated team', () => {
    TestBed.configureTestingModule({ providers: [provideAppConfigMock(), ...provideHttpTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const updated = { id: 77, nombre: 'Fútbol Norte' };
    const received = jasmine.createSpy('updated team');
    TestBed.inject(TeamApiService).updateTeamName(77, updated.nombre).subscribe(received);

    const request = http.expectOne({ method: 'PATCH', url: 'http://localhost:8080/api/v1/teams/77' });
    expect(request.request.body).toEqual({ nombre: updated.nombre });
    request.flush(updated);
    expect(received).toHaveBeenCalledOnceWith(updated);
    http.verify();
  });
});

describe('TeamApiService.removeMember', () => {
  it('sends the team and target in the DELETE path without supplying an actor', () => {
    TestBed.configureTestingModule({ providers: [provideAppConfigMock(), ...provideHttpTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const target = '732ba969-f6aa-4721-9a4c-dbe01341b706';

    TestBed.inject(TeamApiService).removeMember(77, target).subscribe();

    const request = http.expectOne({ method: 'DELETE', url: `http://localhost:8080/api/v1/teams/77/members/${target}` });
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    http.verify();
  });
});

describe('TeamApiService.leaveTeam', () => {
  it('uses the authenticated membership endpoint without an actor or request body', () => {
    TestBed.configureTestingModule({ providers: [provideAppConfigMock(), ...provideHttpTesting()] });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(TeamApiService).leaveTeam(77).subscribe();
    const request = http.expectOne({ method: 'DELETE', url: 'http://localhost:8080/api/v1/teams/77/members/me' });
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    http.verify();
  });
});

describe('TeamApiService.getRosterEnrichment', () => {
  it('requests only public display enrichment for the authenticated team route', () => {
    TestBed.configureTestingModule({ providers: [provideAppConfigMock(), ...provideHttpTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const received = jasmine.createSpy('enrichment');
    const snapshot = { teamId: 77, members: [] };
    TestBed.inject(TeamApiService).getRosterEnrichment(77).subscribe(received);
    const request = http.expectOne({ method: 'GET', url: 'http://localhost:8080/api/v1/teams/77/members/active/enrichment' });
    expect(request.request.body).toBeNull();
    request.flush(snapshot);
    expect(received).toHaveBeenCalledOnceWith(snapshot);
    http.verify();
  });

  it('preserves the semantic team-not-found code from the new endpoint', () => {
    TestBed.configureTestingModule({ providers: [provideAppConfigMock(), ...provideHttpTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const error = jasmine.createSpy('error');
    TestBed.inject(TeamApiService).getRosterEnrichment(77).subscribe({ error });
    http.expectOne('http://localhost:8080/api/v1/teams/77/members/active/enrichment')
      .flush({ errorCode: 'TEAM_NOT_FOUND', message: 'Equipo no encontrado' }, { status: 404, statusText: 'Not Found' });
    expect(error).toHaveBeenCalledOnceWith(jasmine.objectContaining({ status: 404, code: 'TEAM_NOT_FOUND' }));
    http.verify();
  });
});
