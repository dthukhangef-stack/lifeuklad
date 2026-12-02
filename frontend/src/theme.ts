export type LifeOsTheme = 'day' | 'evening' | 'night';

const STORAGE_KEY = 'lifeos-theme-v1';

export const LIFE_OS_THEMES: { id: LifeOsTheme; label: string; shortLabel: string }[] = [
  { id: 'day', label: 'Дневная', shortLabel: 'День' },
  { id: 'evening', label: 'Вечерняя', shortLabel: 'Вечер' },
  { id: 'night', label: 'Ночная', shortLabel: 'Ночь' },
];

export function readLifeOsTheme(): LifeOsTheme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'day' || value === 'evening' || value === 'night') return value;
  } catch {}
  return 'day';
}

export function saveLifeOsTheme(theme: LifeOsTheme): void {
  try { localStorage.setItem(STORAGE_KEY, theme); } catch {}
}
