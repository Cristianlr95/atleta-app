import { ActivatedRouteSnapshot, Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { onboardingCompletedGuard, onboardingPendingGuard } from './core/guards/onboarding.guard';
import { LoginPage } from './features/auth/pages/login/login.page';
import type { TeamDetailPage } from './features/teams/pages/team-detail/team-detail.page';

const matchDetail = (route: ActivatedRouteSnapshot) => ['/matches', route.paramMap.get('id')!];

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    component: LoginPage,
  },
  {
    path: 'register',
    data: { backFallback: '/login' },
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/pages/register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'password-reset',
    data: { backFallback: '/login' },
    loadComponent: () =>
      import('./features/auth/pages/password-reset/password-reset.page').then((m) => m.PasswordResetPage),
  },
  {
    path: 'home',
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/dashboard/pages/home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'player/profile',
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/user/pages/player-profile/player-profile.page').then(
        (m) => m.PlayerProfilePage,
      ),
  },
  {
    path: 'players/:uuid',
    data: { backFallback: '/player/profile' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/user/pages/public-player-detail/public-player-detail.page').then(
        (m) => m.PublicPlayerDetailPage,
      ),
  },
  {
    path: 'teams/:id',
    data: { backFallback: '/player/profile' },
    canActivate: [authGuard, onboardingCompletedGuard],
    canDeactivate: [(page: TeamDetailPage | null) => page?.canDeactivate() ?? true],
    loadComponent: () =>
      import('./features/teams/pages/team-detail/team-detail.page').then(
        (m) => m.TeamDetailPage,
      ),
  },
  {
    path: 'player/onboarding',
    canActivate: [authGuard, onboardingPendingGuard],
    loadComponent: () =>
      import('./features/user/pages/player-onboarding/player-onboarding.page').then(
        (m) => m.PlayerOnboardingPage,
      ),
  },
  {
    path: 'player/onboarding-status',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/user/pages/onboarding-recovery/onboarding-recovery.page').then(
        (m) => m.OnboardingRecoveryPage,
      ),
  },
  {
    path: 'sessions/create/team',
    data: { backFallback: '/home', createTeamDirectly: true },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/sessions/pages/create-session/create-session.page').then(
        (m) => m.CreateSessionPage,
      ),
  },
  {
    path: 'sessions/create',
    data: { backFallback: '/home' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/sessions/pages/create-session/create-session.page').then(
        (m) => m.CreateSessionPage,
      ),
  },
  {
    path: 'matches/history',
    canActivate: [authGuard, onboardingCompletedGuard],
    data: { defaultMatchesTab: 'history' },
    loadComponent: () =>
      import('./features/matches/pages/matches-hub/matches-hub.page').then(
        (m) => m.MatchesHubPage,
      ),
  },
  {
    path: 'player/settings',
    data: { backFallback: '/player/profile' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/user/pages/player-settings/player-settings.page').then(
        (m) => m.PlayerSettingsPage,
      ),
  },
  {
    path: 'matches',
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/matches-hub/matches-hub.page').then(
        (m) => m.MatchesHubPage,
      ),
  },
  {
    path: 'matches/create',
    data: { backFallback: '/matches' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/matches-create/matches-create.page').then(
        (m) => m.MatchesCreatePage,
      ),
  },
  {
    path: 'matches/venues/new',
    data: { backFallback: '/matches/create' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/venue-create/venue-create.page').then(
        (m) => m.VenueCreatePage,
      ),
  },
  {
    path: 'matches/:id/mvp-vote',
    data: { backFallback: matchDetail },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/match-mvp-vote/match-mvp-vote.page').then(
        (m) => m.MatchMvpVotePage,
      ),
  },
  {
    path: 'matches/:id/close',
    data: { backFallback: matchDetail },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/match-close/match-close.page').then(
        (m) => m.MatchClosePage,
      ),
  },
  {
    path: 'matches/:id',
    data: { backFallback: '/matches' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/matches/pages/match-detail/match-detail.page').then(
        (m) => m.MatchDetailPage,
      ),
  },
  {
    path: 'invitations',
    canActivate: [authGuard, onboardingCompletedGuard],
    data: { defaultSocialTab: 'matches', backFallback: '/matches' },
    loadComponent: () =>
      import('./features/social/pages/social.page').then(
        (m) => m.SocialPage,
      ),
  },
  {
    path: 'leaderboard',
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/ratings/pages/leaderboard/leaderboard.page').then(
        (m) => m.LeaderboardPage,
      ),
  },
  {
    path: 'ranking',
    redirectTo: 'leaderboard',
    pathMatch: 'full',
  },
  {
    path: 'stats',
    data: { backFallback: '/player/profile' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/social/pages/stats/stats.page').then(
        (m) => m.StatsPage,
      ),
  },
  {
    path: 'social',
    data: { backFallback: '/matches' },
    canActivate: [authGuard, onboardingCompletedGuard],
    loadComponent: () =>
      import('./features/social/pages/social.page').then(
        (m) => m.SocialPage,
      ),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
