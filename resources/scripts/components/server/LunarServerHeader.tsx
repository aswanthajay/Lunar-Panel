import React, { useMemo, useState } from 'react';
import useSWR from 'swr';
import { useHistory } from 'react-router-dom';
import { useUserRole } from '@/plugins/useUserRole';
import { ServerContext } from '@/state/server';
import getServers from '@/api/getServers';
import {
    getLunarShieldMeshKey,
    getLunarShieldRoleLabel,
    getLunarShieldRoleOrder,
    isLunarShieldServer,
} from '@/lib/lunarShieldMesh';
import PowerButtons from '@/components/server/console/PowerButtons';
import Can from '@/components/elements/Can';
import CopyOnClick from '@/components/elements/CopyOnClick';
import ServerStatusBox, { STATUS_CONFIG } from '@/components/elements/ServerStatusBox';
import { useIpBlur } from '@/lib/useIpBlur';
import ConnectAiModal from '@/components/server/ConnectAiModal';

export default () => {
    const history = useHistory();
    const { isAdmin, rootAdmin } = useUserRole();
    const server = ServerContext.useStoreState((state) => state.server.data);
    const status = ServerContext.useStoreState((state) => state.status.value) || 'offline';
    const isRestarting = ServerContext.useStoreState((state) => state.status.isRestarting);

    const isMeshServer = isLunarShieldServer(server);
    const { data: fleetResult } = useSWR(
        isMeshServer ? ['lunar-shield-mesh-peers'] : null,
        () => getServers({ page: 1, perPage: 50 }),
        { revalidateOnFocus: false }
    );

    const meshPeers = useMemo(() => {
        if (!server || !isMeshServer || !fleetResult?.items) return [];
        const myKey = getLunarShieldMeshKey(server);
        return fleetResult.items
            .filter((s) => isLunarShieldServer(s) && getLunarShieldMeshKey(s) === myKey)
            .sort((a, b) => getLunarShieldRoleOrder(a) - getLunarShieldRoleOrder(b));
    }, [server, isMeshServer, fleetResult]);

    const serverName    = server?.name || 'Service Instance';
    const serverShortId = server?.id || '';
    const serverId      = server?.internalId;
    const nodeName      = server?.node || 'Local Node';

    const primaryAlloc = server?.allocations?.find((a) => a.isDefault) ?? server?.allocations?.[0];
    const address = primaryAlloc ? `${primaryAlloc.alias || primaryAlloc.ip}:${primaryAlloc.port}` : 'No allocation';

    const currentKey = isRestarting ? 'restarting' : (status || 'offline').toLowerCase();
    const s = STATUS_CONFIG[currentKey] || STATUS_CONFIG.offline;

    const [copiedAddress, setCopiedAddress] = useState(false);
    const [isConnectAiOpen, setIsConnectAiOpen] = useState(false);
    const [ipBlurred, toggleIpBlur] = useIpBlur();

    const onCopyAddress = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!primaryAlloc) return;
        setCopiedAddress(true);
        setTimeout(() => setCopiedAddress(false), 2000);
    };

    return (
        <div className="gta-srv-header w-full mb-5 select-none">
            {/* Thin top accent line */}
            <div
                className="gta-srv-accent h-0.5 w-full transition-colors duration-500"
                style={{ backgroundColor: s.accent }}
            />

            {/* Main service bar */}
            <div className="gta-srv-bar bg-[#000000] border-x border-b border-[#1F1F1F] px-3 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-6">

                {/* LEFT: status + name */}
                <div className="gta-srv-left flex items-center gap-3 sm:gap-5 min-w-0 w-full sm:w-auto">
                    {/* Status Indicator + Short ID */}
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="gta-srv-status-pill inline-flex items-center">
                            <ServerStatusBox status={status} isRestarting={isRestarting} size="medium" />
                        </div>
                        <CopyOnClick text={serverShortId}>
                            <code
                                className="gta-srv-id inline-flex items-center gap-2 text-[13px] font-mono text-[#f8f6fc] shrink-0 cursor-pointer transition-colors tabular-nums font-medium"
                                style={{ fontFamily: 'var(--font-mono)' }}
                                title="Click to copy server ID"
                            >
                                <span className="text-[#9b93b8] text-[11px] font-semibold tracking-wider">ID</span>
                                <span className="text-[#f8f6fc]">{serverShortId}</span>
                            </code>
                        </CopyOnClick>
                    </div>

                    {/* Divider */}
                    <span className="gta-srv-divider w-px h-4 bg-[#1F1F1F] hidden sm:block shrink-0" />

                    {/* Name — editorial serif */}
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1
                                className="gta-srv-title text-[18px] sm:text-[22px] text-[#FFFFFF] font-semibold truncate m-0 font-sans tracking-tight leading-none"
                            >
                                {serverName}
                            </h1>
                        </div>

                        {/* Meta row */}
                        <div
                            className="flex flex-wrap items-center gap-2.5 mt-2.5 text-xs"
                        >
                            <div className="gta-srv-addr-well inline-flex items-center gap-2 max-w-full min-w-0">
                                <span
                                    className={`text-[#d6d0ea] font-mono text-[12px] tabular-nums transition-all duration-200 min-w-0 truncate max-w-[155px] sm:max-w-none ${
                                        ipBlurred && primaryAlloc ? 'blur-[5px] select-none' : ''
                                    }`}
                                    style={{ fontFamily: 'var(--font-mono)' }}
                                >
                                    {address}
                                </span>
                                {primaryAlloc && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleIpBlur();
                                        }}
                                        className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[#a89fc0] hover:text-[#ffffff] transition-colors cursor-pointer bg-transparent border-0 p-0"
                                        title={ipBlurred ? 'Show server IP' : 'Hide server IP'}
                                        aria-label={ipBlurred ? 'Show server IP' : 'Hide server IP'}
                                    >
                                        {ipBlurred ? (
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                            </svg>
                                        ) : (
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                                            </svg>
                                        )}
                                    </button>
                                )}
                                {primaryAlloc && (
                                    <CopyOnClick text={address}>
                                        <button
                                            type="button"
                                            onClick={onCopyAddress}
                                            className={`gta-srv-copy-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-all cursor-pointer group text-[12px] font-sans font-semibold select-none ${
                                                copiedAddress
                                                    ? 'text-[#34D399]'
                                                    : 'text-[#f1eef8] hover:text-[#FFFFFF]'
                                            }`}
                                            title="Copy server address"
                                        >
                                            {copiedAddress ? (
                                                <>
                                                    <svg className="w-3.5 h-3.5 text-[#34D399]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                    </svg>
                                                    <span>Copied</span>
                                                </>
                                            ) : (
                                                <>
                                                    <svg className="w-3.5 h-3.5 text-[#a89fc0] group-hover:text-[#ffffff] transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                    </svg>
                                                    <span>Copy</span>
                                                </>
                                            )}
                                        </button>
                                    </CopyOnClick>
                                )}
                            </div>
                            <span className="gta-srv-node-pill inline-flex items-center gap-1.5 text-[#a89fc0] text-[12px] font-medium">
                                <svg className="w-3.5 h-3.5 text-[#a89fc0] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                                <span>{nodeName}</span>
                            </span>
                        </div>
                    </div>
                </div>

                {/* RIGHT: power controls */}
                <div className="gta-srv-power flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    <Can action={['control.start', 'control.stop', 'control.restart']} matchAny>
                        <PowerButtons className="flex items-center gap-2" />
                    </Can>

                    {serverShortId && (
                        <>
                            <style>{`
                                @keyframes lunarGeminiBorder {
                                    0% { background-position: 0 0, 0% 50%; }
                                    50% { background-position: 0 0, 100% 50%; }
                                    100% { background-position: 0 0, 0% 50%; }
                                }
                                .lunar-gemini-btn {
                                    --gemini-bg: #141417;
                                    --gemini-bg-hover: #1c1c20;
                                    --gemini-shadow: 5px 5px 11px #050506, -4px -4px 10px #26262b;
                                    background:
                                        linear-gradient(var(--gemini-bg), var(--gemini-bg)) padding-box,
                                        linear-gradient(110deg, rgba(66,133,244,0.75), rgba(155,114,203,0.85), rgba(217,101,112,0.75), rgba(56,189,248,0.75), rgba(66,133,244,0.75)) border-box;
                                    background-size: 100% 100%, 300% 300%;
                                    background-origin: padding-box, border-box;
                                    background-clip: padding-box, border-box;
                                    animation: lunarGeminiBorder 5s linear infinite;
                                    border: 1px solid transparent;
                                    box-shadow: var(--gemini-shadow);
                                    color: #f4f4f5;
                                }
                                .lunar-gemini-btn:hover {
                                    background:
                                        linear-gradient(var(--gemini-bg-hover), var(--gemini-bg-hover)) padding-box,
                                        linear-gradient(110deg, #4285f4, #9b72cb, #d96570, #38bdf8, #4285f4) border-box;
                                    background-size: 100% 100%, 300% 300%;
                                    background-origin: padding-box, border-box;
                                    background-clip: padding-box, border-box;
                                    box-shadow: var(--gemini-shadow), 0 0 12px rgba(155,114,203,0.22);
                                    color: #ffffff;
                                }
                            `}</style>
                            <button
                                type="button"
                                onClick={() => setIsConnectAiOpen(true)}
                                className="lunar-gemini-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] text-[#f4f4f5] whitespace-nowrap shrink-0 transition-all cursor-pointer"
                                style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}
                                title="Connect Claude, Antigravity or Gemini via MCP"
                            >
                                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                    <defs>
                                        <linearGradient id="lunarGeminiSparkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stopColor="#60a5fa" />
                                            <stop offset="50%" stopColor="#a78bfa" />
                                            <stop offset="100%" stopColor="#f472b6" />
                                        </linearGradient>
                                    </defs>
                                    <path fill="url(#lunarGeminiSparkGrad)" d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10z" />
                                </svg>
                                <span>Connect AI</span>
                            </button>
                        </>
                    )}

                    {rootAdmin && isAdmin && serverId && (
                        <a
                            href={`/admin/servers/view/${serverId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="gta-srv-admin inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] text-[#909090] hover:text-[#A0A0A0] border border-[#1F1F1F] hover:border-[#2B2B2B] bg-[#000000] transition-colors no-underline"
                            style={{ fontFamily: 'var(--font-sans)', fontWeight: 500 }}
                        >
                            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z" />
                            </svg>
                            <span>Admin</span>
                        </a>
                    )}
                </div>
            </div>

            {meshPeers.length > 1 && (
                <div className="bg-[#07070c] border-x border-b border-[#1F1F1F] px-3 sm:px-6 py-2 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#9b93b8] mr-1">
                        Lunar Shield Mesh:
                    </span>
                    {meshPeers.map((peer) => {
                        const active = peer.id === server?.id;
                        return (
                            <button
                                key={peer.id}
                                type="button"
                                onClick={() => !active && history.push(`/server/${peer.id}`)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono transition-all cursor-pointer ${
                                    active
                                        ? 'bg-violet-500/25 text-violet-100 border border-violet-400/50 font-semibold'
                                        : 'bg-white/5 text-[#a89fc0] hover:text-white border border-white/10 hover:border-violet-400/40'
                                }`}
                            >
                                <span>{getLunarShieldRoleLabel(peer)}</span>
                                <span className="text-[10px] opacity-70">{peer.node}</span>
                            </button>
                        );
                    })}
                </div>
            )}
            {serverShortId && (
                <ConnectAiModal
                    isOpen={isConnectAiOpen}
                    onClose={() => setIsConnectAiOpen(false)}
                    serverId={serverShortId}
                    serverName={serverName}
                />
            )}
        </div>
    );
};
