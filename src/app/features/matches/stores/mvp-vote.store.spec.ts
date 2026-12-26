import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MvpVoteStore } from './mvp-vote.store';
import { MatchService } from '../services/match.service';
import { MatchesApiService } from '../services/matches-api.service';

describe('MVP vote privacy and progress', () => {
  it('uses aggregate count and does not retain partial rankings from a legacy API', async () => {
    const api = jasmine.createSpyObj('MatchesApiService', ['getMatchMvp']);
    api.getMatchMvp.and.returnValues(
      of({ matchId: 1, open: true, candidates: [], totalRecordedVotes: 2, tally: [] }),
      of({ matchId: 1, open: true, candidates: [], tally: [{ userId: 'a', alias: 'A', votes: 3 }] }),
      of({ matchId: 1, open: false, candidates: [], totalRecordedVotes: 5, tally: [{ userId: 'a', alias: 'A', votes: 5 }] }),
    );
    TestBed.configureTestingModule({ providers: [
      { provide: MatchService, useValue: { ensureMatchLoaded: async () => ({ id: 'match-1', backendMatchId: 1 }) } },
      { provide: MatchesApiService, useValue: api },
    ] });
    const store = TestBed.inject(MvpVoteStore);
    const first = await store.load('1');
    expect(first?.totalRecordedVotes).toBe(2);
    expect(first?.tally).toEqual([]);
    const legacy = await store.refresh('1', true);
    expect(legacy?.totalRecordedVotes).toBe(3);
    expect(legacy?.tally).toEqual([]);
    const closed = await store.refresh('1', true);
    expect(closed?.totalRecordedVotes).toBe(5);
    expect(closed?.tally.length).toBe(1);
  });
});
