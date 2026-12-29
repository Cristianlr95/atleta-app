import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameSignalDirective } from './game-signal.directive';

@Component({
  standalone: true,
  imports: [GameSignalDirective],
  template: '<strong [appGameSignal]="value">{{ value }}</strong>',
})
class HostComponent {
  value: number | string | null = null;
}

describe('GameSignalDirective', () => {
  function setup(reduced: boolean) {
    const media = {
      matches: reduced,
      addEventListener: jasmine.createSpy('add'),
      removeEventListener: jasmine.createSpy('remove'),
    } as unknown as MediaQueryList;
    spyOn(window, 'matchMedia').and.returnValue(media);
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement.querySelector('strong') as HTMLElement;
    const animation = { onfinish: null, cancel: jasmine.createSpy('cancel') } as unknown as Animation;
    const animate = spyOn(element, 'animate').and.returnValue(animation);
    return { fixture, element, media, animate, animation };
  }

  it('ignores unknown and repeated values and animates only verified changes', () => {
    const { fixture, element, animate, animation } = setup(false);
    const set = (value: number | null) => {
      fixture.componentInstance.value = value;
      fixture.detectChanges();
    };
    expect(animate).not.toHaveBeenCalled();
    set(0);
    expect(element.textContent).toBe('0');
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ iterations: 1, duration: 220 }));
    set(0);
    expect(animate).toHaveBeenCalledTimes(1);
    set(null);
    expect(animation.cancel).toHaveBeenCalledTimes(1);
    set(0);
    expect(animate).toHaveBeenCalledTimes(1);
    set(94);
    expect(element.textContent).toBe('94');
    expect(animate).toHaveBeenCalledTimes(2);
    fixture.destroy();
    expect(animation.cancel).toHaveBeenCalledTimes(2);
  });

  it('renders current data immediately and does not animate with reduced motion', () => {
    const { fixture, element, animate } = setup(true);
    fixture.componentInstance.value = 89;
    fixture.detectChanges();
    expect(element.textContent).toBe('89');
    expect(animate).not.toHaveBeenCalled();
  });
});
