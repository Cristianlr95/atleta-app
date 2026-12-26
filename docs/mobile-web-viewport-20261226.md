# Mobile web bottom navigation — 26 December 2026

Cristian reported that the bottom bar in the Samsung Android browser was clipped in Social and Partidos. The root shell inherits Ionic's fixed body and `100vh` PWA height; our theme also enforced a `100vh` minimum on body. Mobile browser chrome may reduce the visual viewport without reducing the CSS layout viewport. The footer must fit the actual visible area, not the larger layout rectangle.

The browser-only viewport binding is initialized once; it observes unzoomed `visualViewport.height`, provides a `100dvh` fallback (`100vh` if unsupported), avoids resizing the layout during pinch zoom, and removes its events and CSS properties on teardown. Native Capacitor geometry and existing safe-area application remain unchanged. No business logic, API, or data changed.

New tests exercise mismatched layout and visible viewport heights in five routed pages at 320, 390 and 412px; all five buttons must stay at least 48px tall and fully inside the visible area. Reopening browser chrome is simulated by a viewport resize. Existing safe-area/keyboard tests are now part of CI. Physical confirmation must still be performed on the reporter's device after beta deployment.
