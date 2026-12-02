import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController } from '@ionic/angular';
import { TeamPlayerDialogComponent } from './team-player-dialog.component';

describe('TeamPlayerDialogComponent', () => {
  let fixture: ComponentFixture<TeamPlayerDialogComponent>;
  let component: TeamPlayerDialogComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TeamPlayerDialogComponent],
      providers: [{ provide: AlertController, useValue: {} }],
    }).compileComponents();
    fixture = TestBed.createComponent(TeamPlayerDialogComponent);
    component = fixture.componentInstance;
    component.member = {
      playerUuid: 'qa', alias: 'Ana', rol: 'CAPITAN', primaryPositionId: null,
      primaryPositionName: null, pictureUrl: null, ovr: 0, roleStats: [],
      ratingUnavailable: false, matchesPlayed: null, teamGoals: 0,
    };
    component.roles = ['ATAQUE', 'DEFENSA'];
  });

  it('preserves zero, missing statistics and captain identity', () => {
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.player-dialog__ovr strong')?.textContent?.trim()).toBe('0');
    expect(root.querySelector('.captain-armband')?.getAttribute('aria-label')).toBe('Capitán del equipo');
    const stats = Array.from(root.querySelectorAll('.player-dialog__details dd')).map(e => e.textContent?.trim());
    expect(stats[3]).toBe('0');
    expect(stats[1]).toBe('Sin datos');
  });

  it('requests closure without owning modal state', () => {
    fixture.detectChanges();
    const emitted = spyOn(component.closeRequested, 'emit');
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('.player-dialog__close')?.click();
    expect(emitted).toHaveBeenCalledTimes(1);
  });
});
