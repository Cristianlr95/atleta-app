import { NEVER, Subject, of, throwError } from 'rxjs';
import { TeamActiveMember, TeamSummary } from '../../models/team.models';
import { TeamDetailPage } from './team-detail.page';

describe('TeamDetailPage roster orchestration', () => {
  let component: TeamDetailPage;
  let teamApiService: jasmine.SpyObj<any>;
  let userApiService: jasmine.SpyObj<any>;
  let ratingsApiService: jasmine.SpyObj<any>;
  const captain: TeamActiveMember = {
    playerUuid: 'player-uuid', alias: 'Demo10', rol: 'CAPITAN', primaryPositionId: 9, primaryPositionName: 'Delantero',
  };
  const successor: TeamActiveMember = {
    playerUuid: 'successor', alias: 'Demo11', rol: 'JUGADOR', primaryPositionId: 3, primaryPositionName: 'Defensa',
  };

  beforeEach(() => {
    teamApiService = jasmine.createSpyObj('TeamApiService', ['getById', 'getExternalRecord', 'getActiveMembers']);
    userApiService = jasmine.createSpyObj('UserApiService', ['getPublicPlayerProfile']);
    ratingsApiService = jasmine.createSpyObj('RatingsApiService', ['getOverall']);
    teamApiService.getById.and.returnValue(of({ id: 77, nombre: 'Atleta FC' }));
    teamApiService.getExternalRecord.and.returnValue(of({ teamId: 77 }));
    teamApiService.getActiveMembers.and.returnValue(of([captain]));
    userApiService.getPublicPlayerProfile.and.returnValue(of(null));
    ratingsApiService.getOverall.and.returnValue(of({ hybridOVR: 74 }));
    component = Object.assign(Object.create(TeamDetailPage.prototype), {
      teamApiService, userApiService, ratingsApiService,
      authSessionService: { currentSession: { user: { atletaUuid: captain.playerUuid } } },
      route: { snapshot: { paramMap: { get: () => '77' } } },
      destroy$: new Subject<void>(),
      teamInvitationAccess: { invalidate: jasmine.createSpy('invalidate') },
      roles: ['ATAQUE', 'MEDIOCAMPO', 'CARRILERO', 'DEFENSA', 'ARQUERO', 'DT'],
      adminPanel: null,
      adminPending: false,
      team: null,
      members: [],
    });
  });

  afterEach(() => component.ngOnDestroy());

  it('requests the base independently and enriches both members in original order only after the base completes', () => {
    const team = new Subject<TeamSummary>();
    const record = new Subject<any>();
    const roster = new Subject<TeamActiveMember[]>();
    const firstRating = new Subject<any>();
    const secondRating = new Subject<any>();
    const trace: string[] = [];
    teamApiService.getById.and.callFake(() => { trace.push('team'); return team; });
    teamApiService.getExternalRecord.and.callFake(() => { trace.push('record'); return record; });
    teamApiService.getActiveMembers.and.callFake(() => { trace.push('roster'); return roster; });
    userApiService.getPublicPlayerProfile.and.callFake((id: string) => { trace.push('profile:' + id); return of(null as any); });
    ratingsApiService.getOverall.and.callFake((id: string) => {
      trace.push('rating:' + id);
      return id === captain.playerUuid ? firstRating : secondRating;
    });

    component.ionViewWillEnter();
    expect(trace).toEqual(['team', 'record', 'roster']);
    roster.next([captain, successor]); roster.complete();
    team.next({ id: 77, nombre: 'Atleta FC' }); team.complete();
    expect(trace).toEqual(['team', 'record', 'roster']);
    record.next({ teamId: 99 }); record.complete();
    expect(trace).toEqual(['team', 'record', 'roster', 'profile:' + captain.playerUuid,
      'rating:' + captain.playerUuid, 'profile:' + successor.playerUuid, 'rating:' + successor.playerUuid]);
    secondRating.next({ hybridOVR: 80, totalMatchesPlayed: 4, roleBreakdown: { DEFENSA: 77 } });
    secondRating.complete();
    expect(component.team).toBeNull();
    expect(component.members).toEqual([]);
    expect(component.isLoading).toBeTrue();
    firstRating.next({ hybridOVR: 0, totalMatchesPlayed: 0, roleBreakdown: { ATAQUE: 0, DEFENSA: NaN } });
    firstRating.complete();
    expect(component.isLoading).toBeFalse();
    expect(component.team?.id).toBe(77);
    expect(component.externalRecord).toBeNull();
    expect(component.members.map(member => [member.playerUuid, member.ovr, member.matchesPlayed, member.roleStats]))
      .toEqual([[captain.playerUuid, 0, 0, [{ role: 'ATAQUE', rating: 0 }]],
        [successor.playerUuid, 80, 4, [{ role: 'DEFENSA', rating: 77 }]]]);
  });

  it('cancels old enrichment on retry and ignores its late results', () => {
    const pending = new Subject<any>();
    ratingsApiService.getOverall.and.returnValue(pending);
    component.ionViewWillEnter();
    expect(component.isLoading).toBeTrue();
    expect(pending.observed).toBeTrue();
    ratingsApiService.getOverall.and.returnValue(of({ hybridOVR: 81 } as any));
    teamApiService.getActiveMembers.and.returnValue(of([successor]));
    component.onRetry();
    expect(pending.observed).toBeFalse();
    pending.next({ hybridOVR: 2 }); pending.complete();
    expect(component.members.map(member => [member.playerUuid, member.ovr])).toEqual([[successor.playerUuid, 81]]);
    expect(component.isLoading).toBeFalse();
  });

  it('uses the already authorized roster without fetching it again and closes the revoked name form', () => {
    component.ionViewWillEnter();
    component.adminPanel = 'name';
    component.nameDraft = 'Nombre pendiente';
    const reload = component as unknown as { loadTeam(afterTransfer: boolean, roster: TeamActiveMember[]): void };
    reload.loadTeam(false, [successor]);
    expect(teamApiService.getActiveMembers).toHaveBeenCalledTimes(1);
    expect(component.adminPanel).toBeNull();
    expect(component.nameDraft).toBe('');
    expect(component.captainFeedbackText).toContain('Ya no tienes permiso');
  });

  it('distinguishes missing ratings, unavailable ratings, malformed counts and missing public profiles', () => {
    const roster = [captain, successor, { ...successor, playerUuid: 'third' }, { ...successor, playerUuid: 'fourth' }];
    teamApiService.getActiveMembers.and.returnValue(of(roster));
    userApiService.getPublicPlayerProfile.and.returnValue(throwError(() => ({ status: 403 })));
    ratingsApiService.getOverall.and.returnValues(
      throwError(() => ({ status: 404 })), throwError(() => ({ status: 503 })),
      of({ hybridOVR: 0, totalMatchesPlayed: -1, roleBreakdown: { DEFENSA: Infinity } } as any),
      of({ hybridOVR: 70, totalMatchesPlayed: 1.5, roleBreakdown: { DT: 0, ATAQUE: 0 } } as any),
    );
    component.ionViewWillEnter();
    expect(component.members.map(member => [member.pictureUrl, member.ovr, member.ratingUnavailable, member.matchesPlayed, member.roleStats]))
      .toEqual([[null, null, false, null, []], [null, null, true, null, []],
        [null, 0, false, null, []], [null, 70, false, null, [{ role: 'ATAQUE', rating: 0 }, { role: 'DT', rating: 0 }]]]);
    expect(component.teamOvr).toBe(35);
  });

  it('times out an optional record after ten seconds without losing the roster', () => {
    jasmine.clock().install();
    try {
      teamApiService.getExternalRecord.and.returnValue(NEVER);
      component.ionViewWillEnter();
      jasmine.clock().tick(9999);
      expect(component.isLoading).toBeTrue();
      expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(component.isLoading).toBeFalse();
      expect(component.externalRecord).toBeNull();
      expect(component.members.length).toBe(1);
    } finally { jasmine.clock().uninstall(); }
  });

  it('rejects invalid identifiers before issuing a request', () => {
    Object.assign(component, { route: { snapshot: { paramMap: { get: () => 'invalid' } } } });
    component.ionViewWillEnter();
    expect(teamApiService.getById).not.toHaveBeenCalled();
    expect(component.notFound).toBeTrue();
    expect(component.errorMessage).toContain('no es válido');
    expect(component.isLoading).toBeFalse();
  });

  it('keeps an authorized name draft during refresh and reports a successful transfer', () => {
    component.ionViewWillEnter();
    component.adminPanel = 'name';
    component.nameDraft = 'Pendiente';
    component.onRetry();
    expect(component.adminPanel).toBe('name');
    expect(component.nameDraft).toBe('Pendiente');
    const reload = component as unknown as { loadTeam(afterTransfer: boolean, roster: TeamActiveMember[]): void };
    reload.loadTeam(true, []);
    expect(teamApiService.getActiveMembers).toHaveBeenCalledTimes(2);
    expect(component.members).toEqual([]);
    expect(component.team?.id).toBe(77);
    expect(component.captainFeedbackText).toBe('Capitanía transferida. Plantel actualizado.');
    expect(component.adminPanel).toBeNull();
    expect(component.isLoading).toBeFalse();
  });

  for (const status of [401, 403, 404, 500]) {
    it('preserves transfer failure and revoked admin state for status ' + status, () => {
      component.ionViewWillEnter();
      component.adminPanel = 'name';
      component.nameDraft = 'Pendiente';
      teamApiService.getById.and.returnValue(throwError(() => ({ status })));
      component.onRetry();
      expect(component.notFound).toBe(status === 404);
      expect(component.team).toBeNull();
      expect(component.members).toEqual([]);
      expect(component.adminPanel as string | null).toBe(status === 500 ? 'name' : null);
      expect(component.isLoading).toBeFalse();
      expect(component.errorMessage).toContain(status === 404 ? 'ya no está disponible' : 'No pudimos cargar');
      const reload = component as unknown as { loadTeam(afterTransfer: boolean): void };
      reload.loadTeam(true);
      expect(component.captainFeedbackText).toContain('Queda pendiente actualizar');
    });
  }
});
