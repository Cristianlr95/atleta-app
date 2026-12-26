import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { MatchHistoryService, MatchHistoryViewItem } from 'src/app/features/matches/services/match-history.service';
import { MatchType } from 'src/app/features/matches/models/progressive-match.models';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { RatingsApiService } from 'src/app/features/ratings/services/ratings-api.service';
import { StatsPage } from './stats.page';

describe('StatsPage', () => {
  let component: StatsPage;
  let fixture: ComponentFixture<StatsPage>;
  let ratingsApiService: jasmine.SpyObj<RatingsApiService>;
  let matchHistoryService: jasmine.SpyObj<MatchHistoryService>;
  let navigationService: jasmine.SpyObj<NavigationService>;
  let notificationBadgeService: jasmine.SpyObj<NotificationBadgeService>;
  let authSessionService: { currentSession: unknown };

  beforeEach(async () => {
    ratingsApiService = jasmine.createSpyObj<RatingsApiService>('RatingsApiService', [
      'getOverall',
      'getByRole',
    ]);
    matchHistoryService = jasmine.createSpyObj<MatchHistoryService>('MatchHistoryService', [
      'getPlayerHistory',
    ]);
    navigationService = jasmine.createSpyObj<NavigationService>('NavigationService', ['safeNavigate', 'goToMainBottomSection']);
    notificationBadgeService = jasmine.createSpyObj<NotificationBadgeService>('NotificationBadgeService', [
      'refresh',
      'totalPending',
    ]);
    authSessionService = {
      currentSession: {
        user: {
          atletaUuid: 'ath-1',
          nombre: 'Demo',
          email: 'demo@atleta.cl',
        },
      },
    };

    ratingsApiService.getOverall.and.returnValue(of({
      playerProfileId: 'ath-1',
      alias: 'Demo',
      hybridOVR: 78.4,
      weightedOVR: 78.4,
      simpleOVR: 77,
      classification: 'Avanzado',
      versatilityIndex: 0.5,
      consistencyScore: 0.72,
      bestRole: 'ATAQUE',
      bestRoleRating: 82,
      totalRatings: 4,
      totalMatchesPlayed: 6,
      roleBreakdown: {
        ATAQUE: 82,
        MEDIOCAMPO: 74,
        CARRILERO: 68,
        DEFENSA: 61,
        ARQUERO: 40,
        DT: 55,
      },
    }));
    ratingsApiService.getByRole.and.returnValue(of([
      {
        id: 1,
        playerProfileId: 'ath-1',
        alias: 'Demo',
        roleType: 'ATAQUE',
        priorityLevel: 'PRINCIPAL',
        currentRating: 82,
        matchesPlayed: 4,
        lastUpdated: '2026-05-01T10:00:00Z',
      },
    ]));
    matchHistoryService.getPlayerHistory.and.returnValue(of([
      buildHistoryItem(1, 'GANADO', 2, 1, 'Si'),
      buildHistoryItem(2, 'PERDIDO', 0, 1, 'No'),
      buildHistoryItem(3, 'EMPATADO', 1, 0, 'No'),
      { ...buildHistoryItem(4, null, 0, 0, 'No'), goals: null, assists: null, played: false },
    ]));
    navigationService.safeNavigate.and.resolveTo(true);
    navigationService.goToMainBottomSection.and.resolveTo(true);
    notificationBadgeService.refresh.and.resolveTo();
    notificationBadgeService.totalPending.and.returnValue(2);

    await TestBed.configureTestingModule({
      imports: [StatsPage],
      providers: [
        { provide: AuthSessionService, useValue: authSessionService },
        { provide: RatingsApiService, useValue: ratingsApiService },
        { provide: MatchHistoryService, useValue: matchHistoryService },
        { provide: NavigationService, useValue: navigationService },
        { provide: NotificationBadgeService, useValue: notificationBadgeService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StatsPage);
    component = fixture.componentInstance;
  });

  it('loads read-only stats from ratings and match history', () => {
    component.ionViewWillEnter();

    expect(ratingsApiService.getOverall).toHaveBeenCalledOnceWith('ath-1');
    expect(matchHistoryService.getPlayerHistory).toHaveBeenCalledOnceWith('ath-1', { requireRatings: true });
    expect(component.summaryStats[0].value).toBe('78.4');
    expect(component.summaryStats[1].value).toBe('Ataque 82.0');
    expect(component.summaryStats[2].value).toBe('33%');
    expect(component.summaryStats[3].value).toBe(5);
    expect(component.roleStats.length).toBe(6);
    expect(component.recentMatches.length).toBe(3);
    expect(component.insight).toContain('1V 1E 1D');
  });

  it('cancels stale history on reentry and keeps the new session results', () => {
    const pending = new Subject<MatchHistoryViewItem[]>();
    matchHistoryService.getPlayerHistory.and.returnValues(pending, of([]));
    component.ionViewWillEnter();
    authSessionService.currentSession = { user: { atletaUuid: 'ath-2' } };
    component.ionViewWillEnter();
    pending.next([buildHistoryItem(1, 'GANADO', 1, 0, 'Si')]);
    pending.complete();
    expect(component.recentMatches).toEqual([]);
  });

  it('distinguishes zero ratings from missing roles and incomplete goal contributions', () => {
    ratingsApiService.getOverall.and.returnValue(throwError(() => ({ status: 404 })));
    ratingsApiService.getByRole.and.returnValue(of([{
      id: 1, playerProfileId: 'ath-1', alias: 'Demo', roleType: 'ATAQUE',
      priorityLevel: 'PRINCIPAL', currentRating: 0, matchesPlayed: 1, lastUpdated: '2026-05-01',
    }]));
    matchHistoryService.getPlayerHistory.and.returnValue(of([
      { ...buildHistoryItem(1, 'GANADO', 0, 0, 'No'), assists: null },
    ]));
    component.ionViewWillEnter();
    fixture.detectChanges();
    expect(component.roleStats.map(role => role.rating)).toEqual([0]);
    expect(fixture.nativeElement.querySelector('.stats-role strong').textContent).toMatch(/0[.,]0/);
    expect(component.summaryStats[3].value).toBe('--');
    expect(component.insight).not.toContain('0 G+A');
  });

  it('shows a session error without calling APIs when there is no session', () => {
    authSessionService.currentSession = null;

    component.ionViewWillEnter();

    expect(component.errorMessage).toBe('No se encontró una sesión válida.');
    expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
  });

  it('announces a failed history load and displays data after retry', () => {
    matchHistoryService.getPlayerHistory.and.returnValue(throwError(() => new Error('offline')));
    component.ionViewWillEnter();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('No se pudieron cargar');
    expect(fixture.nativeElement.textContent).not.toContain('Juega o cierra partidos');

    matchHistoryService.getPlayerHistory.and.returnValue(of([]));
    component.onRetry();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Juega o cierra partidos');
  });

  it('distinguishes missing ratings from request failures', () => {
    ratingsApiService.getOverall.and.returnValue(
      throwError(() => ({ status: 404, message: 'Not found' })),
    );
    ratingsApiService.getByRole.and.returnValue(
      throwError(() => ({ status: 404, message: 'Not found' })),
    );
    matchHistoryService.getPlayerHistory.and.returnValue(
      throwError(() => ({ status: 404, message: 'Not found' })),
    );

    component.ionViewWillEnter();

    expect(component.errorMessage).toBeNull();
    expect(component.summaryStats[0].value).toBe('--');
    expect(component.roleStats).toEqual([]);
    expect(component.recentMatches).toEqual([]);
  });

  it('shows an error instead of presenting failed requests as empty stats', () => {
    ratingsApiService.getOverall.and.returnValue(
      throwError(() => ({ status: 500, message: 'Server error' })),
    );

    component.ionViewWillEnter();

    expect(component.errorMessage).toBe('No se pudieron cargar las estadísticas. Inténtalo de nuevo.');
    expect(component.summaryStats[0].value).toBe('--');
    expect(component.roleStats).toEqual([]);
    expect(component.recentMatches).toEqual([]);
  });

  it('leaves Perfil and Ranking only in the bottom navigation', () => {
    fixture.detectChanges();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.filter(button => button.textContent?.trim() === 'Perfil').length).toBe(1);
    expect(buttons.filter(button => button.textContent?.trim() === 'Ranking').length).toBe(1);
    expect(fixture.nativeElement.textContent).not.toContain('Ver ranking completo');
  });

  it('does not invent a zero versatility score if no rating exists for a completed match', () => {
    ratingsApiService.getOverall.and.returnValue(throwError(() => ({ status: 404 })));
    ratingsApiService.getByRole.and.returnValue(of([]));
    matchHistoryService.getPlayerHistory.and.returnValue(of([buildHistoryItem(1, 'PERDIDO', 0, 0, 'No')]));

    component.ionViewWillEnter();

    expect(component.summaryStats[0].value).toBe('--');
    expect(component.summaryStats[2].value).toBe('0%');
    expect(component.summaryStats[3].value).toBe(0);
    expect(component.insight).toContain('Versatilidad sin datos');
  });

  it('sorts equally dated matches by the same descending id as Ranking and limits only the preview', () => {
    const records = Array.from({ length: 7 }, (_, index) => ({
      ...buildHistoryItem(index + 1, 'EMPATADO', 1, 0, 'No'),
      scheduledAtEpoch: 1000,
    }));
    matchHistoryService.getPlayerHistory.and.returnValue(of(records));

    component.ionViewWillEnter();

    expect(component.recentMatches.map(match => match.id)).toEqual([7, 6, 5, 4, 3]);
    expect(component.summaryStats[3].value).toBe(7);
    expect(component.insight).toContain('0V 7E 0D');
  });

  it('keeps bottom nav badge from notification service', () => {
    const matchesItem = component.bottomNavItems.find((item) => item.id === 'matches');

    expect(matchesItem?.badgeCount).toBe(2);
  });
});

function buildHistoryItem(
  id: number,
  outcome: MatchHistoryViewItem['outcome'],
  goals: number,
  assists: number,
  mvpLabel: string,
): MatchHistoryViewItem {
  return {
    id,
    scheduledAtEpoch: new Date(`2026-05-0${id}T20:00:00`).getTime(),
    modality: 'CINCO_VS_CINCO',
    matchType: MatchType.FRIENDLY,
    typeLabel: 'Amistoso',
    status: 'FINALIZADO',
    displayStatusKey: 'FINISHED',
    played: outcome !== null,
    modalityLabel: '5 vs 5',
    dateLabel: `0${id}/05/2026`,
    statusLabel: 'Finalizado',
    outcome,
    teamLabel: 'Demo FC',
    positionLabel: 'Ataque',
    minutesPlayedLabel: '60',
    goals,
    assists,
    matchRatingLabel: '78.0',
    mvpLabel,
    scoreLabel: '3 - 2',
  };
}
