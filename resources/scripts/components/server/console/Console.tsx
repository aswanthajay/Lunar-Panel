import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ITerminalOptions, Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { SearchAddon } from 'xterm-addon-search';
import { SearchBarAddon } from 'xterm-addon-search-bar';
import { WebLinksAddon } from 'xterm-addon-web-links';
import { WebglAddon } from 'xterm-addon-webgl';
import { ServerContext } from '@/state/server';
import { usePermissions } from '@/plugins/usePermissions';
import { theme as th } from 'twin.macro';
import useEventListener from '@/plugins/useEventListener';
import { debounce } from 'debounce';
import { usePersistedState } from '@/plugins/usePersistedState';
import { SocketEvent, SocketRequest } from '@/components/server/events';
import classNames from 'classnames';
import { trackRecentDownload } from '@/helpers';
import { getActiveTheme, subscribeThemeChange, ThemeMode } from '@/lib/theme';

import 'xterm/css/xterm.css';
import styles from './style.module.css';

const getTerminalTheme = (mode: ThemeMode) => {
    const bg = mode === 'gta6' ? '#191325' : mode === 'dark-latest' ? '#141417' : '#000000';
    return {
        background: bg,
        foreground: '#E5E7EB',
        cursor: '#FFFFFF',
        cursorAccent: bg,
        black: bg,
        red: '#EF4444',
        green: '#10B981',
        yellow: '#F59E0B',
        blue: '#3B82F6',
        magenta: '#A855F7',
        cyan: '#06B6D4',
        white: '#E5E7EB',
        brightBlack: '#2B2B2B',
        brightRed: '#F87171',
        brightGreen: '#34D399',
        brightYellow: '#FBBF24',
        brightBlue: '#60A5FA',
        brightMagenta: '#C084FC',
        brightCyan: '#22D3EE',
        brightWhite: '#FFFFFF',
        selection: 'rgba(255, 255, 255, 0.2)',
    };
};

const terminalTheme = getTerminalTheme(getActiveTheme());

const terminalProps: ITerminalOptions = {
    disableStdin: true,
    cursorStyle: 'underline',
    allowTransparency: false,
    fontSize: 12.5,
    lineHeight: 1.42,
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    rows: 24,
    theme: terminalTheme,
};

type BootPhase =
    | 'Initialization & Provisioning'
    | 'Runtime Boot'
    | 'Resource & Dependency Scanning'
    | 'Services Ready & Listening'
    | 'Server Termination';

const detectPhase = (text: string): BootPhase | null => {
    // 1. Termination
    if (/\b(?:stopping server|server shutting down|saving (?:players|worlds|chunks)|terminating process|stopping container|container stopped|server marked as offline)\b/i.test(text)) {
        return 'Server Termination';
    }
    // 2. Ready / Listening
    if (/\b(?:done \([0-9.]+s\)! for help|server started|listening on (?:port|\*|0\.0\.0\.0|127\.0\.0\.1)|ready for connections|started in [0-9.]+s|server is now running)\b/i.test(text)) {
        return 'Services Ready & Listening';
    }
    // 3. Resource & Dependency Scanning
    if (/\b(?:loading (?:libraries|plugins|mods|datapacks|recipes|world|dimension)|mounting resources|starting resource|scanning dependencies|resolving dependencies|yarn install|npm install|pip install)\b/i.test(text)) {
        return 'Resource & Dependency Scanning';
    }
    // 4. Runtime Boot
    if (/\b(?:booting|starting (?:minecraft|server|runtime|process)|openjdk|java version|node v\d|python 3\.\d|fxserver|environment setup|executing start command)\b/i.test(text)) {
        return 'Runtime Boot';
    }
    // 5. Container / Initialization
    if (/\b(?:container (?:init|starting|provision)|pulling image|allocating container|pterodactyl system|connecting to daemon)\b/i.test(text)) {
        return 'Initialization & Provisioning';
    }
    return null;
};

