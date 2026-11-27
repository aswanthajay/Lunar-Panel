export type ThemeMode = 'light' | 'dark' | 'gta6';

const STORAGE_KEY = 'votion_theme';
const THEME_EVENT = 'votion:theme-change';

export function getActiveTheme(): ThemeMode {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'light' || stored === 'dark' || stored === 'gta6') {
            return stored;
        }
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            return 'dark';
        }
    } catch {
        // Ignore storage access errors
    }
    return 'light';
}

export function applyTheme(mode: ThemeMode): void {
    try {
        localStorage.setItem(STORAGE_KEY, mode);
    } catch {
        // Ignore storage access errors
    }

    const root = document.documentElement;
    if (mode === 'gta6') {
        root.setAttribute('data-theme', 'gta6');
        root.classList.add('dark');
    } else if (mode === 'dark') {
        root.setAttribute('data-theme', 'dark');
        root.classList.add('dark');
    } else {
        root.removeAttribute('data-theme');
        root.classList.remove('dark');
    }

    window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_EVENT, { detail: mode }));
}

export function subscribeThemeChange(cb: (mode: ThemeMode) => void): () => void {
    const handler = (e: Event) => {
        const custom = e as CustomEvent<ThemeMode>;
        cb(custom.detail || getActiveTheme());
    };
    window.addEventListener(THEME_EVENT, handler);
    return () => window.removeEventListener(THEME_EVENT, handler);
}
