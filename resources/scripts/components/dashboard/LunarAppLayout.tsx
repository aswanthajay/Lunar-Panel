import React, { useState, useEffect } from 'react';
import LunarSidebar from '@/components/dashboard/LunarSidebar';
import LunarTopBar from '@/components/dashboard/LunarTopBar';
import { AppSwitcher } from '@/components/votion/AppSwitcher';
import { CommandPalette } from '@/components/votion/CommandPalette';
import { getActiveTheme, subscribeThemeChange } from '@/lib/theme';

interface Props {
    children: React.ReactNode;
    serverCount?: number;
}

export default ({ children }: Props) => {
    const [isCmdOpen, setIsCmdOpen] = useState(false);
    const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
    const [selectedServerScope, setSelectedServerScope] = useState<string | null>(null);
    const [activeTheme, setActiveTheme] = useState(() => getActiveTheme());

    useEffect(() => subscribeThemeChange((mode) => setActiveTheme(mode)), []);

    const isLatestLayout = activeTheme === 'gta6' || activeTheme === 'dark-latest';
    const isDarkLatest = activeTheme === 'dark-latest';

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) {
                e.preventDefault();
                setIsCmdOpen((prev) => !prev);
            }
            if (e.key === 'Escape') {
                setIsMobileNavOpen(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    if (isLatestLayout) {
        return (
            <div className={`app-container h-screen h-[100dvh] w-full max-w-full flex flex-row overflow-hidden font-sans ${isDarkLatest ? 'bg-[#0a0a0b] text-[#f4f4f5]' : 'bg-[#0b0714] text-[#f8fafc]'} select-none transition-colors duration-150`}>
                {isMobileNavOpen && (
                    <div
                        className="fixed inset-0 bg-black/60 z-[200] md:hidden backdrop-blur-sm transition-opacity"
                        onClick={() => setIsMobileNavOpen(false)}
                        aria-hidden="true"
                    />
                )}

                <LunarSidebar
                    onOpenCmd={() => setIsCmdOpen(true)}
                    isMobileOpen={isMobileNavOpen}
                    onCloseMobile={() => setIsMobileNavOpen(false)}
                />

                <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
                    <div className="shrink-0 z-40">
                        <LunarTopBar
                            onOpenCmd={() => setIsCmdOpen(true)}
                            isMobileNavOpen={isMobileNavOpen}
                            onToggleMobileNav={() => setIsMobileNavOpen((prev) => !prev)}
                            onSelectServerScope={(id) => setSelectedServerScope(id)}
                        />
                    </div>

                    <main
                        id="main-content"
                        className="app-content hide-scrollbar flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8"
                        role="main"
                    >
                        {children}
                    </main>

                    <div className="gta-keycap-bar" aria-hidden="true">
                        <span>
                            NAVIGATE <span className="gta-keycap-pill">CTRL K</span>
                        </span>
                        <span>
                            OPEN CONSOLE <span className="gta-keycap-pill">ENTER</span>
                        </span>
                        <span>
                            BACK <span className="gta-keycap-pill">ESC</span>
                        </span>
                    </div>
                </div>

                <CommandPalette isOpen={isCmdOpen} onClose={() => setIsCmdOpen(false)} />
            </div>
        );
    }

    return (
        <div className="app-container h-screen h-[100dvh] w-full max-w-full flex flex-col overflow-hidden font-sans bg-[#fbfaf9] dark:bg-[#000000] text-[#1a1a1a] dark:text-[#ededed] select-none transition-colors duration-150">
            {/* 1. Top Navigation Region (AppSwitcher + LunarTopBar) */}
            <div className="shrink-0 z-40 flex flex-col">
                <AppSwitcher />
                <LunarTopBar
                    onOpenCmd={() => setIsCmdOpen(true)}
                    isMobileNavOpen={isMobileNavOpen}
                    onToggleMobileNav={() => setIsMobileNavOpen((prev) => !prev)}
                    onSelectServerScope={(id) => setSelectedServerScope(id)}
                />
            </div>

            {/* 2. Main Body Shell (Pinned Sidebar + Scrollable Content) */}
            <div className="app-body flex flex-1 min-h-0 w-full overflow-hidden relative">
                {/* Mobile Drawer Backdrop */}
                {isMobileNavOpen && (
                    <div
                        className="fixed inset-0 bg-black/60 z-[200] md:hidden backdrop-blur-sm transition-opacity"
                        onClick={() => setIsMobileNavOpen(false)}
                        aria-hidden="true"
                    />
                )}

                {/* Sidenav */}
                <LunarSidebar
                    onOpenCmd={() => setIsCmdOpen(true)}
                    isMobileOpen={isMobileNavOpen}
                    onCloseMobile={() => setIsMobileNavOpen(false)}
                />

                {/* Primary Content Container: ONLY this scrolls */}
                <main
                    id="main-content"
                    className="app-content hide-scrollbar flex-1 min-w-0 h-full overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8"
                    role="main"
                >
                    {children}
                </main>
            </div>

            {/* 3. GTA VI Bottom Keyboard Shortcut Bar */}
            <div className="gta-keycap-bar" aria-hidden="true">
                <span>
                    NAVIGATE <span className="gta-keycap-pill">CTRL K</span>
                </span>
                <span>
                    OPEN CONSOLE <span className="gta-keycap-pill">ENTER</span>
                </span>
                <span>
                    BACK <span className="gta-keycap-pill">ESC</span>
                </span>
            </div>

            {/* 4. Global Command Palette Modal */}
            <CommandPalette isOpen={isCmdOpen} onClose={() => setIsCmdOpen(false)} />
        </div>
    );
};
