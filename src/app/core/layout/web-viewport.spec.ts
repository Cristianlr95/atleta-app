import { bindWebViewport } from './web-viewport';

describe('bindWebViewport', () => {
  it('tracks unzoomed viewport resizing and preserves the layout when zoomed', () => {
    const root = document.createElement('html');
    const viewport = Object.assign(new EventTarget(), { height: 720, scale: 1 });
    const win = Object.assign(new EventTarget(), { visualViewport: viewport }) as unknown as Window;
    const dispose = bindWebViewport(win, root);
    const height = () => root.style.getPropertyValue('--atleta-web-viewport-height');
    expect(root.classList.contains('atleta-web-viewport')).toBeTrue();
    expect(height()).toBe('720px');
    viewport.height = 650;
    viewport.dispatchEvent(new Event('resize'));
    expect(height()).toBe('650px');
    viewport.scale = 2;
    viewport.height = 325;
    viewport.dispatchEvent(new Event('resize'));
    expect(height()).toBe('650px');
    viewport.scale = 1;
    viewport.height = 760;
    win.dispatchEvent(new Event('resize'));
    expect(height()).toBe('760px');
    dispose();
    expect(height()).toBe('');
    expect(root.classList.contains('atleta-web-viewport')).toBeFalse();
    viewport.dispatchEvent(new Event('resize'));
    expect(height()).toBe('');
  });

  it('keeps CSS fallback when the visual viewport API is unavailable', () => {
    const root = document.createElement('html');
    const win = new EventTarget() as unknown as Window;
    const dispose = bindWebViewport(win, root);
    expect(root.classList.contains('atleta-web-viewport')).toBeTrue();
    expect(root.style.getPropertyValue('--atleta-web-viewport-height')).toBe('');
    dispose();
  });
});
