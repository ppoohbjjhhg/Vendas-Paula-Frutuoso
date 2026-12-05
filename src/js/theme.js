export const themeOptions = [
  ['system', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Escuro'],
];

const THEME_STORAGE_KEY = 'pf-theme';
let systemThemeQuery;

export function normalizeThemePreference(value) {
  if (themeOptions.some(([key]) => key === value)) return value;
  if (value === 'dark') return 'dark';
  if (value === 'classic' || value === 'soft' || value === 'sage') return 'light';
  return 'system';
}

export function getSavedThemePreference() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  const preference = normalizeThemePreference(saved);
  if (saved && saved !== preference) localStorage.setItem(THEME_STORAGE_KEY, preference);
  return preference;
}

export function applyTheme(theme = 'system', persist = true) {
  const preference = normalizeThemePreference(theme);
  const root = document.documentElement;
  root.dataset.theme = preference;
  if (persist) localStorage.setItem(THEME_STORAGE_KEY, preference);
  updateEffectiveTheme();

  if (!systemThemeQuery && typeof window.matchMedia === 'function') {
    systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      if (root.dataset.theme === 'system') updateEffectiveTheme();
    };
    if (systemThemeQuery.addEventListener) {
      systemThemeQuery.addEventListener('change', handleSystemThemeChange);
    } else {
      systemThemeQuery.addListener(handleSystemThemeChange);
    }
  }
}

function updateEffectiveTheme() {
  const root = document.documentElement;
  const preference = normalizeThemePreference(root.dataset.theme);
  const isDark = preference === 'dark'
    || (preference === 'system' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const effectiveTheme = isDark ? 'dark' : 'light';
  root.dataset.effectiveTheme = effectiveTheme;
  root.style.colorScheme = effectiveTheme;

  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = isDark ? '#111319' : '#F4F7FC';
}
