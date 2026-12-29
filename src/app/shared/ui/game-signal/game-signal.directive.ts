import { Directive, ElementRef, Input, OnChanges, OnDestroy, inject } from '@angular/core';

/**
 * Small, compositor-only readout feedback. The canonical value is always
 * rendered by Angular; this directive never delays or increments the number.
 * Repeated refreshes of the same verified value do not restart the feedback.
 */
@Directive({
  selector: '[appGameSignal]',
  standalone: true,
})
export class GameSignalDirective implements OnChanges, OnDestroy {
  @Input('appGameSignal') signalValue: number | string | null | undefined = null;
  @Input() gameSignalKind: 'metric' | 'award' = 'metric';

  private readonly host = inject(ElementRef<HTMLElement>).nativeElement;
  private lastVerifiedValue: number | string | undefined;
  private animation?: Animation;
  private media?: MediaQueryList;

  ngOnChanges(): void {
    const value = this.signalValue;
    if (value === null || value === undefined ||
        (typeof value === 'number' && !Number.isFinite(value)) ||
        (typeof value === 'string' && !value.trim())) {
      this.stop();
      return;
    }
    if (this.lastVerifiedValue === value) return;
    const first = this.lastVerifiedValue === undefined;
    this.lastVerifiedValue = value;
    this.stop();

    const window = this.host.ownerDocument.defaultView;
    if (!window || typeof this.host.animate !== 'function' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) return;

    const isAward = this.gameSignalKind === 'award';
    const frames: Keyframe[] = isAward
      ? [
          { transform: 'scale(.97)' },
          { transform: 'scale(1.035)', offset: .54 },
          { transform: 'scale(1)' },
        ]
      : first
        ? [{ transform: 'scale(.98)' }, { transform: 'scale(1)' }]
        : [{ transform: 'scale(1)' }, { transform: 'scale(1.045)', offset: .45 }, { transform: 'scale(1)' }];

    const animation: Animation = this.host.animate(frames, {
      duration: isAward ? 360 : 220,
      easing: 'cubic-bezier(.16, 1, .3, 1)',
      iterations: 1,
    });
    this.animation = animation;
    this.media = media;
    media.addEventListener?.('change', this.onMotionPreferenceChange);
    animation.onfinish = () => { if (this.animation === animation) this.stop(); };
  }

  ngOnDestroy(): void { this.stop(); }

  private readonly onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    if (event.matches) this.stop();
  };

  private stop(): void {
    this.media?.removeEventListener?.('change', this.onMotionPreferenceChange);
    this.media = undefined;
    if (this.animation) {
      this.animation.onfinish = null;
      this.animation.cancel();
      this.animation = undefined;
    }
  }
}
