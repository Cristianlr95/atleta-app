import { of } from 'rxjs';
import { PlayerMatchHistoryItem } from '../../models/match.models';
import { MatchesHubPage } from './matches-hub.page';

describe('MatchesHubPage competitive level', () => {
  it('excludes missing OVR and includes a genuine zero in the confirmed squad average', async () => {
    const ratings = new Map<string, number | null>([['unrated', null], ['rated', 80], ['zero', 0]]);
    const page: MatchesHubPage = Object.assign(Object.create(MatchesHubPage.prototype), {
      playerOvrCache: new Map(),
      ratingsApiService: { getOverall: (uuid: string) => of({ hybridOVR: ratings.get(uuid) }) },
    });
    const item = {
      players: [...ratings.keys()].map(atletaUuid => ({ confirmado: true, player: { atletaUuid } })),
    } as PlayerMatchHistoryItem;

    expect(await page['resolveUpcomingLevelLabel'](item, true)).toBe('Nivel competitivo: 40');
  });
});
