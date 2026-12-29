import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { provideAppConfigMock, provideHttpTesting } from 'src/test/testbed-providers';
import { MatchesApiService } from '../../services/matches-api.service';
import { MatchClosePage } from './match-close.page';
import { MatchClosePreviewResponse, MatchPlayerSummary, MatchResponse } from '../../models/match.models';

describe('MatchClosePage roster', () => {
  it('includes the confirmed captain once and excludes withdrawn players', () => {
    const captain = { id: 1, confirmado: true, player: { atletaUuid: 'captain', alias: 'Capitan' }, team: { id: 7 } } as MatchPlayerSummary;
    const visitor = { id: 2, confirmado: true, teamSide: 'VISITA', player: { atletaUuid: 'visitor', alias: 'Visita' }, team: { id: 7 } } as MatchPlayerSummary;
    const withdrawn = { ...visitor, id: 3, confirmado: false, player: { atletaUuid: 'withdrawn' } } as MatchPlayerSummary;
    const context = { matchResponse: () => ({ matchTeams: [{ esLocal: true, team: { id: 7 } }] } as MatchResponse) } as unknown as MatchClosePage;
    const result = MatchClosePage.prototype['buildPlayers'].call(context, [captain, captain, visitor, withdrawn]);
    expect(result.map(player => player.userId)).toEqual(['captain', 'visitor']);
    expect(result.map(player => player.teamLabel)).toEqual(['LOCAL', 'VISITA']);
  });
});

describe('MatchClosePage XP preview', () => {
  let page: MatchClosePage;
  let api: jasmine.SpyObj<MatchesApiService>;

  beforeEach(() => {
    api = jasmine.createSpyObj('MatchesApiService', ['getClosePreview']);
    TestBed.configureTestingModule({
      imports: [MatchClosePage],
      providers: [
        provideAppConfigMock(),
        ...provideHttpTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {} },
        { provide: MatchesApiService, useValue: api },
      ],
    });
    page = TestBed.createComponent(MatchClosePage).componentInstance;
    page.players.set([
      { userId: 'one', name: 'Uno', teamLabel: 'LOCAL', position: 'Defensa' },
      { userId: 'two', name: 'Dos', teamLabel: 'VISITA', position: 'Arquero' },
    ]);
  });

  it('preserves a server estimate of zero and leaves missing players unavailable', () => {
    expect(page.xpRewards().map(row => row.xp)).toEqual([null, null]);
    page.closePreview.set({
      players: [{ playerUuid: 'one', estimatedXp: 0, currentHybridOvr: 72 }],
    } as MatchClosePreviewResponse);
    expect(page.xpRewards().map(row => row.xp)).toEqual([0, null]);
    expect(page.xpRewards()[0].currentOvr).toBe(72);
  });

  it('keeps the club result review on the close page until both captains agree', () => {
    page.matchResponse.set({ id: 1, clubChallengeStatus: 'ACCEPTED', homeResultConfirmed: false, awayResultConfirmed: true, events: [] } as unknown as MatchResponse);
    page.canManageClub.set(true);
    page.clubPhase.set('validate');
    expect(page.bothClubResultsConfirmed()).toBeFalse();
    expect(page.clubPhase()).toBe('validate');
    page.onEditClubScore();
    expect(page.clubPhase()).toBe('edit');
    expect(page.step()).toBe(1);
  });

  it('never considers an outstanding event or new draft goals an agreed result', () => {
    page.matchResponse.set({ id: 1, clubChallengeStatus: 'ACCEPTED', homeResultConfirmed: true, awayResultConfirmed: true, events: [{ confirmedByLocal: true, confirmedByVisitante: false }] } as unknown as MatchResponse);
    expect(page.bothClubResultsConfirmed()).toBeFalse();
    page.matchResponse.set({ id: 1, clubChallengeStatus: 'ACCEPTED', homeResultConfirmed: true, awayResultConfirmed: true, events: [] } as unknown as MatchResponse);
    expect(page.bothClubResultsConfirmed()).toBeTrue();
    page.goalCounts.set({ one: 1 });
    expect(page.hasDraftGoals()).toBeTrue();
  });
  it('presents a verified final score without treating the estimate as awarded XP', () => {
    page.closePreview.set({players:[{playerUuid:'one',estimatedXp:17}]} as MatchClosePreviewResponse);
    page['acceptFinalizedMatch']({id:1, estado:'FINALIZADO', validationStatus:'VALID', finalScoreLocal:3, finalScoreAway:2} as unknown as MatchResponse);
    expect(page.closedSuccess()).toBeTrue();
    expect(page.rewardConfirmed()).toBeTrue();
    expect(page.homeScore()).toBe(3);
    expect(page.awayScore()).toBe(2);
  });

  it('does not claim validated rewards from an absent validation status', () => {
    page['acceptFinalizedMatch']({id:1, estado:'FINALIZADO'} as MatchResponse);
    expect(page.closedSuccess()).toBeTrue();
    expect(page.rewardConfirmed()).toBeFalse();
  });

  it('ignores an estimate from a previous visit to the preview step', async () => {
    const older = new Subject<MatchClosePreviewResponse>();
    const latest = new Subject<MatchClosePreviewResponse>();
    api.getClosePreview.and.returnValues(older, latest);
    page.matchResponse.set({ id: 1 } as MatchResponse);
    page.step.set(2);
    page.onNextStep();
    page.onBackStep();
    page.onNextStep();
    latest.next({ players: [{ playerUuid: 'one', estimatedXp: 5 }] } as MatchClosePreviewResponse);
    older.next({ players: [{ playerUuid: 'one', estimatedXp: 20 }] } as MatchClosePreviewResponse);
    await Promise.resolve();
    expect(page.xpRewards()[0].xp).toBe(5);
  });
});
