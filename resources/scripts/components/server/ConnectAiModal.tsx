import React, { useEffect, useMemo, useState } from 'react';
import createApiKey from '@/api/account/createApiKey';
import { httpErrorToHuman } from '@/api/http';
import { getActiveTheme, subscribeThemeChange } from '@/lib/theme';

interface McpActivityEntry {
    id: string;
    tool: string;
    target: string;
    ok: boolean;
    ai_client?: string;
    ip?: string;
    country?: string;
    api_key_name?: string | null;
    duration_ms?: number;
    error?: string | null;
    at: string;
}

const formatRelative = (iso: string): string => {
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 5) return 'just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${Math.floor(diff / 3600)}h ago`;
};

const MCP_TOOLS = [
    'list_files',
    'read_file',
    'write_file',
    'edit_file',
    'create_directory',
    'rename_file',
    'delete_files',
    'read_console_tail',
    'send_console_command',
    'send_power_action',
    'get_server_status',
    'get_startup_variables',
];

interface Props {
    isOpen: boolean;
    onClose: () => void;
    serverId: string;
    serverName: string;
}

type ClientTab = 'prompt' | 'antigravity' | 'claude-code' | 'gemini-cli' | 'claude-desktop';

export default ({ isOpen, onClose, serverId, serverName }: Props) => {
    const [token, setToken] = useState('');
    const [loading, setLoading] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<ClientTab>('prompt');
    const [copied, setCopied] = useState(false);
    const [activity, setActivity] = useState<McpActivityEntry[]>([]);
    const [showActivity, setShowActivity] = useState(false);
    const [themeMode, setThemeMode] = useState(() => getActiveTheme());

    useEffect(() => subscribeThemeChange(setThemeMode), []);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;

        const poll = async () => {
            try {
                const res = await fetch(`/api/client/servers/${serverId}/mcp/activity`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (!res.ok) return;
                const data = await res.json();
                if (!cancelled && Array.isArray(data?.entries)) {
                    setActivity(data.entries);
                }
            } catch {
                // Silent poll failure
            }
        };

        poll();
        const timer = window.setInterval(poll, 3000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [isOpen, serverId]);

    const isGta6 = themeMode === 'gta6';
    const p = useMemo(
        () =>
            isGta6
                ? {
                      cardBg: 'rgba(25, 19, 37, 0.96)',
                      cardShadow: '0 28px 70px rgba(5, 3, 12, 0.85), 10px 10px 26px #0c0813, -6px -6px 18px rgba(40, 31, 60, 0.5)',
                      wellBg: 'rgba(16, 12, 26, 0.95)',
                      wellShadow: 'inset 5px 5px 12px #0c0813, inset -4px -4px 10px rgba(40, 31, 60, 0.4)',
                      pillBg: 'rgba(25, 19, 37, 0.95)',
                      pillActiveBg: '#1d1630',
                      pillShadow: '5px 5px 11px #0c0813, -4px -4px 10px #281f3c',
                      primaryBg: '#f8f6fc',
                      primaryText: '#0b0714',
                      border: 'rgba(255, 255, 255, 0.07)',
                      text: '#f8f6fc',
                      muted: '#a89fc0',
                      dim: '#7f7699',
                  }
                : {
                      cardBg: 'rgba(20, 20, 23, 0.97)',
                      cardShadow: '0 28px 70px rgba(0, 0, 0, 0.88), 10px 10px 26px #050506, -6px -6px 18px rgba(42, 42, 48, 0.42)',
                      wellBg: 'rgba(12, 12, 14, 0.96)',
                      wellShadow: 'inset 5px 5px 12px #040405, inset -4px -4px 10px rgba(42, 42, 48, 0.38)',
                      pillBg: 'rgba(20, 20, 23, 0.96)',
                      pillActiveBg: '#222227',
                      pillShadow: '5px 5px 11px #050506, -4px -4px 10px #26262b',
                      primaryBg: '#f4f4f5',
                      primaryText: '#0a0a0b',
                      border: 'rgba(255, 255, 255, 0.07)',
                      text: '#f4f4f5',
                      muted: '#a1a1aa',
                      dim: '#71717a',
                  },
        [isGta6]
    );

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://terminal.lunarcloud.in';
    const mcpUrl = `${origin}/api/client/servers/${serverId}/mcp`;
    const mcpName = `lunar-${serverId}`;
    const displayToken = token.trim() || '<YOUR_PTLC_API_KEY>';

    const mcpJson = useMemo(
        () =>
            JSON.stringify(
                {
                    mcpServers: {
                        [mcpName]: {
                            url: mcpUrl,
                            headers: {
                                Authorization: `Bearer ${displayToken}`,
                            },
                        },
                    },
                },
                null,
                2
            ),
        [mcpName, mcpUrl, displayToken]
    );

    const snippet = useMemo(() => {
        if (activeTab === 'prompt') {
            return `Add this Lunar Cloud MCP server to my global mcp_config.json\n(merge into mcpServers) and verify the connection & list its tools:\n\n\`\`\`json\n${mcpJson}\n\`\`\``;
        }
        if (activeTab === 'antigravity') {
            return mcpJson;
        }
        if (activeTab === 'claude-code') {
            return `claude mcp add --transport http ${mcpName} "${mcpUrl}" --header "Authorization: Bearer ${displayToken}"`;
        }
        if (activeTab === 'gemini-cli') {
            return `gemini mcp add --transport http ${mcpName} "${mcpUrl}" --header "Authorization: Bearer ${displayToken}"`;
        }
        return JSON.stringify(
            {
                mcpServers: {
                    [mcpName]: {
                        command: 'npx',
                        args: ['-y', 'mcp-remote', mcpUrl, '--header', `Authorization:Bearer ${displayToken}`],
                    },
                },
            },
            null,
            2
        );
    }, [activeTab, mcpJson, mcpName, mcpUrl, displayToken]);

    if (!isOpen) return null;

    const handleGenerateKey = async () => {
        setLoading(true);
        setError(null);
        setTestResult(null);
        try {
            const created = await createApiKey(`AI MCP (${serverName} - ${serverId})`, '');
            const fullToken = created.secretToken.startsWith('ptlc_')
                ? created.secretToken
                : `${created.identifier}${created.secretToken}`;
            setToken(fullToken);
        } catch (err) {
            setError(httpErrorToHuman(err));
        } finally {
            setLoading(false);
        }
    };

    const handleTestMcp = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            };
            if (token.trim()) {
                headers.Authorization = `Bearer ${token.trim()}`;
            }
            const res = await fetch(mcpUrl, {
                method: 'POST',
                headers,
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
            });
            const data = await res.json();
            const count = data?.result?.tools?.length;
            if (res.ok && typeof count === 'number') {
                setTestResult({ ok: true, msg: `Connected! ${count} MCP tools ready.` });
            } else {
                setTestResult({ ok: false, msg: data?.error?.message || `HTTP ${res.status}` });
            }
        } catch (err: any) {
            setTestResult({ ok: false, msg: err?.message || 'Connection test failed.' });
        } finally {
            setTesting(false);
        }
    };

    const handleCopy = async () => {
        await navigator.clipboard.writeText(snippet);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
    };

    return (
        <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
            onClick={onClose}
        >
            <div
                className="w-full max-w-2xl rounded-[28px] p-5 sm:p-6 my-auto backdrop-blur-xl transition-all"
                style={{
                    background: p.cardBg,
                    border: `1px solid ${p.border}`,
                    boxShadow: p.cardShadow,
                    color: p.text,
                    fontFamily: 'var(--font-sans)',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-4 pb-4 mb-5" style={{ borderBottom: `1px solid ${p.border}` }}>
                    <div className="min-w-0">
                        <div
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono font-semibold uppercase tracking-[0.12em] mb-2"
                            style={{
                                background: p.wellBg,
                                boxShadow: p.wellShadow,
                                border: `1px solid ${p.border}`,
                                color: p.muted,
                            }}
                        >
                            <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                <defs>
                                    <linearGradient id="mcpModalSparkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                        <stop offset="0%" stopColor="#60a5fa" />
                                        <stop offset="50%" stopColor="#a78bfa" />
                                        <stop offset="100%" stopColor="#f472b6" />
                                    </linearGradient>
                                </defs>
                                <path fill="url(#mcpModalSparkGrad)" d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10z" />
                            </svg>
                            <span>MCP Server Connector</span>
                        </div>
                        <h2
                            className="text-xl sm:text-2xl font-bold uppercase tracking-wide m-0"
                            style={{ fontFamily: "'Oswald', 'Inter', sans-serif", color: '#ffffff' }}
                        >
                            Connect Claude, Antigravity or Gemini
                        </h2>
                        <p className="text-xs mt-1 mb-0 leading-relaxed" style={{ color: p.muted }}>
                            Generate a key and copy the prompt into your AI client for{' '}
                            <code className="font-mono font-semibold text-white">{serverName}</code>.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:text-white"
                        style={{
                            background: p.pillBg,
                            border: `1px solid ${p.border}`,
                            boxShadow: p.pillShadow,
                            color: p.muted,
                        }}
                        aria-label="Close Connect AI modal"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.1}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                {/* Step 1: API Token */}
                <div
                    className="rounded-[20px] p-4 mb-5 space-y-3"
                    style={{
                        background: p.wellBg,
                        border: `1px solid ${p.border}`,
                        boxShadow: p.wellShadow,
                    }}
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold flex items-center gap-2" style={{ color: p.text }}>
                            <span
                                className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-mono font-bold"
                                style={{ background: p.primaryBg, color: p.primaryText }}
                            >
                                1
                            </span>
                            <span>Client API Key</span>
                            <code className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06]" style={{ color: p.muted }}>
                                ptlc_…
                            </code>
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={testing}
                                onClick={handleTestMcp}
                                className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                                style={{
                                    background: p.pillBg,
                                    border: `1px solid ${p.border}`,
                                    boxShadow: p.pillShadow,
                                    color: p.text,
                                }}
                            >
                                {testing ? 'Testing…' : 'Test MCP'}
                            </button>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={handleGenerateKey}
                                className="px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer disabled:opacity-50 transition-all"
                                style={{
                                    background: p.primaryBg,
                                    color: p.primaryText,
                                    border: 'none',
                                    boxShadow: p.pillShadow,
                                }}
                            >
                                {loading ? 'Generating…' : 'Generate AI Key'}
                            </button>
                        </div>
                    </div>

                    <input
                        type="text"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="Click 'Generate AI Key' or paste an existing ptlc_… key"
                        className="w-full rounded-full px-4 py-2.5 text-xs font-mono text-white outline-none transition-colors"
                        style={{
                            background: 'rgba(0, 0, 0, 0.35)',
                            border: `1px solid ${p.border}`,
                        }}
                    />

                    {error && <div className="text-xs text-rose-400 font-mono">{error}</div>}
                    {token && !error && (
                        <div className="text-[11px] font-mono text-[#10e8a8] flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#10e8a8]" />
                            Key ready — copy the snippet below into your AI client.
                        </div>
                    )}
                    {testResult && (
                        <div className={`text-[11px] font-mono flex items-center gap-1.5 ${testResult.ok ? 'text-[#10e8a8]' : 'text-amber-300'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${testResult.ok ? 'bg-[#10e8a8]' : 'bg-amber-300'}`} />
                            {testResult.msg}
                        </div>
                    )}
                </div>

                {/* Step 2: Client Tabs (single sleek scrollable pill tray) */}
                <div className="mb-3">
                    <div
                        className="inline-flex items-center gap-1 p-1.5 rounded-full overflow-x-auto max-w-full"
                        style={{
                            background: p.wellBg,
                            border: `1px solid ${p.border}`,
                            boxShadow: p.wellShadow,
                        }}
                    >
                        {(
                            [
                                ['prompt', '1-Click Prompt'],
                                ['antigravity', 'Antigravity JSON'],
                                ['claude-code', 'Claude Code'],
                                ['gemini-cli', 'Gemini CLI'],
                                ['claude-desktop', 'Claude Desktop'],
                            ] as [ClientTab, string][]
                        ).map(([key, label]) => {
                            const active = activeTab === key;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setActiveTab(key)}
                                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-all border-0"
                                    style={
                                        active
                                            ? {
                                                  background: p.pillActiveBg,
                                                  color: '#ffffff',
                                                  boxShadow: p.pillShadow,
                                              }
                                            : {
                                                  background: 'transparent',
                                                  color: p.muted,
                                              }
                                    }
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Snippet Well */}
                <div
                    className="relative rounded-[20px] p-4 mb-4"
                    style={{
                        background: p.wellBg,
                        border: `1px solid ${p.border}`,
                        boxShadow: p.wellShadow,
                    }}
                >
                    <button
                        type="button"
                        onClick={handleCopy}
                        className="absolute top-3 right-3 px-3.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-all"
                        style={
                            copied
                                ? {
                                      background: '#10e8a8',
                                      color: '#05100c',
                                      border: 'none',
                                  }
                                : {
                                      background: p.pillBg,
                                      color: p.text,
                                      border: `1px solid ${p.border}`,
                                      boxShadow: p.pillShadow,
                                  }
                        }
                    >
                        {copied ? '✓ Copied' : 'Copy'}
                    </button>
                    <pre
                        className="m-0 pr-20 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre"
                        style={{ color: p.text }}
                    >
                        {snippet}
                    </pre>
                </div>

                {/* Live MCP Activity Feed */}
                <div
                    className="rounded-[18px] overflow-hidden"
                    style={{
                        background: p.wellBg,
                        border: `1px solid ${p.border}`,
                        boxShadow: p.wellShadow,
                    }}
                >
                    <button
                        type="button"
                        onClick={() => setShowActivity((v) => !v)}
                        className="w-full px-4 py-3 flex items-center justify-between text-xs font-mono bg-transparent border-0 cursor-pointer"
                        style={{ color: p.text }}
                    >
                        <span className="inline-flex items-center gap-2">
                            <span
                                className={`inline-block w-2 h-2 rounded-full ${
                                    activity.length > 0 ? 'bg-[#10e8a8] animate-pulse' : 'bg-zinc-600'
                                }`}
                            />
                            <span className="font-semibold">Live MCP Activity</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/[0.08]" style={{ color: p.muted }}>
                                {activity.length}
                            </span>
                        </span>
                        <span className="text-[11px]" style={{ color: p.dim }}>
                            {showActivity ? 'Hide' : activity[0] ? `${activity[0].tool} ${activity[0].target}`.trim() : 'Waiting'}
                        </span>
                    </button>

                    {showActivity && (
                        <div className="max-h-40 overflow-y-auto px-4 py-2.5 space-y-2" style={{ borderTop: `1px solid ${p.border}` }}>
                            {activity.length === 0 ? (
                                <div className="text-[11px] font-mono py-1" style={{ color: p.dim }}>
                                    No AI tool calls recorded yet for this server.
                                </div>
                            ) : (
                                activity.map((entry) => (
                                    <div
                                        key={entry.id}
                                        className="text-[11px] font-mono py-1.5 border-b border-white/[0.05] last:border-b-0"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="min-w-0 truncate">
                                                <span className={entry.ok ? 'text-[#10e8a8] mr-1.5' : 'text-rose-400 mr-1.5'}>
                                                    {entry.ok ? '●' : '✕'}
                                                </span>
                                                <span className="text-white font-semibold">{entry.tool}</span>
                                                {entry.target && (
                                                    <span className="ml-1.5" style={{ color: p.muted }}>
                                                        {entry.target}
                                                    </span>
                                                )}
                                            </span>
                                            <span className="shrink-0" style={{ color: p.dim }}>
                                                {typeof entry.duration_ms === 'number' ? `${entry.duration_ms}ms · ` : ''}
                                                {formatRelative(entry.at)}
                                            </span>
                                        </div>
                                        {(entry.ai_client || entry.ip || entry.error) && (
                                            <div className="pl-3.5 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]" style={{ color: p.dim }}>
                                                {entry.ai_client && <span style={{ color: p.muted }}>{entry.ai_client}</span>}
                                                {entry.ip && (
                                                    <span>
                                                        {entry.ip}
                                                        {entry.country ? ` (${entry.country})` : ''}
                                                    </span>
                                                )}
                                                {entry.error && (
                                                    <span className="text-rose-400/90 truncate max-w-full">{entry.error}</span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                {/* Compact Tool Pills */}
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-wider mr-1" style={{ color: p.dim }}>
                        Tools:
                    </span>
                    {MCP_TOOLS.map((t) => (
                        <code
                            key={t}
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.04]"
                            style={{ color: p.muted, border: `1px solid ${p.border}` }}
                        >
                            {t}
                        </code>
                    ))}
                </div>
            </div>
        </div>
    );
};
