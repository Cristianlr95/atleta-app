import { routes } from './app.routes';

describe('app routes', () => {
  it('exposes social as a guarded page instead of redirecting to matches', () => {
    const route = routes.find((item) => item.path === 'social');

    expect(route).toBeDefined();
    expect(route?.redirectTo).toBeUndefined();
    expect(route?.loadComponent).toBeDefined();
    expect(route?.canActivate?.length).toBeGreaterThan(0);
  });

  it('opens legacy invitations in the social matches tab', () => {
    const route = routes.find((item) => item.path === 'invitations');

    expect(route).toBeDefined();
    expect(route?.redirectTo).toBeUndefined();
    expect(route?.loadComponent).toBeDefined();
    expect(route?.data?.['defaultSocialTab']).toBe('matches');
  });

  it('keeps matches history as a guarded compatibility route into the hub history tab', () => {
    const route = routes.find((item) => item.path === 'matches/history');

    expect(route).toBeDefined();
    expect(route?.redirectTo).toBeUndefined();
    expect(route?.loadComponent).toBeDefined();
    expect(route?.data?.['defaultMatchesTab']).toBe('history');
    expect(route?.canActivate?.length).toBeGreaterThan(0);
  });

  it('exposes guarded direct team creation', () => {
    const route = routes.find(item => item.path === 'sessions/create/team');
    expect(route?.data?.['createTeamDirectly']).toBeTrue();
    expect(route?.canActivate?.length).toBe(2);
    expect(route?.loadComponent).toBeDefined();
  });

  it('exposes guarded player and team detail routes', () => {
    for (const path of ['players/:uuid', 'teams/:id']) {
      const route = routes.find((item) => item.path === path);
      expect(route?.loadComponent).toBeDefined();
      expect(route?.canActivate?.length).toBe(2);
    }
  });
});
