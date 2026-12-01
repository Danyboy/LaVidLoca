(() => {
  'use strict';

  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  let active = null;
  let previous = null;

  function visible(node) {
    return node && node.offsetParent !== null && !node.hidden;
  }

  function focusables(root) {
    return [...root.querySelectorAll(FOCUSABLE)].filter(visible);
  }

  function onKey(e) {
    if (!active || e.key !== 'Tab') return;
    const items = focusables(active);
    if (!items.length) {
      e.preventDefault();
      active.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !active.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !active.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }

  function onFocusIn(e) {
    if (!active || active.contains(e.target)) return;
    const items = focusables(active);
    (items[0] || active).focus();
  }

  function activate(node) {
    if (active === node) return;
    deactivate(false);
    previous = document.activeElement;
    active = node;
    node.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusIn);
    setTimeout(() => {
      if (active !== node) return;
      const items = focusables(node);
      (items[0] || node).focus();
    }, 0);
  }

  function deactivate(restore = true) {
    if (!active) return;
    active.removeEventListener('keydown', onKey);
    document.removeEventListener('focusin', onFocusIn);
    active = null;
    if (restore && previous && document.contains(previous)) {
      try { previous.focus(); } catch (_) { /* noop */ }
    }
    previous = null;
  }

  function sync(node) {
    if (!node.hidden) activate(node);
    else if (active === node) deactivate();
  }

  function start() {
    const nodes = [...document.querySelectorAll('.modal, .lightbox')];
    nodes.forEach((node) => {
      sync(node);
      new MutationObserver(() => sync(node)).observe(node, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.LifeFocus = { activate, deactivate, focusables };
})();
