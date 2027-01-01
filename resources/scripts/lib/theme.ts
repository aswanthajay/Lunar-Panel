export type ThemeMode = 'dark' | 'gta6' | 'dark-latest';

const STORAGE_KEY = 'votion_theme';
const THEME_EVENT = 'votion:theme-change';

export function getActiveTheme(): ThemeMode {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'dark' || stored === 'gta6' || stored === 'dark-latest') {
            return stored;
        }
    } catch {
        // Ignore storage access errors
    }
    return 'gta6';
}

export function applyTheme(mode: ThemeMode): void {
    const resolved: ThemeMode = mode === 'dark' ? 'dark' : mode === 'dark-latest' ? 'dark-latest' : 'gta6';
    try {
        localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
        // Ignore storage access errors
    }

    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.classList.add('dark');

    window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_EVENT, { detail: resolved }));
}

export function subscribeThemeChange(cb: (mode: ThemeMode) => void): () => void {
    const handler = (e: Event) => {
        const custom = e as CustomEvent<ThemeMode>;
        cb(custom.detail || getActiveTheme());
    };
    window.addEventListener(THEME_EVENT, handler);
    return () => window.removeEventListener(THEME_EVENT, handler);
}
