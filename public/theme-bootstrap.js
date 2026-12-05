(() => {
  const root = document.documentElement;
  let preference = 'system';
  try {
    const saved = localStorage.getItem('pf-theme');
    if (saved === 'system' || saved === 'light' || saved === 'dark') preference = saved;
    else if (saved === 'classic' || saved === 'soft' || saved === 'sage') preference = 'light';
  } catch (error) {
    console.warn('Não foi possível ler a preferência de tema salva.', error);
  }

  const isDark = preference === 'dark'
    || (preference === 'system'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = preference;
  root.dataset.effectiveTheme = isDark ? 'dark' : 'light';
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = isDark ? '#111319' : '#F4F7FC';
})();
