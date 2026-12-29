import { NEVER, Subject, of, throwError } from 'rxjs';
import { TeamActiveMember, TeamSummary } from '../../models/team.models';
import { TeamDetailPage } from './team-detail.page';

describe('TeamDetailPage roster orchestration', () => {
  let component: TeamDetailPage;
  let teamApiService: jasmine.SpyObj<any>;
  let userApiService: jasmine.SpyObj<any>;
  let ratingsApiService: jasmine.SpyObj<any>;
  let sessionEnded$: Subject<string | undefined>;
  let routeId: string;
  const captain: TeamActiveMember = {
    playerUuid: '732ba969-f6aa-4721-9a4c-dbe01341b706', alias: 'Demo10', rol: 'CAPITAN', primaryPositionId: 9, primaryPositionName: 'Delantero',
  };
  const successor: TeamActiveMember = {
    playerUuid: '732ba969-f6aa-4721-9a4c-dbe01341b707', alias: 'Demo11', rol: 'JUGADOR', primaryPositionId: 3, primaryPositionName: 'Defensa',
  };

  beforeEach(() => {
    teamApiService = jasmine.createSpyObj('TeamApiService', ['getById', 'getExternalRecord', 'getActiveMembers', 'getRosterEnrichment']);
    userApiService = jasmine.createSpyObj('UserApiService', ['getPublicPlayerProfile']);
    ratingsApiService = jasmine.createSpyObj('RatingsApiService', ['getOverall']);
    sessionEnded$ = new Subject();
    routeId = '77';
    teamApiService.getRosterEnrichment.and.returnValue(throwError(() => ({ status: 404 })));
    teamApiService.getById.and.returnValue(of({ id: 77, nombre: 'Atleta FC' }));
    teamApiService.getExternalRecord.and.returnValue(of({ teamId: 77 }));
    teamApiService.getActiveMembers.and.returnValue(of([captain]));
    userApiService.getPublicPlayerProfile.and.returnValue(of(null));
    ratingsApiService.getOverall.and.returnValue(of({ hybridOVR: 74 }));
    component = Object.assign(Object.create(TeamDetailPage.prototype), {
      teamApiService, userApiService, ratingsApiService,
      authSessionService: { currentSession: { user: { atletaUuid: captain.playerUuid } }, sessionEnded$ },
      route: { snapshot: { paramMap: { get: () => routeId } } },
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
  describe('batch enrichment', () => {
    const entry = (playerUuid: string, ratingStatus = 'rated', pictureUrl: string | null = null) => ({
      playerUuid, pictureUrl, ratingStatus, ratingUnavailable: ratingStatus === 'unavailable',
      rating: ratingStatus === 'rated' ? { hybridOVR: 0, totalMatchesPlayed: 0, roleBreakdown: { DT: 71, ATAQUE: 0 } } : null,
    });

    it('uses four requests, preserves authoritative order and membership fields, and never fills missing ratings from fallback65', () => {
      const roster = [captain, { ...successor, ovr: 65 }, { ...successor, playerUuid: '732ba969-f6aa-4721-9a4c-dbe01341b708', ovr: 65 }];
      teamApiService.getActiveMembers.and.returnValue(of(roster));
      teamApiService.getRosterEnrichment.and.returnValue(of({
        teamId: 77, members: [entry('732ba969-f6aa-4721-9a4c-dbe01341b708', 'unavailable'), entry(successor.playerUuid, 'unrated'), entry(captain.playerUuid, 'rated', '')],
      }));
      component.ionViewWillEnter();
      expect(teamApiService.getById).toHaveBeenCalledOnceWith(77);
      expect(teamApiService.getExternalRecord).toHaveBeenCalledOnceWith(77);
      expect(teamApiService.getActiveMembers).toHaveBeenCalledOnceWith(77);
      expect(teamApiService.getRosterEnrichment).toHaveBeenCalledOnceWith(77);
      expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
      expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
      expect(component.members.map(member => [member.playerUuid, member.rol, member.pictureUrl, member.ovr, member.ratingUnavailable, member.matchesPlayed, member.roleStats]))
        .toEqual([[captain.playerUuid, 'CAPITAN', '', 0, false, 0, [{ role: 'ATAQUE', rating: 0 }, { role: 'DT', rating: 71 }]],
          [successor.playerUuid, 'JUGADOR', null, null, false, null, []],
          ['732ba969-f6aa-4721-9a4c-dbe01341b708', 'JUGADOR', null, null, true, null, []]]);
      expect(component.teamOvr).toBe(0);
      expect(component.isActiveCaptain).toBeTrue();
    });

    it('uses a distinct enrichment row for duplicate authoritative UUIDs without reordering them', () => {
      teamApiService.getActiveMembers.and.returnValue(of([successor, captain, { ...successor, alias: 'Segundo rol' }]));
      teamApiService.getRosterEnrichment.and.returnValue(of({ teamId: 77, members: [entry(captain.playerUuid), entry(successor.playerUuid)] }));
      component.ionViewWillEnter();
      expect(component.members.map(member => member.alias)).toEqual([successor.alias, captain.alias, 'Segundo rol']);
      expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
    });

    it('rejects an invalid authoritative UUID even if the batch claims the same ID', () => {
      teamApiService.getActiveMembers.and.returnValue(of([{ ...captain, playerUuid: 'invalid' }]));
      teamApiService.getRosterEnrichment.and.returnValue(of({ teamId: 77, members: [entry('invalid')] }));
      component.ionViewWillEnter();
      expect(component.team).toBeNull();
      expect(component.members).toEqual([]);
      expect(component.errorMessage).not.toBeNull();
      expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
    });

    it('skips enrichment for an empty roster', () => {
      teamApiService.getActiveMembers.and.returnValue(of([]));
      component.ionViewWillEnter();
      expect(teamApiService.getRosterEnrichment).not.toHaveBeenCalled();
      expect(component.team?.id).toBe(77);
      expect(component.members).toEqual([]);
    });

    for (const status of [404, 501]) {
      it('uses the legacy path only when the optional endpoint is unsupported: ' + status, () => {
        teamApiService.getRosterEnrichment.and.returnValue(throwError(() => ({ status })));
        teamApiService.getActiveMembers.and.returnValue(of([captain, successor]));
        component.ionViewWillEnter();
        expect(userApiService.getPublicPlayerProfile.calls.allArgs()).toEqual([[captain.playerUuid], [successor.playerUuid]]);
        expect(ratingsApiService.getOverall.calls.allArgs()).toEqual([[captain.playerUuid], [successor.playerUuid]]);
        expect(component.members.map(member => member.ovr)).toEqual([74, 74]);
      });
    }

    for (const error of [{ status: 404, code: 'TEAM_NOT_FOUND' }, { status: 401 }, { status: 403 }, { status: 409, code: 'ROSTER_CHANGED' }, { status: 500 }, { status: 503 }, { status: 0 }]) {
      it('does not fallback on a real batch failure: ' + JSON.stringify(error), () => {
        teamApiService.getRosterEnrichment.and.returnValue(throwError(() => error));
        component.ionViewWillEnter();
        expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
        expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
        expect(component.notFound).toBe(error.status === 404);
        expect(component.errorMessage).not.toBeNull();
        if (error.status === 409) expect(component.errorMessage).toContain('El plantel cambió');
        expect(component.team).toBeNull();
        expect(component.members).toEqual([]);
        expect(component.isLoading).toBeFalse();
      });
    }

    const malformed = [
      null, { teamId: 78, members: [entry(captain.playerUuid)] },
      { teamId: 77, members: [] }, { teamId: 77, members: null },
      { teamId: 77, members: [entry(captain.playerUuid), entry(captain.playerUuid)] },
      { teamId: 77, members: [entry(captain.playerUuid), entry('unknown')] },
      { teamId: 77, members: [null] },
      { teamId: 77, members: [{ ...entry(captain.playerUuid), ratingUnavailable: true }] },
      { teamId: 77, members: [{ ...entry(captain.playerUuid, 'unrated'), ratingUnavailable: true }] },
      { teamId: 77, members: [{ ...entry(captain.playerUuid, 'unavailable'), ratingUnavailable: false }] },
      { teamId: 77, members: [entry(captain.playerUuid, 'unknown')] },
      { teamId: 77, members: [{ ...entry(captain.playerUuid), pictureUrl: 4 }] },
      { teamId: 77, members: [{ ...entry(captain.playerUuid), rating: null }] },
      ...[
        { hybridOVR: NaN, totalMatchesPlayed: 1, roleBreakdown: {} },
        { hybridOVR: 65, totalMatchesPlayed: 1.5, roleBreakdown: {} },
        { hybridOVR: 65, totalMatchesPlayed: -1, roleBreakdown: {} },
        { hybridOVR: 65, totalMatchesPlayed: 1, roleBreakdown: null },
        { hybridOVR: 65, totalMatchesPlayed: 1, roleBreakdown: 'invalid' },
        { hybridOVR: 65, totalMatchesPlayed: 1, roleBreakdown: [] },
      ].map(rating => ({ teamId: 77, members: [{ ...entry(captain.playerUuid), rating }] })),
    ];
    malformed.forEach((response, i) => {
      it('fails closed on mismatched or malformed snapshot ' + i, () => {
        teamApiService.getRosterEnrichment.and.returnValue(of(response));
        component.ionViewWillEnter();
        expect(component.team).toBeNull();
        expect(component.members).toEqual([]);
        expect(component.errorMessage).toContain('El plantel cambió');
        expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
        expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
      });
    });

    for (const event of ['retry', 'leave', 'logout', 'destroy', 'route-change', 'invalid-route']) {
      it('discards late batch data after ' + event, () => {
        const pending = new Subject<any>();
        teamApiService.getRosterEnrichment.and.returnValue(pending);
        component.ionViewWillEnter();
        expect(component.isLoading).toBeTrue();
        expect(pending.observed).toBeTrue();
        if (event === 'retry') {
          teamApiService.getRosterEnrichment.and.returnValue(of({ teamId: 77, members: [entry(captain.playerUuid, 'unrated')] }));
          component.onRetry();
        } else if (event === 'leave') component.ionViewWillLeave();
        else if (event === 'logout') sessionEnded$.next(captain.playerUuid);
        else if (event === 'destroy') component.ngOnDestroy();
        else if (event === 'route-change') routeId = '78';
        else { routeId = 'invalid'; component.ionViewWillEnter(); }
        if (event !== 'route-change') expect(pending.observed).toBeFalse();
        pending.next({ teamId: 77, members: [entry(captain.playerUuid, 'rated', 'stale')] });
        pending.complete();
        if (event === 'retry') {
          expect(component.members[0].ovr).toBeNull();
          expect(component.members[0].pictureUrl).toBeNull();
        } else {
          expect(component.team).toBeNull();
          expect(component.members).toEqual([]);
        }
        expect(component.isLoading).toBeFalse();
      });
    }

    it('does not start a batch after the route changes during the base load', () => {
      const pending = new Subject<any>();
      teamApiService.getActiveMembers.and.returnValue(pending);
      component.ionViewWillEnter();
      routeId = '78';
      pending.next([captain]); pending.complete();
      expect(teamApiService.getRosterEnrichment).not.toHaveBeenCalled();
      expect(component.team).toBeNull();
      expect(component.members).toEqual([]);
      expect(component.isLoading).toBeFalse();
    });

    it('does not start a fallback after a previous route receives a legacy 404', () => {
      const pending = new Subject<any>();
      teamApiService.getRosterEnrichment.and.returnValue(pending);
      component.ionViewWillEnter();
      routeId = '78';
      pending.error({ status: 404 });
      expect(userApiService.getPublicPlayerProfile).not.toHaveBeenCalled();
      expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
      expect(component.team).toBeNull();
      expect(component.members).toEqual([]);
      expect(component.isLoading).toBeFalse();
    });

    it('clears previously loaded data if the route becomes invalid', () => {
      teamApiService.getRosterEnrichment.and.returnValue(of({ teamId: 77, members: [entry(captain.playerUuid)] }));
      component.ionViewWillEnter();
      expect(component.team?.id).toBe(77);
      routeId = 'invalid';
      component.ionViewWillEnter();
      expect(component.team).toBeNull();
      expect(component.externalRecord).toBeNull();
      expect(component.members).toEqual([]);
      expect(component.notFound).toBeTrue();
    });

    it('ignores errors from a previous route', () => {
      const pending = new Subject<any>();
      teamApiService.getRosterEnrichment.and.returnValue(pending);
      component.ionViewWillEnter();
      routeId = '78';
      pending.error({ status: 403 });
      expect(component.errorMessage).toBeNull();
      expect(component.members).toEqual([]);
    });
  });

});
