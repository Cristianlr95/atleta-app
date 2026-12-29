import { MatchHeaderCardComponent } from './match-header-card.component';
import { Match, MatchStatus, MatchType } from '../../models/progressive-match.models';
describe('MatchHeaderCardComponent', () => {
  const header = new MatchHeaderCardComponent();
  const create = (status: MatchStatus, startedAt?: string) => ({
    status, startedAt, type: MatchType.FRIENDLY, scheduledAt: '2027-01-01T12:00:00Z',
    team: { id: 1, name: 'Local FC' }, awayTeamName: 'Visita FC', modality: 'CINCO_VS_CINCO',
  }) as Match;
  it('shows a countdown only before kickoff', () => {
    header.match = create(MatchStatus.CONFIRMED);
    expect(header.showCountdown).toBeTrue();
    for (const status of [MatchStatus.LIVE, MatchStatus.INVALID, MatchStatus.FINISHED]) {
      header.match = create(status);
      expect(header.showCountdown).toBeFalse();
    }
    header.match = create(MatchStatus.CONFIRMED, '2027-01-01T11:00:00Z');
    expect(header.showCountdown).toBeFalse();
  });
  it('shows team names from the supplied match, not invented opponents', () => {
    header.match = create(MatchStatus.LIVE);
    expect(header.homeLabel).toBe('Local FC');
    expect(header.homeKitLabel).toBe('Sin color registrado');
    expect(header.awayKitLabel).toBe('Sin color registrado');
    header.match.homeKitColor = 'Blanco';
    header.match.awayKitColor = 'Azul';
    expect(header.homeKitLabel).toBe('Blanco');
    expect(header.awayKitLabel).toBe('Azul');
    expect(header.awayLabel).toBe('Visita FC');
    header.match.awayTeamName = undefined;
    expect(header.awayLabel).toBe('Por definir');
  });
});
