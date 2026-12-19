import React, { useState } from 'react';
import { useUserRole } from '@/plugins/useUserRole';
import { ServerContext } from '@/state/server';
import PowerButtons from '@/components/server/console/PowerButtons';
import Can from '@/components/elements/Can';
import CopyOnClick from '@/components/elements/CopyOnClick';
import ServerStatusBox, { STATUS_CONFIG } from '@/components/elements/ServerStatusBox';

export default () => {
    const { isAdmin, rootAdmin } = useUserRole();
    const server = ServerContext.useStoreState((state) => state.server.data);
    const status = ServerContext.useStoreState((state) => state.status.value) || 'offline';
    const isRestarting = ServerContext.useStoreState((state) => state.status.isRestarting);

    const serverName    = server?.name || 'Service Instance';
    const serverShortId = server?.id || '';
    const serverId      = server?.internalId;
    const nodeName      = server?.node || 'Local Node';

    const primaryAlloc = server?.allocations?.find((a) => a.isDefault) ?? server?.allocations?.[0];
    const address = primaryAlloc ? `${primaryAlloc.alias || primaryAlloc.ip}:${primaryAlloc.port}` : 'No allocation';

    const currentKey = isRestarting ? 'restarting' : (status || 'offline').toLowerCase();
    const s = STATUS_CONFIG[currentKey] || STATUS_CONFIG.offline;

    const [copiedAddress, setCopiedAddress] = useState(false);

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
                                className="gta-srv-id inline-flex items-center gap-1.5 text-[11px] font-mono text-[#a89fc0] hover:text-[#ffffff] bg-[#0A0A0A] hover:bg-[#141414] border border-[#1F1F1F] px-2 py-0.5 rounded shrink-0 cursor-pointer transition-colors tabular-nums font-medium"
                                style={{ fontFamily: 'var(--font-mono)' }}
                                title="Click to copy server ID"
                            >
                                <span className="text-[#7d7494] text-[10px] font-semibold">ID</span>
                                <span className="text-[#f1eef8]">{serverShortId}</span>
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
                            <div className="gta-srv-addr-well inline-flex items-center gap-2.5">
                                <span className="text-[#d6d0ea] font-mono text-[12px] tabular-nums" style={{ fontFamily: 'var(--font-mono)' }}>
                                    {address}
                                </span>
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
        </div>
    );
};
