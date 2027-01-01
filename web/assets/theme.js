(() => {
  'use strict';
  const root = document.documentElement;
  const THEMES = ['system', 'dark', 'light', 'coffee', 'skeuo'];
  const SIZES = ['s', 'm', 'l'];
  const COLORS = { dark: '#000000', light: '#f2f2f7', coffee: '#f5eee3', skeuo: '#26282b' };
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function read(key, allowed, fallback) {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value) ? value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  let mode = read('life.theme', THEMES, 'system');
  let size = read('life.size', SIZES, 's');
  const systemTheme = () => (media && media.matches ? 'dark' : 'light');
  const effective = () => (mode === 'system' ? systemTheme() : mode);

  function apply() {
    root.dataset.themeMode = mode;
    root.dataset.theme = effective();
    root.dataset.size = size;
    metaColor();
  }

  function metaColor() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COLORS[root.dataset.theme] || COLORS.dark);
  }

  window.LifeTheme = {
    theme: () => root.dataset.theme || 'dark',
    mode: () => mode,
    size: () => size,
    setTheme(value) {
      if (!THEMES.includes(value)) return;
      mode = value;
      try { localStorage.setItem('life.theme', value); } catch (_) { /* noop */ }
      apply();
      window.dispatchEvent(new CustomEvent('life-theme', { detail: { theme: root.dataset.theme, mode: value } }));
    },
    setSize(value) {
      if (!SIZES.includes(value)) return;
      size = value;
      try { localStorage.setItem('life.size', value); } catch (_) { /* noop */ }
      apply();
      window.dispatchEvent(new CustomEvent('life-size', { detail: { size: value } }));
    },
  };

  if (media) {
    const onChange = () => {
      if (mode !== 'system') return;
      apply();
      window.dispatchEvent(new CustomEvent('life-theme', { detail: { theme: root.dataset.theme, mode } }));
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  apply();
  document.addEventListener('DOMContentLoaded', metaColor);
})();
