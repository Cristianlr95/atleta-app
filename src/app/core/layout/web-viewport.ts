/** Ionic's 100vh layout can extend below Android browser chrome. Use the
 * unzoomed visual viewport on web, leaving native insets and pinch zoom alone. */
export function bindWebViewport(win: Window, root: HTMLElement): () => void {
  const viewport = win.visualViewport;
  root.classList.add('atleta-web-viewport');

  const sync = () => {
    // A zoomed visual viewport is not a layout resize. Keep the last size.
    if (!viewport || Math.abs(viewport.scale - 1) > 0.01 || viewport.height <= 0) return;
    root.style.setProperty('--atleta-web-viewport-height', `${viewport.height}px`);
  };

  sync();
  viewport?.addEventListener('resize', sync);
  win.addEventListener('resize', sync);
  return () => {
    viewport?.removeEventListener('resize', sync);
    win.removeEventListener('resize', sync);
    root.classList.remove('atleta-web-viewport');
    root.style.removeProperty('--atleta-web-viewport-height');
  };
}
