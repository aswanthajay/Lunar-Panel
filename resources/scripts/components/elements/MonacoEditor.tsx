import React, { useEffect, useRef, useState, useMemo } from 'react';
import loader from '@monaco-editor/loader';
import { getActiveTheme, subscribeThemeChange, ThemeMode } from '@/lib/theme';

const buildMonacoThemeColors = (mode: ThemeMode) => {
    const isGta6 = mode === 'gta6';
    const isDarkLatest = mode === 'dark-latest';
    return {
        'editor.background': isGta6 ? '#0e091b' : isDarkLatest ? '#0d0d10' : '#000000',
        'editor.foreground': '#F3F4F6',
        'editorLineNumber.foreground': isGta6 ? '#6e658a' : isDarkLatest ? '#6b6b73' : '#404040',
        'editorLineNumber.activeForeground': '#FFFFFF',
        'editorCursor.foreground': '#FFFFFF',
        'editor.selectionBackground': isGta6 ? '#281f3c' : isDarkLatest ? '#26262b' : '#222222',
        'editor.inactiveSelectionBackground': isGta6 ? '#1c152b' : isDarkLatest ? '#1c1c20' : '#141414',
        'editor.lineHighlightBackground': isGta6 ? '#171126' : isDarkLatest ? '#16161a' : '#121215',
        'editor.lineHighlightBorder': '#00000000',
        'editorGutter.background': isGta6 ? '#0e091b' : isDarkLatest ? '#0d0d10' : '#000000',
        'minimap.background': isGta6 ? '#0e091b' : isDarkLatest ? '#0d0d10' : '#000000',
        'editorWidget.background': isGta6 ? '#171126' : isDarkLatest ? '#141417' : '#0A0A0A',
        'editorWidget.border': isGta6 ? '#2d2342' : isDarkLatest ? '#27272c' : '#1F1F1F',
        'editorSuggestWidget.background': isGta6 ? '#171126' : isDarkLatest ? '#141417' : '#0A0A0A',
        'editorSuggestWidget.border': isGta6 ? '#2d2342' : isDarkLatest ? '#27272c' : '#1F1F1F',
        'editorSuggestWidget.selectedBackground': isGta6 ? '#251c38' : isDarkLatest ? '#222227' : '#141414',
        'editorSuggestWidget.highlightForeground': '#10B981',
        'dropdown.background': isGta6 ? '#171126' : isDarkLatest ? '#141417' : '#121212',
        'dropdown.border': isGta6 ? '#2d2342' : isDarkLatest ? '#27272c' : '#262626',
        'input.background': isGta6 ? '#120d1f' : isDarkLatest ? '#0c0c0e' : '#0A0A0A',
        'input.border': isGta6 ? '#2d2342' : isDarkLatest ? '#27272c' : '#262626',
        'scrollbarSlider.background': isGta6 ? '#3b2e5880' : isDarkLatest ? '#27272a99' : '#26262680',
        'scrollbarSlider.hoverBackground': isGta6 ? '#4c3c70' : isDarkLatest ? '#3f3f46' : '#313131',
        'scrollbarSlider.activeBackground': isGta6 ? '#5d4a88' : isDarkLatest ? '#52525b' : '#404040',
    };
};

export interface MonacoEditorProps {
    style?: React.CSSProperties;
    initialContent?: string;
    filename?: string;
    mode?: string;
    onModeChanged?: (mode: string) => void;
    fetchContent: (callback: () => Promise<string>) => void;
    onContentSaved: () => void;
    onFormat?: () => void;
}

export const getMonacoLanguage = (filename: string): string => {
    const name = (filename || '').toLowerCase();
    if (name.endsWith('.json') || name.endsWith('.jsonc') || name.endsWith('.json5')) return 'json';
    if (name.endsWith('.yml') || name.endsWith('.yaml')) return 'yaml';
    if (name.endsWith('.js') || name.endsWith('.mjs') || name.endsWith('.cjs') || name.endsWith('.jsx')) return 'javascript';
    if (name.endsWith('.ts') || name.endsWith('.tsx')) return 'typescript';
    if (name.endsWith('.py')) return 'python';
    if (name.endsWith('.sh') || name.endsWith('.bash') || name.endsWith('.zsh')) return 'shell';
    if (name.endsWith('.properties') || name.endsWith('.env') || name.endsWith('.ini') || name.endsWith('.cfg') || name.endsWith('.conf') || name.endsWith('.toml')) return 'ini';
    if (name.endsWith('.xml') || name.endsWith('.svg')) return 'xml';
    if (name.endsWith('.html') || name.endsWith('.htm')) return 'html';
    if (name.endsWith('.css') || name.endsWith('.scss') || name.endsWith('.less')) return 'css';
    if (name.endsWith('.md') || name.endsWith('.markdown')) return 'markdown';
    if (name.endsWith('.sql')) return 'sql';
    if (name.endsWith('.lua')) return 'lua';
    if (name.endsWith('.go')) return 'go';
    if (name.endsWith('.rs')) return 'rust';
    if (name.endsWith('.php') || name.endsWith('.phtml')) return 'php';
    if (name.endsWith('.java') || name.endsWith('.class')) return 'java';
    if (name.endsWith('.c') || name.endsWith('.h') || name.endsWith('.cpp') || name.endsWith('.hpp')) return 'cpp';
    if (name.endsWith('.bat') || name.endsWith('.cmd')) return 'bat';
    if (name.endsWith('.dockerfile') || name === 'dockerfile') return 'dockerfile';
    return 'plaintext';
};

