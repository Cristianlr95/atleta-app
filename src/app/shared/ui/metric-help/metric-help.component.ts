import { Component, Input, signal } from '@angular/core';

@Component({
  selector: 'app-metric-help',
  standalone: true,
  template: `
    <button type="button" class="info-button" [attr.aria-label]="'Información: ' + label"
      [attr.aria-expanded]="opened()" (click)="opened.update(flip)"><span aria-hidden="true">i</span><span class="info-label">{{ label }}</span></button>
    @if (opened()) { <p class="info-copy" role="status">{{ explanation }}</p> }
  `,
  styles: [`
    :host { display: block; }
    .info-button { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; background: transparent; color: var(--tactical-visit); font-size: .875rem; font-weight: 600; border: 0; padding: 4px 4px 4px 0; cursor: pointer; text-align: left; }
    .info-button > span:first-child { display: grid; place-items: center; width: 20px; height: 20px; border: 1px solid currentColor; border-radius: 50%; font-family: system-ui; font-size: 14px; flex-shrink: 0; }
    .info-button:focus-visible { outline: 2px solid white; outline-offset: 3px; }
    .info-copy { border-left: 2px solid var(--tactical-visit); padding: 8px 10px; margin: 0 0 8px; font-size: .875rem; line-height: 1.4; color: var(--text-primary); background: #0c2530; overflow-wrap: anywhere; }
  `],
})
export class MetricHelpComponent {
  @Input({ required: true }) label!: string;
  @Input({ required: true }) explanation!: string;
  readonly opened = signal(false);
  readonly flip = (value: boolean) => !value;
}
