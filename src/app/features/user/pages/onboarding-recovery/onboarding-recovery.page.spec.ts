import { AuthSessionInitializerService } from 'src/app/core/services/auth-session-initializer.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { AuthService } from 'src/app/features/auth/services/auth.service';
import { OnboardingRecoveryPage } from './onboarding-recovery.page';

describe('OnboardingRecoveryPage', () => {
  let fixture: ComponentFixture<OnboardingRecoveryPage>;
  let component: OnboardingRecoveryPage;
  let navigationService: jasmine.SpyObj<NavigationService>;

  const sessionInitializer = {
    recoveryReason: null as 'offline' | null,
    initSession: jasmine.createSpy('initSession'),
  };

  beforeEach(async () => {
    sessionInitializer.recoveryReason = null;
    sessionInitializer.initSession.calls.reset();
    navigationService = jasmine.createSpyObj<NavigationService>('NavigationService', [
      'safeNavigateByUrl',
      'goToLoginAfterLogout',
    ]);
    navigationService.safeNavigateByUrl.and.resolveTo(true);
    navigationService.goToLoginAfterLogout.and.resolveTo(true);

    await TestBed.configureTestingModule({
      imports: [OnboardingRecoveryPage],
      providers: [
        { provide: AuthSessionInitializerService, useValue: sessionInitializer },
        { provide: NavigationService, useValue: navigationService },
        { provide: AuthService, useValue: jasmine.createSpyObj<AuthService>('AuthService', ['logout']) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => ({ reason: 'offline', next: '/matches/42' })[key] ?? null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingRecoveryPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows the offline state and retries the original URL', async () => {
    expect(component.reason).toBe('offline');
    expect(fixture.nativeElement.textContent).toContain('No hay conexion');

    await component.onRetry();

    expect(navigationService.safeNavigateByUrl).toHaveBeenCalledOnceWith('/matches/42');
  });

  it('coalesces retry clicks and resumes the original destination after refresh', async () => {
    sessionInitializer.recoveryReason = 'offline';
    sessionInitializer.initSession.and.callFake(async () => {
      sessionInitializer.recoveryReason = null;
    });

    await Promise.all([component.onRetry(), component.onRetry()]);

    expect(sessionInitializer.initSession).toHaveBeenCalledTimes(1);
    expect(navigationService.safeNavigateByUrl).toHaveBeenCalledOnceWith('/matches/42');
  });

  it('does not redirect after the user leaves during refresh', async () => {
    sessionInitializer.recoveryReason = 'offline';
    sessionInitializer.initSession.and.callFake(async () => {
      sessionInitializer.recoveryReason = null;
    });

    const pending = component.onRetry();
    component.ionViewWillLeave();
    await pending;

    expect(navigationService.safeNavigateByUrl).not.toHaveBeenCalled();
  });
});
