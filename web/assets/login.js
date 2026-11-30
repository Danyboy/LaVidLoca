(function () {
  const q = new URLSearchParams(location.search);
  const el = document.getElementById('loginError');
  if (!el) return;
  if (q.get('error') === 'slow') {
    el.textContent = 'Слишком много попыток. Подожди пару минут.';
    el.hidden = false;
  } else if (q.get('error')) {
    el.textContent = 'Неверный логин или пароль.';
    el.hidden = false;
  }
})();
