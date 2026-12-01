(() => {
  'use strict';
  const root = document.documentElement;
  const THEMES = ['dark', 'light', 'coffee', 'skeuo'];
  const SIZES = ['s', 'm', 'l'];
  const COLORS = { dark: '#0b0e14', light: '#eef1f5', coffee: '#f4e9da', skeuo: '#26282b' };

  function read(key, allowed, fallback) {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value) ? value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  const theme = read('life.theme', THEMES, 'dark');
  const size = read('life.size', SIZES, 's');
  root.dataset.theme = theme;
  root.dataset.size = size;

  function metaColor() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COLORS[root.dataset.theme] || COLORS.dark);
  }

  window.LifeTheme = {
    theme: () => root.dataset.theme || 'dark',
    size: () => root.dataset.size || 's',
    setTheme(value) {
      if (!THEMES.includes(value)) return;
      root.dataset.theme = value;
      try { localStorage.setItem('life.theme', value); } catch (_) { /* noop */ }
      metaColor();
      window.dispatchEvent(new CustomEvent('life-theme', { detail: { theme: value } }));
    },
    setSize(value) {
      if (!SIZES.includes(value)) return;
      root.dataset.size = value;
      try { localStorage.setItem('life.size', value); } catch (_) { /* noop */ }
      window.dispatchEvent(new CustomEvent('life-size', { detail: { size: value } }));
    },
  };

  metaColor();
  document.addEventListener('DOMContentLoaded', metaColor);
})();
