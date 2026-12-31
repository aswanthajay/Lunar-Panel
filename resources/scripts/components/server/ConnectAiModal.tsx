import React, { useMemo, useState } from 'react';
import createApiKey from '@/api/account/createApiKey';
import { httpErrorToHuman } from '@/api/http';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    serverId: string;
    serverName: string;
}

type ClientTab = 'antigravity' | 'claude-code' | 'gemini-cli' | 'claude-desktop';

export default ({ isOpen, onClose, serverId, serverName }: Props) => {
    const [token, setToken] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<ClientTab>('antigravity');
    const [copied, setCopied] = useState(false);

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://terminal.lunarcloud.in';
    const mcpUrl = `${origin}/api/client/servers/${serverId}/mcp`;
    const mcpName = `lunar-${serverId}`;
    const displayToken = token.trim() || '<YOUR_PTLC_API_KEY>';

    const snippet = useMemo(() => {
        if (activeTab === 'antigravity') {
            return JSON.stringify(
                {
                    mcpServers: {
                        [mcpName]: {
                            serverUrl: mcpUrl,
                            headers: {
                                Authorization: `Bearer ${displayToken}`,
                            },
                        },
                    },
                },
                null,
                2
            );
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
    }, [activeTab, mcpName, mcpUrl, displayToken]);

    if (!isOpen) return null;

    const handleGenerateKey = async () => {
        setLoading(true);
        setError(null);
        try {
            const created = await createApiKey(`AI MCP (${serverName} - ${serverId})`, '');
            setToken(created.secretToken);
        } catch (err) {
            setError(httpErrorToHuman(err));
        } finally {
            setLoading(false);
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
                            Give your AI assistant secure MCP access to read/edit files, inspect console logs, and run commands on{' '}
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
                        <button
                            type="button"
                            disabled={loading}
                            onClick={handleGenerateKey}
                            className="px-3 py-1.5 rounded-lg text-xs font-mono font-semibold bg-violet-600/30 hover:bg-violet-600/45 text-violet-100 border border-violet-400/40 cursor-pointer disabled:opacity-50"
                        >
                            {loading ? 'Generating...' : 'Generate New AI Key'}
                        </button>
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
                            Key generated! Copy your config below — this secret token is only shown once.
                        </div>
                    )}
                </div>

                {/* Step 2: Client Tabs */}
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                    {(
                        [
                            ['antigravity', 'Antigravity / Cursor'],
                            ['claude-code', 'Claude Code CLI'],
                            ['gemini-cli', 'Gemini CLI'],
                            ['claude-desktop', 'Claude Desktop'],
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

                <div className="mt-3 text-[11px] font-mono text-[#64748b]">
                    MCP Tools: <code>list_files</code>, <code>read_file</code>, <code>write_file</code>,{' '}
                    <code>create_directory</code>, <code>rename_file</code>, <code>delete_files</code>,{' '}
                    <code>read_console_tail</code>, <code>send_console_command</code>, <code>send_power_action</code>,{' '}
                    <code>get_server_status</code>, <code>get_startup_variables</code>.
                </div>
            </div>
        </div>
    );
};
