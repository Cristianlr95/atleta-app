import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { RatingsApiService } from './ratings-api.service';
import { LeaderboardService } from './leaderboard.service';

describe('LeaderboardService', () => {
  let service: LeaderboardService;
  let teamApiService: jasmine.SpyObj<TeamApiService>;
  let ratingsApiService: jasmine.SpyObj<RatingsApiService>;

  beforeEach(() => {
    teamApiService = jasmine.createSpyObj<TeamApiService>('TeamApiService', ['getLeaderboard']);
    ratingsApiService = jasmine.createSpyObj<RatingsApiService>('RatingsApiService', [
      'getLeaderboardOverall', 'getLeaderboardByRole', 'getOverall', 'getLeaderboardSnapshot',
    ]);
    TestBed.configureTestingModule({ providers: [
      LeaderboardService,
      { provide: TeamApiService, useValue: teamApiService },
      { provide: RatingsApiService, useValue: ratingsApiService },
    ] });
    service = TestBed.inject(LeaderboardService);
  });

  it('uses the authorized aggregate endpoint without per-player OVR requests', () => {
    teamApiService.getLeaderboard.and.returnValue(of([
      { rank: 1, playerProfileId: 'alpha', alias: 'Alpha', score: 82.5, matchesPlayed: 9, rated: true },
      { rank: 2, playerProfileId: 'beta', alias: 'Beta', score: null, matchesPlayed: 0, rated: false },
    ]));

    service.getTeamOverallLeaderboard(77).subscribe((rows) => expect(rows).toEqual([
      { rank: 1, playerProfileId: 'alpha', alias: 'Alpha', scoreText: '82.5 OVR', metaText: '9 partidos', matchesPlayed: 9 },
      { rank: 2, playerProfileId: 'beta', alias: 'Beta', scoreText: 'Sin rating', metaText: 'Aun sin partidos puntuados', matchesPlayed: 0 },
    ]));

    expect(teamApiService.getLeaderboard).toHaveBeenCalledOnceWith(77);
    expect(ratingsApiService.getOverall).not.toHaveBeenCalled();
  });

  it('keeps backend tie ranks instead of recalculating them', () => {
    teamApiService.getLeaderboard.and.returnValue(of([
      { rank: 1, playerProfileId: 'alpha', alias: 'Alpha', score: 80, matchesPlayed: 3, rated: true },
      { rank: 1, playerProfileId: 'beta', alias: 'Beta', score: 80, matchesPlayed: 4, rated: true },
    ]));

    service.getTeamOverallLeaderboard(77).subscribe((rows) =>
      expect(rows.map((row) => row.rank)).toEqual([1, 1]));
  });

  it('keeps the complete platform snapshot and does not invent a position from a legacy array', () => {
    const entries = [{ playerProfileId: 'a', alias: 'Ana', score: 80 }];
    const position = { rank: 220, totalEligible: 240, score: 62, unrankedReason: null };
    ratingsApiService.getLeaderboardSnapshot.and.returnValues(of({ entries, position }), of(entries));
    service.getPlatformSnapshot().subscribe(snapshot => {
      expect(snapshot.rows[0].rank).toBe(1);
      expect(snapshot.position).toEqual(position);
    });
    service.getPlatformSnapshot('ATAQUE').subscribe(snapshot => expect(snapshot.position).toBeNull());
    expect(ratingsApiService.getLeaderboardSnapshot).toHaveBeenCalledWith('ATAQUE');
  });

  it('uses server tie rank and eligible total, excludes unrated and outsiders', () => {
    teamApiService.getLeaderboard.and.returnValue(of([
      { rank: 1, playerProfileId: 'alpha', alias: 'Alpha', score: 80, matchesPlayed: 3, rated: true },
      { rank: 1, playerProfileId: 'beta', alias: 'Beta', score: 80, matchesPlayed: 4, rated: true },
      { rank: 3, playerProfileId: 'gamma', alias: 'Gamma', score: null, matchesPlayed: 0, rated: false },
    ]));
    service.getTeamSnapshot(77, 'beta').subscribe(snapshot => {
      expect(snapshot.position).toEqual({ rank: 1, totalEligible: 2, score: 80, unrankedReason: null });
      expect(snapshot.rows[2].rated).toBeFalse();
    });
    service.getTeamSnapshot(77, 'gamma').subscribe(snapshot => expect(snapshot.position?.rank).toBeNull());
    service.getTeamSnapshot(77, 'outsider').subscribe(snapshot => expect(snapshot.position?.rank).toBeNull());
  });

  it('keeps career, position and team goals from the respective endpoints', () => {
    ratingsApiService.getLeaderboardByRole.and.returnValue(of([
      { playerProfileId: 'a', alias: 'Ana', score: 80, goalsScored: 5, goalsForRole: 0, mvpCount: 2, mvpForRole: 1, recentResults: ['VICTORIA', 'EMPATE', 'DERROTA'], resultsForRole: ['EMPATE'] },
    ]));
    service.getRoleLeaderboard('ATAQUE').subscribe(rows => {
      expect(rows[0].goalsScored).toBe(5);
      expect(rows[0].goalsForRole).toBe(0);
      expect(rows[0].mvpCount).toBe(2);
      expect(rows[0].mvpForRole).toBe(1);
      expect(rows[0].recentResults).toEqual(['G', 'E', 'P']);
      expect(rows[0].resultsForRole).toEqual(['E']);
    });
    teamApiService.getLeaderboard.and.returnValue(of([
      { rank: 1, playerProfileId: 'a', alias: 'Ana', score: 80, matchesPlayed: 2, rated: true, goalsScored: 2 },
    ]));
    service.getTeamOverallLeaderboard(77).subscribe(rows => expect(rows[0].goalsScored).toBe(2));
  });
});
