export type ThemeMode = 'dark' | 'gta6' | 'dark-latest';

/**
 * Set to true to re-enable the legacy "Dark Obsidian" theme for users.
 */
export const LEGACY_DARK_ENABLED = false;

const STORAGE_KEY = 'votion_theme';
const THEME_EVENT = 'votion:theme-change';

export function getActiveTheme(): ThemeMode {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'gta6' || stored === 'dark-latest') {
            return stored;
        }
        if (stored === 'dark') {
            return LEGACY_DARK_ENABLED ? 'dark' : 'dark-latest';
        }
    } catch {
        // Ignore storage access errors
    }
    return 'gta6';
}

export function applyTheme(mode: ThemeMode): void {
    const resolved: ThemeMode =
        mode === 'dark'
            ? LEGACY_DARK_ENABLED
                ? 'dark'
                : 'dark-latest'
            : mode === 'dark-latest'
            ? 'dark-latest'
            : 'gta6';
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
