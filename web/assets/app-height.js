(() => {
  'use strict';

  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  function fit() {
    const root = document.documentElement;
    if (!isStandalone()) {
      // In a normal browser the dynamic viewport (100dvh) already matches the
      // visible area; a fixed pixel height would only leave a strip.
      root.style.removeProperty('--app-h');
      return;
    }
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    // In a home-screen app iOS 26 reports a viewport ~55 pt shorter than the
    // screen, which leaves a black strip at the bottom. Take the real screen
    // height (long side in portrait, short side in landscape).
    const screenH = portrait
      ? Math.max(window.screen.width || 0, window.screen.height || 0)
      : Math.min(window.screen.width || 0, window.screen.height || 0);
    const h = Math.max(screenH, window.innerHeight || 0);
    if (h > 0) root.style.setProperty('--app-h', h + 'px');
  }

  window.LifeHeight = { fit, isStandalone };
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 300));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
})();