export const MONACO_LANGUAGES = [
    { label: 'Plain Text', id: 'plaintext' },
    { label: 'JSON', id: 'json' },
    { label: 'YAML', id: 'yaml' },
    { label: 'JavaScript', id: 'javascript' },
    { label: 'TypeScript', id: 'typescript' },
    { label: 'Python', id: 'python' },
    { label: 'PHP', id: 'php' },
    { label: 'Shell Script', id: 'shell' },
    { label: 'Properties / INI / TOML', id: 'ini' },
    { label: 'XML', id: 'xml' },
    { label: 'HTML', id: 'html' },
    { label: 'CSS', id: 'css' },
    { label: 'Markdown', id: 'markdown' },
    { label: 'SQL', id: 'sql' },
    { label: 'Lua', id: 'lua' },
    { label: 'Go', id: 'go' },
    { label: 'Rust', id: 'rust' },
    { label: 'Java', id: 'java' },
    { label: 'C / C++', id: 'cpp' },
    { label: 'Batch / CMD', id: 'bat' },
    { label: 'Dockerfile', id: 'dockerfile' },
];

export default ({
    style,
    initialContent = '',
    filename = '',
    mode,
    fetchContent,
    onContentSaved,
    onModeChanged,
    onFormat,
}: MonacoEditorProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const editorRef = useRef<any>(null);
    const monacoRef = useRef<any>(null);
    const [isReady, setIsReady] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [retryCount, setRetryCount] = useState(0);
    const [wordWrap, setWordWrap] = useState<'on' | 'off'>('on');
    const [showMinimap, setShowMinimap] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true));
    const [isEmpty, setIsEmpty] = useState(!initialContent || initialContent.trim() === '');

    // Keep latest content & language in refs so async loader.init() never reads a stale empty closure
    const latestContentRef = useRef(initialContent);
    latestContentRef.current = initialContent;

    const detectedLanguage = useMemo(() => getMonacoLanguage(filename), [filename]);
    const activeLanguage = mode || detectedLanguage;
    const latestLanguageRef = useRef(activeLanguage);
    latestLanguageRef.current = activeLanguage;

    const onContentSavedRef = useRef(onContentSaved);
    useEffect(() => {
        onContentSavedRef.current = onContentSaved;
    }, [onContentSaved]);

    const onFormatRef = useRef(onFormat);
    useEffect(() => {
        onFormatRef.current = onFormat;
    }, [onFormat]);

    const fetchContentRef = useRef(fetchContent);
    useEffect(() => {
        fetchContentRef.current = fetchContent;
        if (editorRef.current) {
            fetchContent(() => Promise.resolve(editorRef.current.getValue()));
        }
    }, [fetchContent]);

    useEffect(() => {
        if (onModeChanged && !mode) {
            onModeChanged(detectedLanguage);
        }
    }, [detectedLanguage, onModeChanged, mode]);

    useEffect(() => {
        let isMounted = true;
        let editorInstance: any = null;
        let resizeObserver: ResizeObserver | null = null;
        let unsubTheme: (() => void) | null = null;
        setLoadError(null);

        loader.init().then((monaco) => {
            if (!isMounted || !containerRef.current) return;
            monacoRef.current = monaco;

            const applyMonacoTheme = (mode: ThemeMode) => {
                monaco.editor.defineTheme('votion-dark', {
                    base: 'vs-dark',
                    inherit: true,
                    rules: [
                        { token: 'comment', foreground: '656B6B', fontStyle: 'italic' },
                        { token: 'keyword', foreground: '10B981', fontStyle: 'bold' },
                        { token: 'string', foreground: 'F59E0B' },
                        { token: 'number', foreground: '38BDF8' },
                        { token: 'type', foreground: 'A78BFA' },
                        { token: 'delimiter', foreground: 'A0A0A0' },
                        { token: 'identifier', foreground: 'F3F4F6' },
                    ],
                    colors: buildMonacoThemeColors(mode),
                });
                monaco.editor.setTheme('votion-dark');
            };

            applyMonacoTheme(getActiveTheme());
            unsubTheme = subscribeThemeChange(applyMonacoTheme);

            // Create Monaco Editor Instance using the LATEST content/language refs
            const startContent = latestContentRef.current ?? '';
            editorInstance = monaco.editor.create(containerRef.current, {
                value: startContent,
                language: latestLanguageRef.current,
                theme: 'votion-dark',
                fontSize: 13,
                fontFamily: '"JetBrains Mono", Menlo, Monaco, "Courier New", monospace',
                fontLigatures: true,
                tabSize: 4,
                insertSpaces: true,
                lineNumbers: 'on',
                renderWhitespace: 'selection',
                automaticLayout: true,
                wordWrap: wordWrap,
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                cursorSmoothCaretAnimation: 'on',
                renderLineHighlight: 'all',
                renderLineHighlightOnlyWhenFocus: false,
                minimap: {
                    enabled: showMinimap,
                    side: 'right',
                },
                bracketPairColorization: {
                    enabled: true,
                },
                folding: true,
                foldingStrategy: 'indentation',
                showFoldingControls: 'always',
                matchBrackets: 'always',
                autoClosingBrackets: 'always',
                autoClosingQuotes: 'always',
                formatOnPaste: true,
                formatOnType: true,
                suggestOnTriggerCharacters: true,
                quickSuggestions: {
                    other: true,
                    comments: false,
                    strings: true,
                },
                contextmenu: true,
            });

            editorRef.current = editorInstance;
            setIsEmpty(!startContent || startContent.trim() === '');

            // Track content changes for empty-state placeholder
            editorInstance.onDidChangeModelContent(() => {
                const val = editorInstance.getValue();
                setIsEmpty(!val || val.trim() === '');
            });

            // Register Ctrl+S / Cmd+S save command
            editorInstance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
                onContentSavedRef.current?.();
            });

            // Register fetchContent callback for parent container
            fetchContentRef.current?.(() => Promise.resolve(editorInstance.getValue()));

            // Ensure Monaco measures correctly after transitions / webfont load
            const relayout = () => {
                if (isMounted && editorInstance) {
                    try {
                        editorInstance.layout();
                    } catch {
                        // ignore disposed layout calls
                    }
                }
            };
            requestAnimationFrame(relayout);
            const t1 = window.setTimeout(relayout, 120);
            if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
                resizeObserver = new ResizeObserver(relayout);
                resizeObserver.observe(containerRef.current);
            }
            if (typeof document !== 'undefined' && document.fonts?.ready) {
                document.fonts.ready.then(relayout);
            }

            setIsReady(true);

            return () => window.clearTimeout(t1);
        }).catch((err) => {
            console.error('Failed to initialize Monaco Editor:', err);
            if (isMounted) {
                setLoadError(err?.message || 'Could not load Monaco Editor engine.');
            }
        });

        return () => {
            isMounted = false;
            if (unsubTheme) {
                unsubTheme();
            }
            if (resizeObserver) {
                resizeObserver.disconnect();
            }
            if (editorInstance) {
                editorInstance.dispose();
                editorRef.current = null;
            }
        };
    }, [retryCount]);

    // Update content when initialContent changes
    useEffect(() => {
        if (editorRef.current && initialContent !== undefined) {
            if (editorRef.current.getValue() !== initialContent) {
                editorRef.current.setValue(initialContent);
            }
            setIsEmpty(!initialContent || initialContent.trim() === '');
        }
    }, [initialContent]);

    // Update language when activeLanguage changes
    useEffect(() => {
        if (editorRef.current && monacoRef.current) {
            const model = editorRef.current.getModel();
            if (model) {
                monacoRef.current.editor.setModelLanguage(model, activeLanguage);
            }
        }
    }, [activeLanguage]);

    const toggleWordWrap = () => {
        const next = wordWrap === 'on' ? 'off' : 'on';
        setWordWrap(next);
        if (editorRef.current) {
            editorRef.current.updateOptions({ wordWrap: next });
        }
    };

    const toggleMinimap = () => {
        const next = !showMinimap;
        setShowMinimap(next);
        if (editorRef.current) {
            editorRef.current.updateOptions({ minimap: { enabled: next } });
        }
    };

    const handleFormat = () => {
        if (onFormatRef.current) {
            onFormatRef.current();
        } else if (editorRef.current) {
            const action = editorRef.current.getAction('editor.action.formatDocument');
            if (action) {
                action.run();
            }
        }
    };

    return (
        <div className="gta-monaco-wrapper w-full flex flex-col bg-[#000000] border border-[#1F1F1F] rounded-md overflow-hidden" style={style}>
            {/* Monaco Header Toolbar */}
            <div className="gta-editor-toolbar bg-[#0A0A0A] border-b border-[#1F1F1F] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs select-none">
                <div className="flex items-center gap-2 min-w-0">
                    <svg className="w-3.5 h-3.5 text-[#a89fc0] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span className="text-[#f1eef8] font-mono text-xs truncate max-w-[160px] sm:max-w-xs">{filename || 'Untitled'}</span>
                </div>

                {/* Monaco Controls Toolbar */}
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={handleFormat}
                        className="gta-editor-tool-btn px-3 py-1 rounded-full text-xs font-sans font-medium text-[#A1A1AA] hover:text-[#FAFAFA] bg-[#0A0A0A] hover:bg-[#141414] border border-[#27272A] hover:border-[#3F3F46] transition-all cursor-pointer flex items-center gap-1.5"
                        title="Format Document (Shift+Alt+F)"
                    >
                        <svg className="w-3 h-3 text-[#a89fc0]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                        </svg>
                        <span>Format</span>
                    </button>
                    <button
                        type="button"
                        onClick={toggleWordWrap}
                        className={`gta-editor-tool-btn hidden md:flex px-3 py-1 rounded-full text-xs font-sans font-medium transition-all cursor-pointer border items-center gap-1.5 ${
                            wordWrap === 'on'
                                ? 'is-active bg-[#242424] border-[#3F3F46] text-[#F4F4F5]'
                                : 'bg-[#0A0A0A] border-[#27272A] text-[#71717A] hover:text-[#D4D4D4] hover:border-[#3F3F46]'
                        }`}
                        title="Toggle Word Wrap"
                    >
                        <svg className="w-3 h-3 text-[#a89fc0]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h11a4 4 0 014 4v0a4 4 0 01-4 4H7m0 0l3-3m-3 3l3 3" />
                        </svg>
                        <span>Wrap</span>
                    </button>
                    <button
                        type="button"
                        onClick={toggleMinimap}
                        className={`gta-editor-tool-btn hidden md:flex px-3 py-1 rounded-full text-xs font-sans font-medium transition-all cursor-pointer border items-center gap-1.5 ${
                            showMinimap
                                ? 'is-active bg-[#242424] border-[#3F3F46] text-[#F4F4F5]'
                                : 'bg-[#0A0A0A] border-[#27272A] text-[#71717A] hover:text-[#D4D4D4] hover:border-[#3F3F46]'
                        }`}
                        title="Toggle Minimap"
                    >
                        <svg className="w-3 h-3 text-[#a89fc0]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 4.5v15m9-15v15M3 6.75A2.25 2.25 0 015.25 4.5h13.5A2.25 2.25 0 0121 6.75v10.5a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 17.25V6.75z" />
                        </svg>
                        <span>Minimap</span>
                    </button>
                    <span className="gta-editor-kbd-hint hidden sm:inline-flex items-center gap-1.5 text-xs text-[#71717A] font-sans ml-1.5 select-none">
                        <kbd className="px-2 py-0.5 text-[10px] font-mono bg-[#111111] border border-[#27272A] rounded-full text-[#A1A1AA]">Ctrl+S</kbd>
                        <span>to save</span>
                    </span>
                </div>
            </div>

            {/* Editor Canvas */}
            <div className="gta-editor-well relative w-full h-[50dvh] sm:h-[calc(100vh-22rem)] min-h-[280px] sm:min-h-[440px]">
                {!isReady && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#0A0A0A] text-xs text-[#656B6B] font-mono z-10 px-4">
                        {loadError ? (
                            <div className="flex flex-col items-center gap-3 text-center">
                                <span className="text-amber-300">Editor failed to load: {loadError}</span>
                                <button
                                    type="button"
                                    onClick={() => setRetryCount((c) => c + 1)}
                                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
                                >
                                    Retry Editor
                                </button>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-zinc-400 animate-ping" />
                                <span>Initializing Monaco Editor engine…</span>
                            </div>
                        )}
                    </div>
                )}
                {isReady && isEmpty && (
                    <div className="absolute top-[3px] left-[62px] z-[1] pointer-events-none select-none text-[#52525B] font-mono text-[13px] leading-[19px] italic">
                        // Type or paste content here...
                    </div>
                )}
                <div ref={containerRef} className="w-full h-full" />
            </div>
        </div>
    );
};