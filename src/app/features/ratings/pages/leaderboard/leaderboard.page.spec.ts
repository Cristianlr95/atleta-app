import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { TeamExternalRecord } from 'src/app/features/teams/models/team.models';
import { provideAppConfigMock, provideHttpTesting } from 'src/test/testbed-providers';
import { LeaderboardService, LeaderboardViewSnapshot } from '../../services/leaderboard.service';
import { LeaderboardPage } from './leaderboard.page';
import { RANKING_DEMO_ROWS, RANKING_DEMO_RECORD } from './leaderboard-demo.data';

describe('LeaderboardPage', () => {
  let component: LeaderboardPage;
  let fixture: ComponentFixture<LeaderboardPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeaderboardPage],
      providers: [
        provideAppConfigMock({ environmentName: 'development' }),
        ...provideHttpTesting(),
        {
          provide: LeaderboardService,
          useValue: {
            getPlatformSnapshot: () => of({ rows: [], position: null }),
            getTeamSnapshot: () => of({ rows: [], position: null }),
          },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ demo: '1' }) } } },
        {
          provide: Router,
          useValue: {
            navigate: jasmine.createSpy('navigate').and.resolveTo(true),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LeaderboardPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('expone el filtro de posición seleccionado', () => {
    component.selectedMode = 'ROLE';
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.leaderboard-roles button');
    expect(buttons.length).toBeGreaterThan(0);
    expect(Array.from<HTMLButtonElement>(buttons).some(button => button.getAttribute('aria-pressed') === 'true')).toBeTrue();
  });
  it('no duplica el número de partidos cuando el texto ya lo incluye', () => {
    component.overallRows = [{ rank: 1, alias: 'Ana', scoreText: '63', matchesPlayed: 8, metaText: '8 partidos' }];
    fixture.detectChanges();
    const playerText: string = fixture.nativeElement.querySelector('.leaderboard__player').textContent;
    expect(playerText.match(/8 partidos/g)?.length).toBe(1);
  });
  it('mantiene los partidos jugados disponibles en móvil', () => {
    component.overallRows = [{ rank: 1, alias: 'Ana', scoreText: '63', matchesPlayed: 8 }];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__matches')?.textContent).toContain('8');
  });
  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('explains no search matches and lets the player clear the query', async () => {
    component.overallRows = [...RANKING_DEMO_ROWS];
    component.searchTerm = 'sin-coincidencias-p3';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')?.textContent)
      .toContain('No encontramos jugadores con esa búsqueda.');
    const clearButton: HTMLButtonElement | undefined = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((button) => button.textContent?.trim() === 'Limpiar búsqueda');
    expect(clearButton).toBeDefined();
    clearButton?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.searchTerm).toBe('');
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(RANKING_DEMO_ROWS.length);
  });

  it('distinguishes a ranking without data from a search without matches', () => {
    component.overallRows = [];
    component.searchTerm = 'Ana';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')?.textContent)
      .toContain('Todavía no hay jugadores clasificados en el ranking global.');
  });

  it('explains a missing team and offers the global ranking', () => {
    component.selectedScope = 'TEAM';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')?.textContent)
      .toContain('Todavía no perteneces a un equipo.');
    const globalButton = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
      .find(button => button.textContent?.trim() === 'Ver ranking global');
    expect(globalButton).toBeDefined();
    globalButton?.click();
    expect(component.selectedScope).toBe('PLATFORM');
    expect(component.selectedMode).toBe('OVERALL');
  });

  it('does not announce an empty team ranking while teams are loading', () => {
    component.selectedScope = 'TEAM';
    component.isLoadingTeams = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Actualizando ranking');
  });

  it('explains empty role and team classifications separately', () => {
    component.selectedMode = 'ROLE';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')?.textContent)
      .toContain('Todavía no hay jugadores clasificados en Ataque.');
    component.selectedScope = 'TEAM';
    component.selectedTeamId = 10;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard__empty')?.textContent)
      .toContain('Todavía no hay jugadores clasificados en este equipo.');
  });

  it('labels the example currently displayed, not a different ranking', () => {
    component.overallRows = [...RANKING_DEMO_ROWS];
    expect(component.usesDevelopmentDemo).toBeTrue();
    component.selectedScope = 'TEAM';
    component.teamRows = [{ rank: 1, alias: 'Real player', scoreText: '63 OVR' }];
    expect(component.usesDevelopmentDemo).toBeFalse();
    component.teamRecord = RANKING_DEMO_RECORD;
    expect(component.usesDevelopmentDemo).toBeTrue();
  });

  it('keeps the latest role request when an older request settles afterward', () => {
    const defense = new Subject<LeaderboardViewSnapshot>();
    const keeper = new Subject<LeaderboardViewSnapshot>();
    spyOn(TestBed.inject(LeaderboardService), 'getPlatformSnapshot').and.returnValues(defense, keeper);
    component.selectedMode = 'ROLE';
    component.onSelectRole('DEFENSA');
    component.onSelectRole('ARQUERO');
    defense.error(new Error('old request'));
    expect(component.isLoadingByRole).toBeTrue();
    expect(component.roleError).toBeNull();
    const row = { rank: 1, alias: 'Arquero', scoreText: '80' };
    keeper.next({ rows: [row], position: null });
    keeper.complete();
    expect(component.byRoleRows).toEqual([row]);
    expect(component.isLoadingByRole).toBeFalse();
  });

  it('reuses a recently fetched snapshot for the same role only', () => {
    const get = spyOn(TestBed.inject(LeaderboardService), 'getPlatformSnapshot').and.callFake(role =>
      of({ rows: [{ rank: 1, alias: role ?? 'Global', scoreText: '80' }], position: null }));
    component.selectedMode = 'ROLE';
    component.onSelectRole('DEFENSA');
    component.onSelectRole('ARQUERO');
    component.onSelectRole('DEFENSA');
    expect(get.calls.count()).toBe(2);
    expect(component.byRoleRows[0].alias).toBe('DEFENSA');
    expect(component.isLoadingByRole).toBeFalse();
  });

  it('discards both the ranking and record of a previously selected team', () => {
    const firstRows = new Subject<LeaderboardViewSnapshot>();
    const secondRows = new Subject<LeaderboardViewSnapshot>();
    const firstRecord = new Subject<TeamExternalRecord>();
    const secondRecord = new Subject<TeamExternalRecord>();
    spyOn(TestBed.inject(LeaderboardService), 'getTeamSnapshot').and.returnValues(firstRows, secondRows);
    spyOn(TestBed.inject(TeamApiService), 'getExternalRecord').and.returnValues(firstRecord, secondRecord);
    component.teams = [{ id: 10, nombre: 'Uno' }, { id: 20, nombre: 'Dos' }];
    component.onTeamChange('10');
    component.onTeamChange('20');
    firstRows.error(new Error('old ranking'));
    firstRecord.error(new Error('old record'));
    expect(component.isLoadingTeamRows).toBeTrue();
    expect(component.isLoadingTeamRecord).toBeTrue();
    const row = { rank: 1, alias: 'Último equipo', scoreText: '81' };
    const record = { teamId: 20, teamName: 'Dos', matchesPlayed: 1, wins: 1, draws: 0, losses: 0, points: 3 };
    secondRows.next({ rows: [row], position: null });
    secondRecord.next(record);
    expect(component.teamRows).toEqual([row]);
    expect(component.teamRecord).toEqual(record);
    expect(component.teamRowsError).toBeNull();
    expect(component.teamRecordError).toBeNull();
  });

  it('keeps the authenticated platform position outside the preview and independent of search or sort', () => {
    spyOnProperty(component, 'currentUserId').and.returnValue('viewer');
    const position = { rank: 220, totalEligible: 250, score: 63, unrankedReason: null };
    spyOn(TestBed.inject(LeaderboardService), 'getPlatformSnapshot').and.returnValue(of({ rows: [
      { rank: 1, alias: 'Leader', scoreText: '99 OVR' },
    ], position }));
    component.onRetryActive();
    fixture.detectChanges();
    expect(component.currentUserPositionText).toBe('#220 de 250');
    component.searchTerm = 'unknown';
    component.selectedSort = 'NAME';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.leaderboard-current').textContent).toContain('#220 de 250');
    expect(component.filteredRows).toEqual([]);
  });

  it('distinguishes unranked, unknown contract, and loading without inventing positions', () => {
    spyOnProperty(component, 'currentUserId').and.returnValue('viewer');
    component.overallPosition = { rank: null, totalEligible: 54, score: null, unrankedReason: 'NO_ELIGIBLE_GLOBAL_HISTORY' };
    expect(component.currentUserPositionText).toBe('Sin clasificar');
    component.overallPosition = null;
    expect(component.currentUserPositionText).toBe('Posición no disponible');
    component.isLoadingOverall = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.leaderboard-skeleton__row').length).toBe(3);
    expect(component.currentUserPositionText).toContain('Consultando');
  });

  it('labels role rating rather than global OVR and preserves a verified position during same-scope refresh', () => {
    spyOnProperty(component, 'currentUserId').and.returnValue('viewer');
    component.selectedMode = 'ROLE';
    component.rolePosition = { rank: 12, totalEligible: 30, score: 72.5, unrankedReason: null };
    expect(component.currentUserPositionText).toBe('#12 de 30');
    expect(component.currentUserPositionDetail).toContain('72.5 valoración');
    component.isLoadingByRole = true;
    expect(component.currentUserPositionText).toBe('#12 de 30');
    expect(component.currentUserPositionDetail).toContain('Actualizando');
  });

  it('restores same-viewer ranking from display cache and preserves the verified position during a failed refresh', () => {
    const clock = spyOn(Date, 'now').and.returnValue(10_000);
    spyOnProperty(component, 'currentUserId').and.returnValue('viewer');
    const position = { rank: 5, totalEligible: 11, score: 81, unrankedReason: null };
    const view = { rows: [{ rank: 1, alias: 'Leader', scoreText: '90 OVR' }], position };
    const read = spyOn(TestBed.inject(LeaderboardService), 'getPlatformSnapshot').and.returnValue(of(view));
    component.ionViewWillEnter();
    expect(component.currentUserPositionText).toBe('#5 de 11');
    component.ionViewWillLeave(); fixture.destroy();
    clock.and.returnValue(27_000);
    const delayed = new Subject<LeaderboardViewSnapshot>();
    read.and.returnValue(delayed);
    fixture = TestBed.createComponent(LeaderboardPage); component = fixture.componentInstance;
    spyOnProperty(component, 'currentUserId').and.returnValue('viewer');
    component.ionViewWillEnter();
    expect(component.hasModeSnapshot).toBeTrue();
    expect(component.modeRefreshing).toBeTrue();
    expect(component.currentUserPositionText).toBe('#5 de 11');
    delayed.error({ status: 500 });
    expect(component.modeRows.length).toBe(1);
    expect(component.modeStale).toBeTrue();
    expect(component.currentUserPositionText).toBe('#5 de 11');
    component.ionViewWillLeave();
  });

  it('reports HTTP failure even with the explicit development demo flag', () => {
    spyOn(TestBed.inject(LeaderboardService), 'getPlatformSnapshot').and.returnValue(throwError(() => new Error('HTTP 500')));
    component.overallRows = [...RANKING_DEMO_ROWS];
    component.onRetryActive();
    expect(component.overallError).toBeTruthy();
    expect(component.overallRows).toEqual([]);
  });
});