export default () => {
    const TERMINAL_PRELUDE = '\u001b[38;2;113;113;122m[system]\u001b[0m ';

    const ref = useRef<HTMLDivElement>(null);
    const fullscreenRef = useRef<HTMLDivElement>(null);
    const disposedRef = useRef(false);
    const isResizingRef = useRef(false);
    const webglAddonRef = useRef<WebglAddon | null>(null);
    const terminal = useMemo(() => new Terminal({ ...terminalProps, theme: getTerminalTheme(getActiveTheme()) }), []);

    useEffect(() => {
        return subscribeThemeChange((mode) => {
            try {
                terminal.setOption('theme', getTerminalTheme(mode));
            } catch {
                // Terminal may be disposed
            }
        });
    }, [terminal]);
    const fitAddon = useMemo(() => new FitAddon(), []);
    const searchAddon = useMemo(() => new SearchAddon(), []);
    const searchBar = useMemo(() => new SearchBarAddon({ searchAddon }), [searchAddon]);
    const webLinksAddon = useMemo(() => new WebLinksAddon(), []);

    const { connected, instance } = ServerContext.useStoreState((state) => state.socket);
    const [canSendCommands] = usePermissions(['control.console']);
    const server = ServerContext.useStoreState((state) => state.server.data);
    const serverId = server?.id || '';
    const isTransferring = server?.isTransferring;

    const [history, setHistory] = usePersistedState<string[]>(`${serverId}:command_history`, []);
    const [historyIndex, setHistoryIndex] = useState(-1);
    const [commandInputValue, setCommandInputValue] = useState('');

    // Stream & Display Controls
    const [streamFilter, setStreamFilter] = useState<'all' | 'errors' | 'warnings'>('all');
    const [textQuery, setTextQuery] = useState('');
    const [autoScroll, setAutoScroll] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isWebglActive, setIsWebglActive] = useState(false);

    // Scroll & Tail Tracking
    const [isScrolledUp, setIsScrolledUp] = useState(false);
    const [unreadLines, setUnreadLines] = useState(0);
    const isScrolledUpRef = useRef(false);

    // In-memory buffer of captured output
    const rawBufferRef = useRef<{ raw: string; formatted: string }[]>([]);
    const inHtmlBlockRef = useRef(false);
    const currentPhaseRef = useRef<BootPhase | null>(null);
    const streamFilterRef = useRef(streamFilter);
    const textQueryRef = useRef(textQuery);
    const autoScrollRef = useRef(autoScroll);

    useEffect(() => {
        streamFilterRef.current = streamFilter;
        textQueryRef.current = textQuery;
        autoScrollRef.current = autoScroll;
    }, [streamFilter, textQuery, autoScroll]);

    const zIndex = `
    .xterm-search-bar__addon {
        z-index: 20;
    }`;

    const handleJumpToBottom = () => {
        terminal.scrollToBottom();
        isScrolledUpRef.current = false;
        setIsScrolledUp(false);
        setUnreadLines(0);
    };

    const matchesFilter = (text: string, filter: 'all' | 'errors' | 'warnings', query: string) => {
        if (query.trim()) {
            try {
                const regex = new RegExp(query, 'i');
                if (!regex.test(text)) return false;
            } catch {
                if (!text.toLowerCase().includes(query.toLowerCase())) return false;
            }
        }

        if (filter === 'errors') {
            return /(?:error|exception|fatal|severe|failure|crit)/i.test(text);
        }
        if (filter === 'warnings') {
            return /(?:warn|warning|alert)/i.test(text);
        }
        return true;
    };

    const handleConsoleOutput = (line: string, prelude = false) => {
        if (typeof line !== 'string') return;
        const cleanLine = line.replace(/(?:\r\n|\r|\n)$/im, '');

        // 1. Detect and suppress raw HTML error bodies (e.g. 502 Bad Gateway)
        const isHtmlStart = /<!doctype\s+html|<html[\s>]/i.test(cleanLine);
        if (isHtmlStart || inHtmlBlockRef.current) {
            if (isHtmlStart) {
                const titleMatch = cleanLine.match(/<title>([^<]+)<\/title>/i);
                const statusMatch = cleanLine.match(/\b(50[0-9]|40[0-9])\b/);
                const errorName = titleMatch ? titleMatch[1].trim() : (statusMatch ? `${statusMatch[1]} Gateway Error` : '502 Bad Gateway');
                const summary = `${prelude ? TERMINAL_PRELUDE : ''}\u001b[38;2;248;113;113m[Gateway Error: ${errorName}] Upstream daemon connection error — raw HTML suppressed\u001b[0m`;

                rawBufferRef.current.push({ raw: `[Gateway Error: ${errorName}] Upstream daemon error`, formatted: summary });
                if (matchesFilter(summary, streamFilterRef.current, textQueryRef.current)) {
                    terminal.writeln(summary);
                    if (autoScrollRef.current && !isScrolledUpRef.current) {
                        terminal.scrollToBottom();
                    } else if (isScrolledUpRef.current) {
                        setUnreadLines((prev) => prev + 1);
                    }
                }
            }
            if (/<\/html>/i.test(cleanLine)) {
                inHtmlBlockRef.current = false;
            } else if (isHtmlStart) {
                inHtmlBlockRef.current = true;
            }
            return;
        }

        // 2. Preserve native ANSI foreground colors while stripping background codes/control sequences
        const hasNativeAnsi = /\u001b\[[0-9;]*m/.test(cleanLine);
        const sanitizedAnsi = cleanLine
            // Remove non-SGR CSI sequences (cursor moves, clears, etc.)
            .replace(/\u001b\[[0-9;?]*[A-LN-Za-ln-z]/g, '')
            // Remove background color parameters from SGR sequences while keeping foreground & style
            .replace(/\u001b\[([0-9;]*)m/g, (_m, params: string) => {
                if (!params) return '\u001b[0m';
                const parts = params.split(';');
                const kept: string[] = [];
                for (let i = 0; i < parts.length; i++) {
                    const code = Number(parts[i]);
                    if (code === 48 || code === 38) {
                        if (parts[i + 1] === '5' && i + 2 < parts.length) {
                            if (code === 38) kept.push(parts[i], parts[i + 1], parts[i + 2]);
                            i += 2;
                            continue;
                        }
                        if (parts[i + 1] === '2' && i + 4 < parts.length) {
                            if (code === 38) kept.push(parts[i], parts[i + 1], parts[i + 2], parts[i + 3], parts[i + 4]);
                            i += 4;
                            continue;
                        }
                    }
                    if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107) || code === 49) {
                        continue;
                    }
                    kept.push(parts[i]);
                }
                return kept.length ? `\u001b[${kept.join(';')}m` : '';
            });
        const strippedLine = cleanLine.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '');

        // Hide automatic TPS / MSPT probe command echoes & responses during active sampling window
        const probeUntil = typeof window !== 'undefined' ? ((window as any).__lunarTickProbeUntil?.[serverId] || 0) : 0;
        if (!prelude && Date.now() <= probeUntil) {
            const trimmed = strippedLine.replace(/§[0-9a-fk-or]/gi, '').trim();
            if (
                /^(?:>\s*)?(?:tps|mspt)$/i.test(trimmed) ||
                /TPS from last\s+/i.test(trimmed) ||
                /Server tick times\s*\(avg\/min\/max\)/i.test(trimmed) ||
                /^(?:\[[^\]]+\]\s*:?\s*)?[◴◵◶◷]\s*\d+(?:\.\d+)?\/\d+(?:\.\d+)?\/\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?\/\d+(?:\.\d+)?\/\d+(?:\.\d+)?)+$/i.test(trimmed) ||
                /^(?:\[[^\]]+\]\s*:?\s*)?(?:\[spark\]\s*)?(?:TPS|MSPT|Tick durations)\s*[:(]/i.test(trimmed)
            ) {
                return;
            }
        }

        if (!strippedLine.trim()) {
            rawBufferRef.current.push({ raw: '', formatted: '' });
            if (rawBufferRef.current.length > 2500) {
                rawBufferRef.current.shift();
            }
            if (matchesFilter('', streamFilterRef.current, textQueryRef.current)) {
                terminal.writeln('');
            }
            return;
        }

        // 3. Phase detection & subtle divider insertion
        const phase = detectPhase(strippedLine);
        if (phase && phase !== currentPhaseRef.current) {
            currentPhaseRef.current = phase;
            const dividerText = `─── [Phase: ${phase}] ───────────────────────────────────────────────`;
            const dividerFormatted = `\r\n\u001b[38;2;82;82;91m─── \u001b[1m\u001b[38;2;212;212;216m[Phase: ${phase}]\u001b[0m \u001b[38;2;82;82;91m───────────────────────────────────────────────\u001b[0m`;
            rawBufferRef.current.push({ raw: dividerText, formatted: dividerFormatted });
            if (matchesFilter(dividerText, streamFilterRef.current, textQueryRef.current)) {
                terminal.writeln(dividerFormatted);
            }
        }

        // 4. Preserve native ANSI colors when present; otherwise apply structured multi-color log highlighting
        let formattedBody = sanitizedAnsi;
        if (!hasNativeAnsi) {
            const isError = /\b(?:error|exception|fatal|severe|failure|critical|crash|panic)\b|^\s*at\s+[\w\W]+:\d+:\d+|caused by:\s+|\[(?:error|severe|fatal)\]/i.test(strippedLine);
            const isWarn = !isError && /\b(?:warn|warning|alert|deprecated)\b|\[(?:warn|warning)\]/i.test(strippedLine);
            const isSuccess = !isError && !isWarn && /\b(?:ready|done \([0-9.]+s\)!|server started|listening on (?:port|\*|\d)|started in [0-9.]+s|successfully started)\b/i.test(strippedLine);

            if (isError) {
                formattedBody = `\u001b[38;2;248;113;113m${strippedLine}`;
            } else if (isWarn) {
                formattedBody = `\u001b[38;2;245;158;11m${strippedLine}`;
            } else if (isSuccess) {
                formattedBody = `\u001b[38;2;52;211;153m${strippedLine}`;
            } else {
                formattedBody = `\u001b[38;2;229;231;235m${strippedLine}`
                    // [HH:MM:SS INFO]: / [HH:MM:SS WARN]: / [HH:MM:SS ERROR]:
                    .replace(
                        /^(\u001b\[38;2;229;231;235m)?(\[)(\d{2}:\d{2}:\d{2})(\s+)(INFO|WARN|WARNING|ERROR|FATAL)(\]:?)/i,
                        (_m, _p, ob, time, sp, level: string, cb) => {
                            const lvlUpper = level.toUpperCase();
                            const lvlColor =
                                lvlUpper === 'INFO'
                                    ? '\u001b[38;2;52;211;153m'
                                    : lvlUpper.startsWith('WARN')
                                    ? '\u001b[38;2;245;158;11m'
                                    : '\u001b[38;2;248;113;113m';
                            return `\u001b[38;2;148;163;184m${ob}\u001b[38;2;125;211;252m${time}${sp}${lvlColor}${level}\u001b[38;2;148;163;184m${cb}\u001b[38;2;229;231;235m`;
                        }
                    )
                    // [PluginName] / [Not Secure] / [MSG] tags
                    .replace(/\[([A-Za-z0-9_.\- ]{2,28})\]/g, '\u001b[38;2;192;132;252m[$1]\u001b[38;2;229;231;235m')
                    // issued server command: /cmd ...
                    .replace(
                        /(issued server command:\s*)(\/\S+)/i,
                        '$1\u001b[38;2;56;189;248m$2\u001b[38;2;229;231;235m'
                    );
            }
        }

        const formatted = (prelude ? TERMINAL_PRELUDE : '') + formattedBody + '\u001b[0m';

        rawBufferRef.current.push({ raw: strippedLine, formatted });
        if (rawBufferRef.current.length > 2500) {
            rawBufferRef.current.shift();
        }

        if (matchesFilter(strippedLine, streamFilterRef.current, textQueryRef.current)) {
            terminal.writeln(formatted);
            if (autoScrollRef.current && !isScrolledUpRef.current) {
                terminal.scrollToBottom();
            } else if (isScrolledUpRef.current) {
                setUnreadLines((prev) => prev + 1);
            }
        }
    };

    const handleDaemonErrorOutput = (line: string) => {
        if (typeof line !== 'string') return;
        const cleanLine = line.replace(/(?:\r\n|\r|\n)$/im, '');
        const strippedLine = cleanLine.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '');
        const formatted = TERMINAL_PRELUDE +
            '\u001b[38;2;248;113;113m[Daemon Error] ' +
            strippedLine +
            '\u001b[0m';
        rawBufferRef.current.push({ raw: strippedLine, formatted });
        if (rawBufferRef.current.length > 2500) {
            rawBufferRef.current.shift();
        }
        if (matchesFilter(strippedLine, streamFilterRef.current, textQueryRef.current)) {
            terminal.writeln(formatted);
            if (autoScrollRef.current && !isScrolledUpRef.current) {
                terminal.scrollToBottom();
            } else if (isScrolledUpRef.current) {
                setUnreadLines((prev) => prev + 1);
            }
        }
    };

    const handlePowerChangeEvent = (state: string) => {
        if (state === 'starting') {
            currentPhaseRef.current = null;
        }
        handleConsoleOutput(`Instance transitioned to ${state}.`, true);
    };

    // Replay buffer on filter or search change
    const applyFilter = (newFilter: 'all' | 'errors' | 'warnings', newQuery: string) => {
        setStreamFilter(newFilter);
        setTextQuery(newQuery);
        terminal.clear();
        isScrolledUpRef.current = false;
        setIsScrolledUp(false);
        setUnreadLines(0);
        const matches = rawBufferRef.current.filter((item) => matchesFilter(item.raw, newFilter, newQuery));
        matches.forEach((item) => terminal.writeln(item.formatted));
        if (autoScrollRef.current) terminal.scrollToBottom();
    };

    const handleClear = () => {
        terminal.clear();
        currentPhaseRef.current = null;
        isScrolledUpRef.current = false;
        setIsScrolledUp(false);
        setUnreadLines(0);
    };

    const handleDownload = () => {
        const content = rawBufferRef.current.map((item) => item.raw).join('\n');
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const fileName = `console-${serverId}-${Date.now()}.log`;
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        trackRecentDownload({
            name: fileName,
            url,
            type: 'log',
            size: blob.size,
            serverName: server?.name,
            serverId: server?.id,
            serverUuid: server?.uuid,
            serverNode: server?.node,
        });
    };

    const submitCommand = () => {
        const cmd = commandInputValue.trim();
        if (!cmd || !instance || !connected) return;
        setHistory((prevHistory) => [cmd, ...(prevHistory || [])].slice(0, 32));
        setHistoryIndex(-1);
        instance.send('send command', cmd);
        setCommandInputValue('');
    };

    const handleCommandKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowUp') {
            if (!history || history.length === 0) return;
            const newIndex = Math.min(historyIndex + 1, history.length - 1);
            setHistoryIndex(newIndex);
            setCommandInputValue(history[newIndex] || '');
            e.preventDefault();
        }

        if (e.key === 'ArrowDown') {
            if (!history || history.length === 0) return;
            const newIndex = Math.max(historyIndex - 1, -1);
            setHistoryIndex(newIndex);
            setCommandInputValue(newIndex === -1 ? '' : (history[newIndex] || ''));
            e.preventDefault();
        }

        if (e.key === 'Enter') {
            e.preventDefault();
            submitCommand();
        }
    };

    const fitTerminal = () => {
        if (disposedRef.current) return;
        const container = isFullscreen ? fullscreenRef.current : ref.current;
        if (!terminal.element || !container) return;
        if (container.clientWidth < 100 || container.clientHeight < 120) return;

        const shouldStayAtBottom = autoScrollRef.current && !isScrolledUpRef.current;
        isResizingRef.current = true;

        try {
            const dims = fitAddon.proposeDimensions();
            if (!dims || !Number.isFinite(dims.cols) || !Number.isFinite(dims.rows) || dims.cols < 20 || dims.rows < 8) {
                return;
            }

            if (terminal.cols !== dims.cols || terminal.rows !== dims.rows) {
                terminal.resize(dims.cols, dims.rows);
            }

            const wrap = container.closest('.gta-console-terminal-wrap') as HTMLElement | null;
            let maxHeight = container.clientHeight;
            if (wrap) {
                const cs = window.getComputedStyle(wrap);
                const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
                maxHeight = Math.max(0, wrap.clientHeight - padY);
            }
            const screen = terminal.element.querySelector('.xterm-screen') as HTMLElement | null;
            let guard = 0;
            while (screen && maxHeight > 0 && screen.getBoundingClientRect().height > maxHeight && terminal.rows > 8 && guard < 6) {
                terminal.resize(terminal.cols, terminal.rows - 1);
                guard++;
            }

            if (shouldStayAtBottom) {
                terminal.scrollToBottom();
                isScrolledUpRef.current = false;
                setIsScrolledUp(false);
                setUnreadLines(0);
            }
        } catch {
            // ignore transient resize errors
        } finally {
            isResizingRef.current = false;
        }
    };

    useEffect(() => {
        const targetRef = isFullscreen ? fullscreenRef.current : ref.current;
        if (!connected || !targetRef) return;

        if (terminal.element) {
            if (terminal.element.parentElement !== targetRef) {
                targetRef.appendChild(terminal.element);
            }
            requestAnimationFrame(() => {
                fitTerminal();
            });
            return;
        }

        disposedRef.current = false;
        terminal.loadAddon(fitAddon);
        terminal.loadAddon(searchAddon);
        terminal.loadAddon(searchBar);
        terminal.loadAddon(webLinksAddon);

        terminal.open(targetRef);
        fitTerminal();
        requestAnimationFrame(() => {
            fitTerminal();
        });
        if (typeof document !== 'undefined' && document.fonts?.ready) {
            document.fonts.ready.then(() => {
                if (!disposedRef.current) {
                    terminal.setOption('fontFamily', terminalProps.fontFamily!);
                    fitTerminal();
                }
            });
        }
        const settleTimer = window.setTimeout(() => {
            if (!disposedRef.current) {
                fitTerminal();
            }
        }, 250);
        if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
            (document as any).fonts.ready.then(() => {
                if (!disposedRef.current && terminal.element) {
                    fitTerminal();
                    if (autoScrollRef.current && !isScrolledUpRef.current) {
                        terminal.scrollToBottom();
                    }
                }
            });
        }
        searchBar.addNewStyle(zIndex);

        // Hardware-Accelerated WebGL GPU Renderer (desktop fine-pointer only; mobile uses crisp DOM/canvas)
        const isMobileOrCoarse =
            typeof window !== 'undefined' &&
            (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches);

        if (!isMobileOrCoarse && targetRef.clientWidth >= 100 && targetRef.clientHeight >= 120) {
            try {
                const webglAddon = new WebglAddon();
                webglAddon.onContextLoss(() => {
                    try {
                        webglAddon.dispose();
                    } catch {}
                    webglAddonRef.current = null;
                    setIsWebglActive(false);
                    if (!disposedRef.current && terminal.element) {
                        fitTerminal();
                        terminal.refresh(0, Math.max(0, terminal.rows - 1));
                    }
                });
                terminal.loadAddon(webglAddon);
                webglAddonRef.current = webglAddon;
                setIsWebglActive(true);
            } catch (err) {
                console.warn('[Terminal] WebGL hardware acceleration unavailable on this device, using fallback.', err);
                setIsWebglActive(false);
            }
        }

        // Realtime Scroll & Tail Position Tracking
        terminal.onScroll(() => {
            if (isResizingRef.current) return;
            const buffer = terminal.buffer.active;
            const linesBehind = buffer.baseY - buffer.viewportY;
            if (linesBehind > 2) {
                isScrolledUpRef.current = true;
                setIsScrolledUp(true);
                setUnreadLines((prev) => Math.max(prev, linesBehind));
            } else {
                isScrolledUpRef.current = false;
                setIsScrolledUp(false);
                setUnreadLines(0);
            }
        });

        return () => {
            window.clearTimeout(settleTimer);
        };

        terminal.attachCustomKeyEventHandler((e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
                document.execCommand('copy');
                return false;
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
                e.preventDefault();
                searchBar.show();
                return false;
            } else if (e.key === 'Escape') {
                searchBar.hidden();
            }
            return true;
        });
    }, [terminal, connected, isFullscreen]);

    useEffect(() => {
        const targetRef = isFullscreen ? fullscreenRef.current : ref.current;
        if (!targetRef || typeof ResizeObserver === 'undefined') return;
        const debouncedFit = debounce(() => {
            fitTerminal();
        }, 60);
        const observer = new ResizeObserver(() => debouncedFit());
        observer.observe(targetRef);
        return () => {
            observer.disconnect();
            debouncedFit.clear();
        };
    }, [terminal, fitAddon, isFullscreen]);

    useEffect(() => {
        const debouncedWindowFit = debounce(() => {
            fitTerminal();
        }, 100);
        window.addEventListener('resize', debouncedWindowFit);
        return () => {
            window.removeEventListener('resize', debouncedWindowFit);
            debouncedWindowFit.clear();
        };
    }, [isFullscreen]);

    useEffect(() => {
        return () => {
            disposedRef.current = true;
            try {
                webglAddonRef.current?.dispose();
            } catch {}
            webglAddonRef.current = null;
            terminal.dispose();
        };
    }, [terminal]);

    useEffect(() => {
        const listeners: Record<string, (s: string) => void> = {
            [SocketEvent.STATUS]: handlePowerChangeEvent,
            [SocketEvent.CONSOLE_OUTPUT]: handleConsoleOutput,
            [SocketEvent.INSTALL_OUTPUT]: handleConsoleOutput,
            [SocketEvent.TRANSFER_LOGS]: handleConsoleOutput,
            [SocketEvent.TRANSFER_STATUS]: () => handleConsoleOutput('Transfer status update', true),
            [SocketEvent.DAEMON_MESSAGE]: (line) => handleConsoleOutput(line, true),
            [SocketEvent.DAEMON_ERROR]: handleDaemonErrorOutput,
        };

        if (connected && instance) {
            if (!isTransferring) {
                terminal.clear();
                rawBufferRef.current = [];
                currentPhaseRef.current = null;
                inHtmlBlockRef.current = false;
                setUnreadLines(0);
            }

            Object.keys(listeners).forEach((key: string) => {
                instance.addListener(key, listeners[key]);
            });
            instance.send(SocketRequest.SEND_LOGS);
        }

        return () => {
            if (instance) {
                Object.keys(listeners).forEach((key: string) => {
                    instance.removeListener(key, listeners[key]);
                });
            }
        };
    }, [connected, instance, serverId]);

    return (
        <div className={classNames(styles.terminal, 'relative w-full')}>
            {/* Pro Stream Toolbar */}
            <div className="gta-console-toolbar hidden md:flex bg-[#050505] border border-[#1F1F1F] border-b-0 rounded-t-lg px-3 sm:px-4 py-2 flex-col gap-2.5 text-xs">
                {/* Row 1: Stream Level Filter Pills + Wide Search Bar */}
                <div className="gta-console-filter-row flex flex-wrap items-center gap-3">
                    <div className="gta-console-filter-tray flex flex-wrap items-center gap-1 font-mono">
                        <button
                            type="button"
                            onClick={() => applyFilter('all', textQuery)}
                            className={`gta-filter-pill px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
                                streamFilter === 'all'
                                    ? 'is-active bg-[#18181B] text-[#FFFFFF] border-[#27272A] font-medium'
                                    : 'bg-transparent text-[#71717A] border-transparent hover:text-[#FFFFFF] hover:bg-[#18181B]/50'
                            }`}
                        >
                            All Output
                        </button>
                        <button
                            type="button"
                            onClick={() => applyFilter('errors', textQuery)}
                            className={`gta-filter-pill px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
                                streamFilter === 'errors'
                                    ? 'is-active bg-[#18181B] text-[#F87171] border-[#27272A] font-medium'
                                    : 'bg-transparent text-[#71717A] border-transparent hover:text-[#F87171] hover:bg-[#18181B]/50'
                            }`}
                        >
                            Errors
                        </button>
                        <button
                            type="button"
                            onClick={() => applyFilter('warnings', textQuery)}
                            className={`gta-filter-pill px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
                                streamFilter === 'warnings'
                                    ? 'is-active bg-[#18181B] text-[#F59E0B] border-[#27272A] font-medium'
                                    : 'bg-transparent text-[#71717A] border-transparent hover:text-[#F59E0B] hover:bg-[#18181B]/50'
                            }`}
                        >
                            Warnings
                        </button>
                    </div>

                    {/* Wide Live Filter Input */}
                    <div className="w-full sm:flex-1 min-w-0">
                        <input
                            type="text"
                            placeholder="Search or regex filter..."
                            value={textQuery}
                            onChange={(e) => applyFilter(streamFilter, e.target.value)}
                            className="gta-console-search-input w-full bg-[#000000] border border-[#27272A] hover:border-[#3F3F46] focus:border-[#52525B] rounded px-2.5 py-1 text-xs font-mono text-[#FFFFFF] outline-none placeholder-[#71717A] transition-colors"
                        />
                    </div>
                </div>

                {/* Row 2: Stream Utilities */}
                <div className="gta-console-actions-row flex flex-wrap items-center gap-2 font-mono text-xs w-full">
                    <button
                        type="button"
                        onClick={() => {
                            const next = !autoScroll;
                            setAutoScroll(next);
                            if (next) {
                                handleJumpToBottom();
                            }
                        }}
                        className={`gta-console-util-btn px-2.5 py-1 rounded border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                            autoScroll
                                ? 'is-active bg-[#18181B] text-[#FAFAFA] border-[#27272A]'
                                : 'bg-transparent text-[#71717A] border-[#27272A] hover:text-[#FFFFFF] hover:bg-[#18181B]/50'
                        }`}
                        title="Toggle auto-scroll lock"
                    >
                        <span className={`w-1.5 h-1.5 rounded-full ${autoScroll ? 'bg-[#10B981]' : 'bg-[#52525B]'}`} />
                        <span>Auto-scroll</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleClear}
                        className="gta-console-util-btn px-2.5 py-1 rounded bg-transparent hover:bg-[#18181B] text-[#A1A1AA] hover:text-[#FFFFFF] border border-[#27272A] transition-colors cursor-pointer"
                        title="Clear terminal buffer"
                    >
                        Clear
                    </button>

                    <button
                        type="button"
                        onClick={handleDownload}
                        className="gta-console-util-btn px-2.5 py-1 rounded bg-transparent hover:bg-[#18181B] text-[#A1A1AA] hover:text-[#FFFFFF] border border-[#27272A] transition-colors cursor-pointer"
                        title="Download raw log"
                    >
                        Export .log
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsFullscreen(true)}
                        className="gta-console-util-btn px-2.5 py-1 rounded bg-transparent hover:bg-[#18181B] text-[#A1A1AA] hover:text-[#FFFFFF] border border-[#27272A] transition-colors cursor-pointer hidden sm:inline-flex items-center gap-1.5"
                        title="Expand terminal to fullscreen"
                    >
                        Fullscreen
                    </button>
                </div>
            </div>

            {/* Terminal Window */}
            <div className="gta-console-terminal-well">
                <div
                    className={classNames(
                        styles.container,
                        'gta-console-terminal-wrap relative border border-[#1F1F1F] bg-[#000000] p-3.5',
                        { 'rounded-b-lg': !canSendCommands }
                    )}
                >
                    <div className={'h-full w-full min-h-[240px]'}>
                        <div id={styles.terminal} ref={ref} className={'h-full w-full min-h-[240px]'} />
                    </div>

                    {/* Floating "Jump to Bottom" Pill (Discord / Slack style) */}
                    {isScrolledUp && (
                        <button
                            type="button"
                            onClick={handleJumpToBottom}
                            className="absolute bottom-4 right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#18181B]/95 hover:bg-[#27272A] border border-[#3F3F46] hover:border-[#10B981]/50 text-[#FFFFFF] text-xs font-mono shadow-2xl backdrop-blur-md transition-all duration-150 cursor-pointer group"
                            title="Scroll back to live output"
                        >
                            <svg className="w-3.5 h-3.5 text-[#10B981] group-hover:translate-y-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                            </svg>
                            <span className="font-semibold text-white">Jump to Bottom</span>
                            {unreadLines > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-[#10B981]/20 text-[#10B981] text-[10px] font-bold">
                                    +{unreadLines > 99 ? '99+' : unreadLines}
                                </span>
                            )}
                        </button>
                    )}
                </div>
            </div>

            {/* Command Bar */}
            {canSendCommands && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitCommand();
                    }}
                    className="gta-console-cmd-row relative flex items-center gap-2 sm:gap-3 w-full"
                >
                    <div className="gta-console-cmd-bar flex-1 min-w-0 flex items-center bg-[#000000] border border-t border-[#141414] border-x-[#1F1F1F] border-b-[#1F1F1F] rounded-b-lg px-3.5 py-2 focus-within:border-[#383838] transition-colors">
                        <span className="font-mono text-xs text-[#10B981] select-none mr-2.5 font-semibold">$</span>
                        <input
                            className="gta-console-input flex-1 min-w-0 bg-transparent text-[#FFFFFF] font-mono text-xs outline-none placeholder-[#71717A]"
                            type={'text'}
                            value={commandInputValue}
                            onChange={(e) => setCommandInputValue(e.target.value)}
                            placeholder={'Type command or process input...'}
                            aria-label={'Console command input.'}
                            disabled={!instance || !connected}
                            onKeyDown={handleCommandKeyDown}
                            {...({ enterKeyHint: 'send' } as any)}
                            autoComplete={'off'}
                            autoCorrect={'off'}
                            autoCapitalize={'none'}
                            spellCheck={false}
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={!instance || !connected || !commandInputValue.trim()}
                        className="gta-console-return px-3 py-1 rounded bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-[#E4E4E7] hover:text-[#FFFFFF] border border-[#27272A] text-[11px] font-mono transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                        <span>Return</span>
                        <span className="text-[10px] text-[#71717A]">↵</span>
                    </button>
                </form>
            )}

            {/* Fullscreen Focus Overlay */}
            {isFullscreen && (
                <div className="fixed inset-0 z-50 bg-[#000000] p-6 flex flex-col space-y-3 font-mono">
                    <div className="flex items-center justify-between pb-3 border-b border-[#222222]">
                        <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                            <span className="text-sm font-medium text-[#FFFFFF]">Terminal Stream Focus</span>
                            <span className="text-xs text-[#6B7280]">#{serverId}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsFullscreen(false)}
                            className="px-3 py-1 rounded bg-[#161616] hover:bg-[#222222] text-xs text-[#9CA3AF] hover:text-[#FFFFFF] border border-[#2B2B2B] cursor-pointer"
                        >
                            Close Fullscreen
                        </button>
                    </div>
                    <div className="flex-1 bg-[#0A0A0A] border border-[#222222] rounded-lg p-4 overflow-hidden relative">
                        <div className="h-full w-full" ref={fullscreenRef} />
                        {/* Floating "Jump to Bottom" in Fullscreen */}
                        {isScrolledUp && (
                            <button
                                type="button"
                                onClick={handleJumpToBottom}
                                className="absolute bottom-6 right-6 z-20 flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#18181B]/95 hover:bg-[#27272A] border border-[#3F3F46] hover:border-[#10B981]/50 text-[#FFFFFF] text-xs font-mono shadow-2xl backdrop-blur-md transition-all duration-150 cursor-pointer group"
                                title="Scroll back to live output"
                            >
                                <svg className="w-3.5 h-3.5 text-[#10B981] group-hover:translate-y-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                                </svg>
                                <span className="font-semibold text-white">Jump to Bottom</span>
                                {unreadLines > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[#10B981]/20 text-[#10B981] text-[10px] font-bold">
                                        +{unreadLines > 99 ? '99+' : unreadLines}
                                    </span>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};
