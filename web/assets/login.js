(function () {
  const q = new URLSearchParams(location.search);
  const el = document.getElementById('loginError');
  if (!el) return;
  let lang = 'en';
  try { lang = localStorage.getItem('life.lang') || 'en'; } catch (_) { /* noop */ }
  const ru = lang === 'ru';
  if (ru) {
    document.documentElement.lang = 'ru';
    document.title = 'life — вход';
    document.querySelector('.login-lead').textContent = 'Карта жизни. Личный архив.';
    const labels = document.querySelectorAll('label span');
    if (labels[0]) labels[0].textContent = 'Логин';
    if (labels[1]) labels[1].textContent = 'Пароль';
    document.querySelector('button[type=submit]').textContent = 'Войти';
  }
  if (q.get('error') === 'slow') {
    el.textContent = ru ? 'Слишком много попыток. Подожди пару минут.' : 'Too many attempts. Wait a couple of minutes.';
    el.hidden = false;
  } else if (q.get('error')) {
    el.textContent = ru ? 'Неверный логин или пароль.' : 'Wrong login or password.';
    el.hidden = false;
  }
})();
