import React, { useEffect, useMemo, useState } from 'react';
import createApiKey from '@/api/account/createApiKey';
import { httpErrorToHuman } from '@/api/http';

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
            return `Add this Lunar Cloud MCP server to my global mcp_config.json (merge into mcpServers) and verify the connection & list its tools:\n\n\`\`\`json\n${mcpJson}\n\`\`\``;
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={onClose}
        >
            <div
                className="w-full max-w-2xl rounded-2xl border border-violet-500/30 bg-[#0b0914] p-5 sm:p-6 shadow-2xl text-white"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                        <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-500/15 text-violet-300 border border-violet-500/30 mb-1.5">
                            MCP SERVER CONNECTOR
                        </div>
                        <h2 className="text-lg font-semibold text-white m-0">
                            Connect Claude, Antigravity or Gemini
                        </h2>
                        <p className="text-xs text-[#94a3b8] mt-1 mb-0">
                            1. Generate a key &rarr; 2. Copy the <strong>1-Click Paste Prompt</strong> into Antigravity or Claude for{' '}
                            <code className="text-violet-300">{serverName}</code>.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-2.5 py-1 rounded-lg text-xs font-mono text-[#94a3b8] hover:text-white bg-white/5 border border-white/10 cursor-pointer"
                    >
                        Close
                    </button>
                </div>

                {/* Step 1: API Token */}
                <div className="rounded-xl border border-white/10 bg-[#120f1e] p-3.5 mb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-mono font-semibold text-[#e2e8f0]">
                            1. Client API Key (<code>ptlc_...</code>)
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={testing}
                                onClick={handleTestMcp}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-mono bg-white/5 hover:bg-white/10 text-[#cbd5e1] border border-white/15 cursor-pointer disabled:opacity-50"
                            >
                                {testing ? 'Testing...' : 'Test MCP'}
                            </button>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={handleGenerateKey}
                                className="px-3 py-1.5 rounded-lg text-xs font-mono font-semibold bg-violet-600/30 hover:bg-violet-600/45 text-violet-100 border border-violet-400/40 cursor-pointer disabled:opacity-50"
                            >
                                {loading ? 'Generating...' : 'Generate New AI Key'}
                            </button>
                        </div>
                    </div>
                    <input
                        type="text"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="Click 'Generate New AI Key' or paste an existing ptlc_... key"
                        className="w-full rounded-lg border border-white/10 bg-[#08060f] px-3 py-2 text-xs font-mono text-white outline-none focus:border-violet-400/60"
                    />
                    {error && <div className="text-xs text-red-400 mt-2 font-mono">{error}</div>}
                    {token && (
                        <div className="text-[11px] text-emerald-400 mt-1.5 font-mono">
                            Key generated! Copy the 1-Click Paste Prompt below and paste it directly into Antigravity or Claude.
                        </div>
                    )}
                    {testResult && (
                        <div className={`text-[11px] mt-1.5 font-mono ${testResult.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                            {testResult.msg}
                        </div>
                    )}
                </div>

                {/* Step 2: Client Tabs */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {(
                        [
                            ['prompt', '1-Click Paste Prompt'],
                            ['antigravity', 'Antigravity / Cursor JSON'],
                            ['claude-code', 'Claude Code CLI'],
                            ['gemini-cli', 'Gemini CLI'],
                            ['claude-desktop', 'Claude Desktop (npx)'],
                        ] as [ClientTab, string][]
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setActiveTab(key)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition-colors ${
                                activeTab === key
                                    ? 'bg-violet-500/25 text-white border border-violet-400/50 font-semibold'
                                    : 'bg-white/5 text-[#94a3b8] hover:text-white border border-white/10'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                <div className="relative rounded-xl border border-white/10 bg-[#07050c] p-3.5">
                    <button
                        type="button"
                        onClick={handleCopy}
                        className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-white/10 hover:bg-white/20 text-white border border-white/15 cursor-pointer"
                    >
                        {copied ? 'Copied!' : 'Copy'}
                    </button>
                    <pre className="m-0 pr-16 text-xs font-mono text-[#e2e8f0] overflow-x-auto whitespace-pre-wrap break-all">
                        {snippet}
                    </pre>
                </div>

                {/* Live MCP Activity Feed (compact, zero theme impact) */}
                <div className="mt-3 rounded-xl border border-white/10 bg-[#0d0a16]">
                    <button
                        type="button"
                        onClick={() => setShowActivity((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs font-mono text-[#cbd5e1] bg-transparent border-0 cursor-pointer"
                    >
                        <span className="inline-flex items-center gap-2">
                            <span
                                className={`inline-block w-1.5 h-1.5 rounded-full ${
                                    activity.length > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
                                }`}
                            />
                            <span>Live MCP Activity</span>
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/10 text-violet-200">
                                {activity.length}
                            </span>
                        </span>
                        <span className="text-[11px] text-[#64748b]">
                            {showActivity ? 'Hide' : activity[0] ? `${activity[0].tool} ${activity[0].target}`.trim() : 'Waiting'}
                        </span>
                    </button>
                    {showActivity && (
                        <div className="border-t border-white/5 max-h-36 overflow-y-auto px-3 py-2 space-y-1.5">
                            {activity.length === 0 ? (
                                <div className="text-[11px] font-mono text-[#64748b] py-1">
                                    No AI tool calls recorded yet for this server.
                                </div>
                            ) : (
                                activity.map((entry) => (
                                    <div
                                        key={entry.id}
                                        className="text-[11px] font-mono py-1 border-b border-white/5 last:border-b-0"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="min-w-0 truncate">
                                                <span className={entry.ok ? 'text-emerald-400 mr-1.5' : 'text-red-400 mr-1.5'}>
                                                    {entry.ok ? '●' : '✕'}
                                                </span>
                                                <span className="text-violet-200">{entry.tool}</span>
                                                {entry.target && (
                                                    <span className="text-[#94a3b8] ml-1.5">{entry.target}</span>
                                                )}
                                            </span>
                                            <span className="text-[#64748b] shrink-0">
                                                {typeof entry.duration_ms === 'number' ? `${entry.duration_ms}ms · ` : ''}
                                                {formatRelative(entry.at)}
                                            </span>
                                        </div>
                                        {(entry.ai_client || entry.ip || entry.error) && (
                                            <div className="pl-3.5 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#64748b]">
                                                {entry.ai_client && <span className="text-violet-300/80">{entry.ai_client}</span>}
                                                {entry.ip && (
                                                    <span>
                                                        {entry.ip}
                                                        {entry.country ? ` (${entry.country})` : ''}
                                                    </span>
                                                )}
                                                {entry.error && (
                                                    <span className="text-red-400/90 truncate max-w-full">{entry.error}</span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>

                <div className="mt-3 text-[11px] font-mono text-[#64748b]">
                    MCP Tools: <code>list_files</code>, <code>read_file</code>, <code>write_file</code>,{' '}
                    <code>edit_file</code>, <code>create_directory</code>, <code>rename_file</code>,{' '}
                    <code>delete_files</code>, <code>read_console_tail</code>, <code>send_console_command</code>,{' '}
                    <code>send_power_action</code>, <code>get_server_status</code>, <code>get_startup_variables</code>.
                </div>
            </div>
        </div>
    );
};
