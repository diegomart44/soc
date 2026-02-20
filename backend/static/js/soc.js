(function(){
  const KEY = 'soc_theme';

  function apply(theme){
    document.documentElement.classList.toggle('light', theme === 'light');
    // compatibility: some older templates toggle on body
    document.body.classList.toggle('light', theme === 'light');

    const icon = document.getElementById('themeIcon');
    const text = document.getElementById('themeText');
    if(icon) icon.textContent = theme === 'light' ? '☀️' : '🌙';
    if(text) text.textContent = theme === 'light' ? 'Diurno' : 'Nocturno';
  }

  function current(){
    return (document.documentElement.classList.contains('light') || document.body.classList.contains('light')) ? 'light' : 'dark';
  }

  function init(){
    const saved = localStorage.getItem(KEY) || 'dark';
    apply(saved);

    const btn = document.getElementById('themeToggle');
    if(btn){
      btn.addEventListener('click', function(){
        const next = current() === 'light' ? 'dark' : 'light';
        localStorage.setItem(KEY, next);
        apply(next);
      });
    }
  }

  window.SOC_THEME = { apply, init };

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();