import { MatchConfirmationProgressComponent } from './match-confirmation-progress.component';
import { Match, MatchStatus } from '../../models/progressive-match.models';
describe('MatchConfirmationProgressComponent', () => {
  it('retains invitations before kickoff for the creator only', () => {
    const view = new MatchConfirmationProgressComponent();
    view.isCreator = true;
    view.match = {status: MatchStatus.CREATED} as Match;
    expect(view.showInvitationActions).toBeTrue();
    view.match = {status: MatchStatus.CONFIRMED} as Match;
    expect(view.showInvitationActions).toBeTrue();
    view.match = {status: MatchStatus.LIVE} as Match;
    expect(view.showInvitationActions).toBeFalse();
    view.match = {status: MatchStatus.CONFIRMED, startedAt: '2027-01-01T12:00:00Z'} as Match;
    expect(view.showInvitationActions).toBeFalse();
    view.match = {status: MatchStatus.CREATED} as Match;
    view.isCreator = false;
    expect(view.showInvitationActions).toBeFalse();
  });
  it('does not show invitation feedback on a finalized match', () => {
    const view = new MatchConfirmationProgressComponent();
    view.match = {status: MatchStatus.FINISHED} as Match;
    expect(view.statusMessage).toBe('Partido finalizado');
  });
});
