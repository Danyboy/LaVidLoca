(function () {
  const q = new URLSearchParams(location.search);
  const el = document.getElementById('loginError');
  if (!el) return;
  const t = (key) => (window.LifeI18n ? window.LifeI18n.t(key) : key);
  if (q.get('error') === 'slow') {
    el.textContent = t('login.slow');
    el.hidden = false;
  } else if (q.get('error')) {
    el.textContent = t('login.wrong');
    el.hidden = false;
  }
})();
