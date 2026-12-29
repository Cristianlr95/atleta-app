import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { TeamApiService } from 'src/app/features/teams/services/team-api.service';
import { MatchService } from '../../services/match.service';
import { NotificationBadgeService } from '../../services/notification-badge.service';
import { MatchType } from '../../models/progressive-match.models';
import { SocialApiService } from '../../../social/services/social-api.service';
import { MatchesCreatePage } from './matches-create.page';

describe('MatchesCreatePage convocatoria', () => {
  let page: MatchesCreatePage;
  let matchService: jasmine.SpyObj<MatchService>;
  let navigation: jasmine.SpyObj<NavigationService>;

  beforeEach(() => {
    matchService = jasmine.createSpyObj('MatchService', ['createDraft', 'sendInvitations']);
    navigation = jasmine.createSpyObj<NavigationService>('NavigationService', ['safeNavigate', 'goBack', 'goToMainBottomSection']);
    navigation.safeNavigate.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthSessionService, useValue: { currentSession: { user: { atletaUuid: 'captain' } } } },
        { provide: TeamApiService, useValue: { getById: (id: number) => of({ id, nombre: 'Rival QA' }), getActiveMembers: () => of([
          { playerUuid: 'captain', alias: 'Capitán' },
          { playerUuid: 'player-1', alias: 'Ana' },
        ]) } },
        { provide: MatchService, useValue: matchService },
        { provide: SocialApiService, useValue: { getFriendships: () => of([]) } },
        { provide: NavigationService, useValue: navigation },
        { provide: AppToastService, useValue: { success: () => {}, info: () => {} } },
        { provide: ErrorMapperService, useValue: {} },
        { provide: Router, useValue: { navigate: async () => true } },
        { provide: NotificationBadgeService, useValue: {} },
      ],
    });
    page = TestBed.runInInjectionContext(() => new MatchesCreatePage());
  });

  it('counts the creator once and removes duplicate invitees', () => {
    page.onSelectionChange(['captain', 'player-1', 'player-1']);
    expect(page.selectedPlayerIds()).toEqual(['player-1']);
    expect(page.totalInvitedWithCreator()).toBe(2);
    page.onSelectionChange([]);
    expect(page.totalInvitedWithCreator()).toBe(1);
  });

  it('opens the team creation flow when no team is available yet', () => {
    page.onCreateTeamForMatch();
    expect(navigation.safeNavigate).toHaveBeenCalledWith(['/sessions/create']);
  });

  for (const minimum of [10, 12, 14]) {
    it(`allows progressive convocation before reaching the minimum of ${minimum}`, () => {
      page.step.set(2);
      page.schedule.update(value => ({ ...value, minRequired: minimum }));
      const others = Array.from({ length: minimum - 2 }, (_, index) => `player-${index}`);
      page.onSelectionChange(['captain', ...others]);
      expect(page.canContinue()).toBeTrue();
      expect(page.viabilityLabel()).toContain('Faltan 1');
      page.onSelectionChange(['captain', ...others, 'last-player']);
      expect(page.canContinue()).toBeTrue();
      expect(page.totalInvitedWithCreator()).toBe(minimum);
    });
  }

  it('requires a distinct verified rival for an external match and keeps the internal mode unchanged', async () => {
    page.schedule.update(value => ({ ...value, teamId: 1, scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
      location: 'Cancha', venue: { id: 1, name: 'Cancha', address: 'QA' } }));
    page.selectedMatchType.set(MatchType.FRIENDLY);
    expect(page.canContinue()).toBeFalse();
    page.onRivalCodeChange('1');
    await page.findRival();
    expect(page.rivalError()).toBeTruthy();
    page.onRivalCodeChange('2');
    await page.findRival();
    expect(page.rival()?.id).toBe(2);
    expect(page.canContinue()).toBeTrue();
    page.onRivalCodeChange('');
    expect(page.canContinue()).toBeFalse();
    page.selectedMatchType.set(MatchType.INTERNAL);
    expect(page.canContinue()).toBeTrue();
  });

  it('does not offer the creator as an invitation recipient', async () => {
    page.schedule.update(value => ({ ...value, teamId: 1 }));
    await page.onRetryLoadPlayers();
    await Promise.resolve();
    expect(page.teamPlayers().map(player => player.uuid)).toEqual(['player-1']);
    expect(page.creatorPlayer()?.uuid).toBe('captain');
  });

  it('does not invent ratings for null or absent ratings and preserves numeric ratings', async () => {
    const member = { rol: 'JUGADOR' as const, primaryPositionId: null, primaryPositionName: null };
    spyOn(TestBed.inject(TeamApiService), 'getActiveMembers').and.returnValue(of([
      { ...member, playerUuid: 'unrated', alias: 'Sin valoración', ovr: null },
      { ...member, playerUuid: 'absent', alias: 'Sin dato' },
      { ...member, playerUuid: 'zero', alias: 'Cero', ovr: 0 },
      { ...member, playerUuid: 'rated', alias: 'Valorado', ovr: 74.6 },
    ]));
    page.schedule.update(value => ({ ...value, teamId: 1 }));
    await page.onRetryLoadPlayers();
    expect(page.teamPlayers().map(player => player.ovr)).toEqual([undefined, undefined, 0, 74.6]);
    expect(page.teamPlayers().map(player => player.ovrEstimated)).toEqual([true, true, false, false]);
  });

  it('sends exactly the unique invitees shown by the selection', async () => {
    page.teams.set([{ id: 1, nombre: 'Equipo' }]);
    page.schedule.update(value => ({ ...value, teamId: 1 }));
    page.selectedMatchType.set(MatchType.INTERNAL);
    page.rotativeGoalkeeper.set(true);
    page.teamPlayers.set([
      { uuid: 'captain', name: 'Capitán', position: 'Defensa', role: 'CAPITAN' },
      { uuid: 'player-1', name: 'Ana', position: 'Defensa', role: 'JUGADOR' },
    ]);
    page.onSelectionChange(['captain', 'player-1', 'player-1']);
    matchService.createDraft.and.returnValue({ id: 'draft' } as never);
    matchService.sendInvitations.and.resolveTo({ id: 'draft', backendMatchId: 4 } as never);
    await Promise.all([page.onSendInvitations(), page.onSendInvitations()]);
    expect(matchService.createDraft).toHaveBeenCalledOnceWith(jasmine.objectContaining({ rotativeGoalkeeper: true }));
    expect(matchService.sendInvitations).toHaveBeenCalledOnceWith('draft', [page.teamPlayers()[1]]);
    expect(page.selectedPlayerIds().length).toBe(1);
  });
});
