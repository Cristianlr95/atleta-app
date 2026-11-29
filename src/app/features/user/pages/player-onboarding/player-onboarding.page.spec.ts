import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { PlayerOnboardingService } from '../../services/player-onboarding.service';
import { UserApiService } from '../../services/user-api.service';
import { PlayerOnboardingPage } from './player-onboarding.page';

describe('PlayerOnboardingPage', () => {
  let component: PlayerOnboardingPage;
  let fixture: ComponentFixture<PlayerOnboardingPage>;
  let onboardingService: jasmine.SpyObj<PlayerOnboardingService>;

  beforeEach(async () => {
    onboardingService = jasmine.createSpyObj<PlayerOnboardingService>('PlayerOnboardingService', [
      'completeOnboarding',
    ]);
    onboardingService.completeOnboarding.and.returnValue(of(void 0));

    await TestBed.configureTestingModule({
      imports: [PlayerOnboardingPage],
      providers: [
        {
          provide: AuthSessionService,
          useValue: {
            currentSession: {
              user: {
                atletaUuid: 'uuid-test',
              },
            },
          },
        },
        {
          provide: UserApiService,
          useValue: {
            getPositions: () => of([{ id: 1, nombre: 'Delantero' }]),
          },
        },
        {
          provide: PlayerOnboardingService,
          useValue: onboardingService,
        },
        {
          provide: Router,
          useValue: {
            navigate: () => Promise.resolve(true),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: () => null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlayerOnboardingPage);
    component = fixture.componentInstance;
    component.ionViewWillEnter();
    fixture.detectChanges();
  });

  it('goes home after saving the competitive profile', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.onboardingForm.controls.alias.setValue('Atleta');
    component.onPositionsSelected(['1', '2', '3']);
    component.onFinishSetup();
    expect(onboardingService.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(navigate.calls.mostRecent()?.args[0]).toEqual(['/home']);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should include DT option when API does not return it', () => {
    const labels = component.positionOptions.map((option) => option.label);
    expect(labels).toContain('DT');
  });

  it('asocia el error de alias al campo', () => {
    component.onboardingForm.controls.alias.setValue('   ');
    component.onboardingForm.controls.alias.markAsTouched();
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#player-alias');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('alias-error');
    expect(fixture.nativeElement.querySelector('#alias-error')?.textContent).toContain('alias');
  });
  it('rechaza alias que solo contienen espacios', () => {
    component.onboardingForm.controls.alias.setValue('   ');
    component.onPositionsSelected(['1', '2', '3']);
    component.onFinishSetup();
    expect(component.onboardingForm.controls.alias.invalid).toBeTrue();
    expect(onboardingService.completeOnboarding).not.toHaveBeenCalled();
  });
  it('should not ask for genero during onboarding', () => {
    expect(component.onboardingForm.contains('genero')).toBeFalse();
  });

  it('should reveal validation guidance only after an invalid submit attempt', () => {
    expect(component.attemptedSubmit).toBeFalse();

    component.onFinishSetup();

    expect(component.attemptedSubmit).toBeTrue();
    expect(onboardingService.completeOnboarding).not.toHaveBeenCalled();
  });
});
