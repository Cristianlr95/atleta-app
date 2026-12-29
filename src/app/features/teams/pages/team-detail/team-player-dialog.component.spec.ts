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
    const stats = new Map(Array.from(root.querySelectorAll('.player-dialog__details > div')).map(row => [row.querySelector('dt')?.textContent?.trim(), row.querySelector('dd')?.textContent?.trim()]));
    expect(stats.get('Goles con el equipo')).toBe('0');
    expect(stats.get('PJ totales')).toBe('Sin datos');
  });

  it('contains forward and backward Tab on the sole close control without consuming Escape', () => {
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const close = root.querySelector<HTMLButtonElement>('.player-dialog__close')!;
    close.focus();
    for (const shiftKey of [false, true]) {
      const tab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      close.dispatchEvent(tab);
      expect(tab.defaultPrevented).toBeTrue();
      expect(document.activeElement).toBe(close);
    }
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    close.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBeFalse();
  });

  it('wraps only at boundaries when additional real controls are present', () => {
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const close = root.querySelector<HTMLButtonElement>('.player-dialog__close')!;
    const extra = document.createElement('button');
    extra.textContent = 'Acción adicional';
    root.appendChild(extra);

    close.focus();
    const innerTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    close.dispatchEvent(innerTab);
    expect(innerTab.defaultPrevented).toBeFalse();

    extra.focus();
    const lastTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    extra.dispatchEvent(lastTab);
    expect(lastTab.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(close);

    const firstBackTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    close.dispatchEvent(firstBackTab);
    expect(firstBackTab.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(extra);
  });

  it('requests closure without owning modal state', () => {
    fixture.detectChanges();
    const emitted = spyOn(component.closeRequested, 'emit');
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('.player-dialog__close')?.click();
    expect(emitted).toHaveBeenCalledTimes(1);
  });
});
