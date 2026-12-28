import React, { useState, useMemo, useEffect, useCallback } from 'react';
import useSWR from 'swr';
import { useUserRole } from '@/plugins/useUserRole';
import { useHistory } from 'react-router-dom';
import http, { PaginatedResult } from '@/api/http';
import { Server } from '@/api/server/getServer';
import getServers, { getFleetStats, FleetStats, NodeStats } from '@/api/getServers';
import { ProductActionModal } from './product-panels/ProductActionModal';
import CopyOnClick from '@/components/elements/CopyOnClick';
import { getTickets, Ticket } from '@/api/tickets';
import { formatDistanceToNow } from 'date-fns';
import { useStoreState } from '@/state/hooks';
import getServerResourceUsage, { ServerPowerState, ServerStats } from '@/api/server/getServerResourceUsage';
import { bytesToString } from '@/lib/formatters';
import ServerStatusBox from '@/components/elements/ServerStatusBox';
import AdminInfrastructureMap from '@/components/dashboard/AdminInfrastructureMap';
import DashboardFleetSorter from '@/components/dashboard/DashboardFleetSorter';
import { setCachedServer, prefetchServerChunk } from '@/lib/serverCache';
import {
    getLunarShieldMeshKey,
    getLunarShieldMeshTitle,
    getLunarShieldRoleOrder,
    isLunarShieldServer,
} from '@/lib/lunarShieldMesh';

const formatRelativeTime = (timestamp?: string) => {
    if (!timestamp) return '';
    try {
        return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
    } catch {
        return timestamp;
    }
};

const formatDateDisplay = (dateString?: string | null) => {
    if (!dateString || dateString.toLowerCase() === 'never') return 'None pending';
    try {
        const clean = dateString.includes('T') ? dateString.split('T')[0] : dateString;
        const [yyyy, mm, dd] = clean.split('-');
        if (yyyy && mm && dd) {
            const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
            return d.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
            });
        }
        return dateString;
    } catch {
        return dateString;
    }
};

const formatEventName = (event?: string, description?: string | null) => {
    if (description) return description;
    if (!event) return 'Activity logged';
    const eventMap: Record<string, string> = {
        'auth:login': 'Account logged in',
        'auth:success': 'Authentication successful',
        'auth:checkpoint': 'Two-factor checkpoint passed',
        'auth:register': 'New account registered',
        'server:power.start': 'Server instance started',
        'server:power.stop': 'Server instance stopped',
        'server:power.restart': 'Server instance restarted',
        'server:power.kill': 'Server instance killed',
        'server:file.upload': 'File uploaded to server',
        'server:file.delete': 'File deleted from server',
        'server:file.write': 'File edited on server',
        'server:backup.create': 'Server backup created',
        'server:backup.delete': 'Server backup deleted',
        'server:command': 'Console command executed',
        'server:reinstall': 'Server reinstalled',
        'account:profile.update': 'Profile updated',
        'account:password.update': 'Password changed',
        'account:email.update': 'Email address changed',
        'account:api-key.create': 'API credential generated',
        'account:api-key.delete': 'API credential revoked',
    };
    if (eventMap[event]) return eventMap[event];
    return event.replace(/[:._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

interface Props {
    servers: PaginatedResult<Server>;
    page?: number;
    onPageSelect?: (page: number) => void;
    rootAdmin?: boolean;
    showOnlyAdmin?: boolean;
    setShowOnlyAdmin?: any;
}

interface ServerCardProps {
    server: Server;
    currentStatus?: string;
    onOpenDetails: (server: Server) => void;
    onStatusUpdate?: (uuid: string, status: ServerPowerState | 'suspended' | 'installing' | 'offline') => void;
}

const LunarServerCard: React.FC<ServerCardProps> = ({ server, currentStatus, onOpenDetails, onStatusUpdate }) => {
    const history = useHistory();
    const primaryAlloc = server.allocations?.[0];
    const host = primaryAlloc?.alias || primaryAlloc?.ip;
    const port = primaryAlloc?.port;
    const isSuspended = server.status === 'suspended' || server.isNodeUnderMaintenance;
    const isInstalling = server.status === 'installing' || server.status === 'restoring_backup';

    const [stats, setStats] = useState<ServerStats | null>(null);
    const [isChecking, setIsChecking] = useState(!isSuspended && !isInstalling && !currentStatus);

    useEffect(() => {
        if (isSuspended) {
            onStatusUpdate?.(server.uuid, 'suspended');
            return;
        }
        if (isInstalling) {
            onStatusUpdate?.(server.uuid, 'installing');
            return;
        }

        let isMounted = true;
        getServerResourceUsage(server.uuid)
            .then((data) => {
                if (isMounted) {
                    setStats(data);
                    setIsChecking(false);
                    const effectiveStatus =
                        data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0)
                            ? 'running'
                            : data.status;
                    onStatusUpdate?.(server.uuid, effectiveStatus);
                }
            })
            .catch(() => {
                if (isMounted) {
                    setIsChecking(false);
                    onStatusUpdate?.(server.uuid, 'offline');
                }
            });

        const timer = setInterval(() => {
            getServerResourceUsage(server.uuid)
                .then((data) => {
                    if (isMounted) {
                        setStats(data);
                        const effectiveStatus =
                            data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0)
                                ? 'running'
                                : data.status;
                        onStatusUpdate?.(server.uuid, effectiveStatus);
                    }
                })
                .catch(() => undefined);
        }, 20000);

        return () => {
            isMounted = false;
            clearInterval(timer);
        };
    }, [server.uuid, isSuspended, isInstalling]);

    const activeStatus = stats?.status || currentStatus;

    let statusKey = 'offline';
    let footerState = 'Stopped';
    let footerDot = 'bg-zinc-500';

    if (isSuspended || activeStatus === 'suspended') {
        statusKey = 'suspended';
        footerState = 'Action Required';
        footerDot = 'bg-red-500';
    } else if (isInstalling || activeStatus === 'installing') {
        statusKey = 'installing';
        footerState = 'Provisioning';
        footerDot = 'bg-blue-500';
    } else if (isChecking && !stats && !currentStatus) {
        statusKey = 'syncing';
        footerState = 'Querying Daemon';
        footerDot = 'bg-zinc-500';
    } else if (activeStatus === 'running' || (activeStatus === 'starting' && (stats?.memoryUsageInBytes ?? 0) > 0)) {
        statusKey = 'running';
        footerState = 'Operational';
        footerDot = 'bg-emerald-500';
    } else if (activeStatus === 'starting') {
        statusKey = 'starting';
        footerState = 'Booting Engine';
        footerDot = 'bg-emerald-500';
    } else if (activeStatus === 'restarting') {
        statusKey = 'restarting';
        footerState = 'Restarting Engine';
        footerDot = 'bg-amber-500';
    } else if (activeStatus === 'stopping') {
        statusKey = 'stopping';
        footerState = 'Shutting Down';
        footerDot = 'bg-amber-500';
    } else {
        statusKey = 'offline';
        footerState = 'Stopped / Standby';
        footerDot = 'bg-zinc-500';
    }

    const isBooting = statusKey === 'starting' || statusKey === 'syncing' || statusKey === 'installing';
    const isTelemetryAwaiting = isBooting && (!stats || stats.memoryUsageInBytes === 0);

    const isLive =
        (statusKey === 'running' || statusKey === 'starting' || statusKey === 'restarting') &&
        !!stats &&
        stats.memoryUsageInBytes > 0;

    const cpuDisplay = isLive ? `${stats.cpuUsagePercent.toFixed(1)}%` : '0%';
    const cpuBar = isLive ? Math.min(100, (stats.cpuUsagePercent / (server.limits.cpu || 100)) * 100) : 0;

    const memoryDisplay = isLive ? bytesToString(stats.memoryUsageInBytes) : '0 MB';
    const memoryBar = isLive
        ? Math.min(100, (stats.memoryUsageInBytes / (server.limits.memory * 1024 * 1024 || 1)) * 100)
        : 0;

    const diskDisplay =
        stats && stats.diskUsageInBytes > 0
            ? bytesToString(stats.diskUsageInBytes)
            : server.limits.disk > 0
            ? `${server.limits.disk} MB`
            : 'Unlimited';
    const diskBar =
        stats && server.limits.disk > 0
            ? Math.min(100, (stats.diskUsageInBytes / (server.limits.disk * 1024 * 1024)) * 100)
            : 0;

    return (
        <div className='gta-server-card bg-[#050505] hover:bg-[#0A0A0A] p-5 rounded-xl border border-[#1F1F1F] hover:border-[#383838] transition-all duration-150 flex flex-col justify-between group relative shadow-lg w-full'>
            <div>
                {/* Header: Title & Accurate Status Box */}
                <div className='flex items-start justify-between gap-3 mb-3'>
                    <div className='min-w-0 flex-1'>
                        <h3 className='gta-server-title text-base font-sans font-semibold text-white truncate m-0 tracking-tight'>
                            {server.name}
                        </h3>
                        <div className='flex items-center gap-2 mt-1'>
                            <span className='text-[11px] font-mono text-[#A0A0A0]'>
                                Node: {server.node || 'Local Node'}
                            </span>
                            <span className='text-[#383838] text-xs'>&bull;</span>
                            <span className='text-[11px] font-mono text-[#6B7280]'>{server.id}</span>
                        </div>
                    </div>

                    {/* Accurate Status Box */}
                    <ServerStatusBox status={statusKey} size='small' />
                </div>

                {/* Endpoint Address */}
                {host && (
                    <div className='mb-4'>
                        <CopyOnClick text={`${host}:${port}`}>
                            <div className='gta-endpoint-pill inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] font-mono text-xs text-white cursor-pointer transition-all duration-100 active:scale-95'>
                                <span>
                                    {host}:{port}
                                </span>
                                <svg
                                    className='w-3 h-3 text-[#6B7280]'
                                    fill='none'
                                    stroke='currentColor'
                                    viewBox='0 0 24 24'
                                >
                                    <path
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                        strokeWidth='2'
                                        d='M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z'
                                    />
                                </svg>
                            </div>
                        </CopyOnClick>
                    </div>
                )}

                {/* 3-Column Resource Limits & Real-time Usage */}
                <div className='grid grid-cols-3 gap-3 py-3 border-t border-[#141414] text-xs font-mono mb-4'>
                    <div>
                        <span className='text-[10px] font-semibold text-[#6B7280] uppercase tracking-wider block'>
                            CPU {stats?.status === 'running' ? 'Load' : 'Limit'}
                        </span>
                        <span className='gta-card-metric text-sm font-bold text-white mt-0.5 block truncate'>
                            {isTelemetryAwaiting ? (
                                <span className='text-[#A0A0A0] font-normal animate-pulse inline-flex items-center gap-1'>
                                    <span>--</span>
                                    <span className='text-2xs text-[#6B7280]'>/ {server.limits.cpu}%</span>
                                </span>
                            ) : (
                                <>
                                    {cpuDisplay}{' '}
                                    <span className='text-2xs text-[#6B7280] font-normal'>/ {server.limits.cpu}%</span>
                                </>
                            )}
                        </span>
                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden mt-1.5'>
                            {isTelemetryAwaiting ? (
                                <div className='h-full bg-[#2563eb]/40 rounded-full animate-pulse w-full' />
                            ) : (
                                <div
                                    className='h-full bg-[#2563eb] rounded-full transition-all duration-300'
                                    style={{ width: `${cpuBar}%` }}
                                />
                            )}
                        </div>
                    </div>
                    <div>
                        <span className='text-[10px] font-semibold text-[#6B7280] uppercase tracking-wider block'>
                            Memory
                        </span>
                        <span className='gta-card-metric text-sm font-bold text-white mt-0.5 block truncate'>
                            {isTelemetryAwaiting ? (
                                <span className='text-[#A0A0A0] font-normal animate-pulse inline-flex items-center gap-1'>
                                    <span>--</span>
                                </span>
                            ) : (
                                memoryDisplay
                            )}
                        </span>
                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden mt-1.5'>
                            {isTelemetryAwaiting ? (
                                <div className='h-full bg-[#8b5cf6]/40 rounded-full animate-pulse w-full' />
                            ) : (
                                <div
                                    className='h-full bg-[#8b5cf6] rounded-full transition-all duration-300'
                                    style={{ width: `${memoryBar}%` }}
                                />
                            )}
                        </div>
                    </div>
                    <div>
                        <span className='text-[10px] font-semibold text-[#6B7280] uppercase tracking-wider block'>
                            Storage
                        </span>
                        <span className='gta-card-metric text-sm font-bold text-white mt-0.5 block truncate'>
                            {isTelemetryAwaiting && (!stats || stats.diskUsageInBytes === 0) ? (
                                <span className='text-[#A0A0A0] font-normal animate-pulse inline-flex items-center gap-1'>
                                    <span>--</span>
                                </span>
                            ) : (
                                diskDisplay
                            )}
                        </span>
                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden mt-1.5'>
                            {isTelemetryAwaiting && (!stats || stats.diskUsageInBytes === 0) ? (
                                <div className='h-full bg-[#f59e0b]/40 rounded-full animate-pulse w-full' />
                            ) : (
                                <div
                                    className='h-full bg-[#f59e0b] rounded-full transition-all duration-300'
                                    style={{ width: `${diskBar}%` }}
                                />
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Card Actions Footer */}
            <div className='w-full flex items-center justify-between gap-2 pt-3.5 border-t border-[#141414] mt-auto'>
                <div className='flex items-center gap-1.5 text-[11px] font-mono text-[#A0A0A0] min-w-0 truncate'>
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${footerDot}`} />
                    <span className='truncate'>{footerState}</span>
                </div>

                <div className='flex items-center gap-2 shrink-0'>
                    {server.isFiveM && (server as any).txadminUrl && (
                        <a
                            href={(server as any).txadminUrl}
                            target='_blank'
                            rel='noopener noreferrer'
                            onClick={(e) => e.stopPropagation()}
                            className='px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-all duration-150 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 bg-[#10B981]/10 hover:bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30 group'
                            title={`Open txAdmin web panel on port ${(server as any).txadminPort || 40120}`}
                        >
                            <svg
                                className='w-3 h-3 text-[#10B981] group-hover:scale-110 transition-transform'
                                fill='none'
                                viewBox='0 0 24 24'
                                stroke='currentColor'
                                strokeWidth={2}
                            >
                                <path
                                    strokeLinecap='round'
                                    strokeLinejoin='round'
                                    d='M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14'
                                />
                            </svg>
                            <span>txAdmin</span>
                        </a>
                    )}

                    <button
                        type='button'
                        onClick={() => onOpenDetails(server)}
                        className='gta-details-btn px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-all duration-150 inline-flex items-center justify-center whitespace-nowrap shrink-0 bg-[#0A0A0A] text-[#EDEDED] hover:text-white border border-[#1F1F1F] hover:bg-[#141414] hover:border-[#383838]'
                    >
                        Details
                    </button>

                    <button
                        type='button'
                        onMouseEnter={() => {
                            setCachedServer(server);
                            prefetchServerChunk();
                        }}
                        onClick={() => {
                            setCachedServer(server);
                            history.push(`/server/${server.id}`);
                        }}
                        className='gta-pill-cta px-3 py-1.5 rounded-md bg-[#FFFFFF] hover:bg-[#EAEAEA] text-[#0A0A0A] text-xs font-semibold transition-all cursor-pointer border border-[#E5E5E5] shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98]'
                    >
                        <span>Console</span>
                        <svg
                            className='w-3.5 h-3.5 shrink-0 text-[#0A0A0A]'
                            fill='none'
                            viewBox='0 0 24 24'
                            stroke='currentColor'
                            strokeWidth={2}
                        >
                            <path strokeLinecap='round' strokeLinejoin='round' d='M14 5l7 7m0 0l-7 7m7-7H3' />
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    );
};

interface ServerTableRowProps {
    server: Server;
    currentStatus?: string;
    onOpenDetails: (server: Server) => void;
    onStatusUpdate?: (uuid: string, status: ServerPowerState | 'suspended' | 'installing' | 'offline') => void;
}

const LunarServerTableRow: React.FC<ServerTableRowProps> = ({
    server,
    currentStatus,
    onOpenDetails,
    onStatusUpdate,
}) => {
    const history = useHistory();
    const primaryAlloc = server.allocations?.[0];
    const host = primaryAlloc?.alias || primaryAlloc?.ip;
    const port = primaryAlloc?.port;
    const isSuspended = server.status === 'suspended' || server.isNodeUnderMaintenance;
    const isInstalling = server.status === 'installing' || server.status === 'restoring_backup';

    const [stats, setStats] = useState<ServerStats | null>(null);
    const [isChecking, setIsChecking] = useState(!isSuspended && !isInstalling && !currentStatus);

    useEffect(() => {
        if (isSuspended) {
            onStatusUpdate?.(server.uuid, 'suspended');
            return;
        }
        if (isInstalling) {
            onStatusUpdate?.(server.uuid, 'installing');
            return;
        }

        let isMounted = true;
        getServerResourceUsage(server.uuid)
            .then((data) => {
                if (isMounted) {
                    setStats(data);
                    setIsChecking(false);
                    const effectiveStatus =
                        data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0)
                            ? 'running'
                            : data.status;
                    onStatusUpdate?.(server.uuid, effectiveStatus);
                }
            })
            .catch(() => {
                if (isMounted) {
                    setIsChecking(false);
                    onStatusUpdate?.(server.uuid, 'offline');
                }
            });

        const timer = setInterval(() => {
            getServerResourceUsage(server.uuid)
                .then((data) => {
                    if (isMounted) {
                        setStats(data);
                        const effectiveStatus =
                            data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0)
                                ? 'running'
                                : data.status;
                        onStatusUpdate?.(server.uuid, effectiveStatus);
                    }
                })
                .catch(() => undefined);
        }, 20000);

        return () => {
            isMounted = false;
            clearInterval(timer);
        };
    }, [server.uuid, isSuspended, isInstalling]);

    const activeStatus = stats?.status || currentStatus;

    let statusKey = 'offline';
    let footerDot = 'bg-zinc-500';

    if (isSuspended || activeStatus === 'suspended') {
        statusKey = 'suspended';
        footerDot = 'bg-red-500';
    } else if (isInstalling || activeStatus === 'installing') {
        statusKey = 'installing';
        footerDot = 'bg-blue-500';
    } else if (isChecking && !stats && !currentStatus) {
        statusKey = 'syncing';
        footerDot = 'bg-zinc-500';
    } else if (activeStatus === 'running' || (activeStatus === 'starting' && (stats?.memoryUsageInBytes ?? 0) > 0)) {
        statusKey = 'running';
        footerDot = 'bg-emerald-500';
    } else if (activeStatus === 'starting') {
        statusKey = 'starting';
        footerDot = 'bg-emerald-500';
    } else if (activeStatus === 'restarting') {
        statusKey = 'restarting';
        footerDot = 'bg-amber-500';
    } else if (activeStatus === 'stopping') {
        statusKey = 'stopping';
        footerDot = 'bg-amber-500';
    } else {
        statusKey = 'offline';
        footerDot = 'bg-zinc-500';
    }

    const isBooting = statusKey === 'starting' || statusKey === 'syncing' || statusKey === 'installing';
    const isTelemetryAwaiting = isBooting && (!stats || stats.memoryUsageInBytes === 0);

    const isLive =
        (statusKey === 'running' || statusKey === 'starting' || statusKey === 'restarting') &&
        !!stats &&
        stats.memoryUsageInBytes > 0;
    const cpuDisplay = isTelemetryAwaiting
        ? '--'
        : isLive
        ? `${stats.cpuUsagePercent.toFixed(1)}%`
        : `${server.limits.cpu}%`;
    const memDisplay = isTelemetryAwaiting
        ? '--'
        : isLive
        ? bytesToString(stats.memoryUsageInBytes)
        : bytesToString(server.limits.memory * 1024 * 1024);
    const diskDisplay =
        isTelemetryAwaiting && (!stats || stats.diskUsageInBytes === 0)
            ? '--'
            : stats && stats.diskUsageInBytes > 0
            ? bytesToString(stats.diskUsageInBytes)
            : `${server.limits.disk} MB`;

    return (
        <tr className='border-b border-[#141414] hover:bg-[#0A0A0A] transition-colors group'>
            {/* Status */}
            <td className='py-3 px-3.5 whitespace-nowrap w-[95px]'>
                <div className='flex items-center gap-2'>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${footerDot}`} />
                    <ServerStatusBox status={statusKey} size='small' />
                </div>
            </td>

            {/* Instance & Node */}
            <td className='py-3 px-3.5 min-w-[160px] max-w-[220px]'>
                <div className='font-sans font-semibold text-white truncate text-xs' title={server.name}>
                    {server.name}
                </div>
                <div className='flex items-center gap-1.5 text-[11px] font-mono text-[#71717A] mt-0.5 truncate'>
                    <span className='text-[#A0A0A0]'>{server.id}</span>
                    <span>&bull;</span>
                    <span className='truncate'>{server.node || 'Local Node'}</span>
                </div>
            </td>

            {/* IP / Port */}
            <td className='py-3 px-3.5 whitespace-nowrap min-w-[130px]'>
                {host ? (
                    <CopyOnClick text={`${host}:${port}`}>
                        <span className='gta-row-address inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0A0A0A] border border-[#1F1F1F] group-hover:border-[#2D2D2D] text-white font-mono text-[11px] cursor-pointer hover:text-blue-400 transition-colors'>
                            <span>
                                {host}:{port}
                            </span>
                            <svg
                                className='w-2.5 h-2.5 text-[#6B7280]'
                                fill='none'
                                stroke='currentColor'
                                viewBox='0 0 24 24'
                            >
                                <path
                                    strokeLinecap='round'
                                    strokeLinejoin='round'
                                    strokeWidth='2'
                                    d='M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z'
                                />
                            </svg>
                        </span>
                    </CopyOnClick>
                ) : (
                    <span className='text-[#525252] text-xs font-mono'>—</span>
                )}
            </td>

            {/* Limits / Resources */}
            <td className='py-3 px-3.5 whitespace-nowrap min-w-[185px]'>
                <div className='flex items-center gap-3 text-[11px] font-mono'>
                    <span className='text-[#93C5FD]' title='CPU Limit / Usage'>
                        {cpuDisplay}
                    </span>
                    <span className='text-[#383838]'>&bull;</span>
                    <span className='text-[#C4B5FD]' title='Memory Limit / Usage'>
                        {memDisplay}
                    </span>
                    <span className='text-[#383838]'>&bull;</span>
                    <span className='text-[#FCD34D]' title='Disk Limit / Usage'>
                        {diskDisplay}
                    </span>
                </div>
            </td>

            {/* Actions */}
            <td className='gta-table-sticky py-3 px-3.5 whitespace-nowrap text-right sticky right-0 bg-[#050505] group-hover:bg-[#0A0A0A] z-10 min-w-[170px] transition-colors shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.5)]'>
                <div className='inline-flex items-center justify-end gap-1.5'>
                    {server.isFiveM && (server as any).txadminUrl && (
                        <a
                            href={(server as any).txadminUrl}
                            target='_blank'
                            rel='noopener noreferrer'
                            onClick={(e) => e.stopPropagation()}
                            className='px-2 py-1 rounded text-[11px] font-semibold transition-all inline-flex items-center gap-1 bg-[#10B981]/10 hover:bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30'
                            title={`Open txAdmin on port ${(server as any).txadminPort || 40120}`}
                        >
                            txAdmin
                        </a>
                    )}
                    <button
                        type='button'
                        onClick={() => onOpenDetails(server)}
                        className='gta-details-btn px-2.5 py-1 rounded text-[11px] font-medium transition-all bg-[#0A0A0A] text-[#EDEDED] hover:text-white border border-[#1F1F1F] hover:bg-[#141414] hover:border-[#383838] cursor-pointer'
                    >
                        Details
                    </button>
                    <button
                        type='button'
                        onMouseEnter={() => {
                            setCachedServer(server);
                            prefetchServerChunk();
                        }}
                        onClick={() => {
                            setCachedServer(server);
                            history.push(`/server/${server.id}`);
                        }}
                        className='gta-pill-cta px-2.5 py-1 rounded bg-[#FFFFFF] hover:bg-[#EAEAEA] text-[#0A0A0A] text-[11px] font-semibold transition-all inline-flex items-center gap-1 cursor-pointer border border-[#E5E5E5] shadow-sm active:scale-[0.98]'
                    >
                        Console &rarr;
                    </button>
                </div>
            </td>
        </tr>
    );
};

export default ({ servers, onPageSelect }: Props) => {
    const history = useHistory();
    const { isAdmin } = useUserRole();
    const user = useStoreState((state) => state.user.data);
    const serverList = servers?.items || [];
    const pagination = servers?.pagination;
    const [selectedServer, setSelectedServer] = useState<Server | null>(null);
    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [openMeshKey, setOpenMeshKey] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
    const [adminDisplayMode, setAdminDisplayMode] = useState<'map' | 'instances' | 'explorer'>('map');

    // Dynamic operations hub state
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [ticketsLoading, setTicketsLoading] = useState(true);
    const [activityLogs, setActivityLogs] = useState<any[]>([]);
    const [activityLoading, setActivityLoading] = useState(true);
    const [serverStatuses, setServerStatuses] = useState<Record<string, string>>({});

    const handleStatusUpdate = useCallback((uuid: string, status: string) => {
        setServerStatuses((prev) => {
            if (prev[uuid] === status) return prev;
            return { ...prev, [uuid]: status };
        });
    }, []);

    const fullServerList = serverList;

    // Fetch live fleet statistics from backend (server-cached, near-zero CPU overhead)
    const { data: fleetStats } = useSWR<FleetStats>(
        ['/api/client/stats', isAdmin],
        () => getFleetStats(isAdmin ? 'admin-all' : undefined),
        { refreshInterval: 15000 }
    );

    // Synchronize fleet-wide server power statuses from backend
    useEffect(() => {
        if (fleetStats?.statuses && Object.keys(fleetStats.statuses).length > 0) {
            setServerStatuses((prev) => ({ ...fleetStats.statuses, ...prev }));
        }
    }, [fleetStats?.statuses]);

    useEffect(() => {
        let isMounted = true;

        getTickets(isAdmin ? { admin: true } : undefined)
            .then((data) => {
                if (isMounted) {
                    setTickets(data || []);
                    setTicketsLoading(false);
                }
            })
            .catch(() => {
                if (isMounted) setTicketsLoading(false);
            });

        http.get('/api/client/account/activity', { params: { per_page: 3 } })
            .then(({ data }) => {
                if (isMounted) {
                    setActivityLogs(data?.data || []);
                    setActivityLoading(false);
                }
            })
            .catch(() => {
                if (isMounted) setActivityLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [isAdmin]);

    const openTickets = useMemo(() => {
        return (tickets || []).filter((t) => t.status !== 'closed');
    }, [tickets]);

    const serversWithExpiry = useMemo(() => {
        return serverList
            .filter((s: any) => s.expires_at && s.expires_at !== 'never')
            .sort((a: any, b: any) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime());
    }, [serverList]);

    const nextDueDate = useMemo(() => {
        const next = serversWithExpiry[0];
        return next ? formatDateDisplay((next as any).expires_at) : 'None pending';
    }, [serversWithExpiry]);

    const suspendedServers = useMemo(() => {
        return serverList.filter((s) => s.status === 'suspended');
    }, [serverList]);

    const telemetry = useMemo(() => {
        let totalCpu = fleetStats?.cpu ?? 0;
        let totalMemory = fleetStats?.memory ?? 0;
        let totalDisk = fleetStats?.disk ?? 0;

        if (!fleetStats) {
            fullServerList.forEach((server) => {
                totalCpu += server.limits.cpu || 0;
                totalMemory += server.limits.memory || 0;
                totalDisk += server.limits.disk || 0;
            });
        }

        // Aggregate running servers across the fleet by combining backend stats with verified live statuses
        const runningUuids = new Set<string>();

        if (fleetStats?.statuses) {
            Object.entries(fleetStats.statuses).forEach(([uuid, status]) => {
                if (status === 'running' || status === 'starting') {
                    runningUuids.add(uuid);
                }
            });
        }

        Object.entries(serverStatuses).forEach(([uuid, status]) => {
            if (status === 'running' || status === 'starting') {
                runningUuids.add(uuid);
            } else if (status === 'offline' || status === 'stopped' || status === 'suspended') {
                runningUuids.delete(uuid);
            }
        });

        const runningCount = Math.max(runningUuids.size, fleetStats?.running ?? 0);
        const totalInstances = fleetStats?.total ?? pagination?.total ?? fullServerList.length;

        return {
            totalInstances,
            runningCount,
            totalCpu,
            totalMemory,
            totalDisk,
        };
    }, [fullServerList, serverStatuses, fleetStats, pagination]);

    const clusterNodes: NodeStats[] = useMemo(() => {
        if (fleetStats?.nodes && fleetStats.nodes.length > 0) {
            return fleetStats.nodes.map((node) => {
                if (node.status === 'online') return node;
                // If any server belonging to this node is running, the node daemon is confirmed alive and operational!
                const hasRunningServer = fullServerList.some(
                    (s) =>
                        (s.node === node.name || (s as any).node_id === node.id) &&
                        (serverStatuses[s.uuid] === 'running' || serverStatuses[s.uuid] === 'starting')
                );
                if (hasRunningServer) {
                    return { ...node, status: 'online' as const };
                }
                return node;
            });
        }
        const nodeMap = new Map<string, { id: number; name: string; servers_count: number }>();
        fullServerList.forEach((s) => {
            const name = s.node || 'Primary Node';
            if (!nodeMap.has(name)) {
                nodeMap.set(name, { id: nodeMap.size + 1, name, servers_count: 0 });
            }
            nodeMap.get(name)!.servers_count += 1;
        });
        return Array.from(nodeMap.values()).map((n) => ({
            id: n.id,
            name: n.name,
            fqdn: n.name,
            scheme: 'https',
            location: 'Cluster',
            status: 'online' as const,
            maintenance_mode: false,
            servers_count: n.servers_count,
            memory: 0,
            disk: 0,
        }));
    }, [fleetStats?.nodes, fullServerList, serverStatuses]);

    const nodesOnlineCount = clusterNodes.filter((n) => n.status === 'online').length;
    const nodesTotalCount = Math.max(clusterNodes.length, 1);

    const fleetTotalServers = fleetStats?.total ?? pagination?.total ?? fullServerList.length;
    const fleetRunningServers = telemetry.runningCount;
    const fleetSuspendedServers = fleetStats?.suspended ?? suspendedServers.length;
    const fleetInstallingServers =
        fleetStats?.installing ?? fullServerList.filter((s) => s.status === 'installing').length;
    const fleetOfflineServers = Math.max(
        0,
        fleetTotalServers - fleetRunningServers - fleetSuspendedServers - fleetInstallingServers
    );

    const filteredServers = useMemo(() => {
        if (!searchQuery.trim()) return serverList;
        const q = searchQuery.toLowerCase();
        return serverList.filter(
            (s) =>
                s.name.toLowerCase().includes(q) ||
                s.id.toLowerCase().includes(q) ||
                (s.node && s.node.toLowerCase().includes(q))
        );
    }, [serverList, searchQuery]);

    const { regularServers, lunarShieldMeshes } = useMemo(() => {
        const regular: Server[] = [];
        const groups = new Map<string, Server[]>();

        for (const s of filteredServers) {
            if (!isLunarShieldServer(s)) {
                regular.push(s);
                continue;
            }
            const key = getLunarShieldMeshKey(s);
            const list = groups.get(key) || [];
            list.push(s);
            groups.set(key, list);
        }

        const meshes: Array<{ key: string; title: string; servers: Server[] }> = [];
        groups.forEach((list, key) => {
            if (list.length <= 1) {
                regular.push(...list);
            } else {
                const sorted = [...list].sort((a, b) => getLunarShieldRoleOrder(a) - getLunarShieldRoleOrder(b));
                meshes.push({
                    key,
                    title: getLunarShieldMeshTitle(sorted),
                    servers: sorted,
                });
            }
        });

        return { regularServers: regular, lunarShieldMeshes: meshes };
    }, [filteredServers]);

    const activeMesh = useMemo(
        () => lunarShieldMeshes.find((m) => m.key === openMeshKey) || null,
        [lunarShieldMeshes, openMeshKey]
    );
    const displayedServers = regularServers;

    // CPU core calculations & overcommit factor
    const allocatedCores = telemetry.totalCpu / 100;
    const allocatedCoresFormatted = allocatedCores >= 10 ? Math.round(allocatedCores) : allocatedCores.toFixed(1);
    const clusterVcpus = Math.max(12, nodesTotalCount * 12);
    const overcommitRatio = telemetry.totalCpu / (clusterVcpus * 100);
    const cpuPhysicalFillPercent = Math.min(100, Math.round((telemetry.totalCpu / (clusterVcpus * 100)) * 100));

    // RAM ceiling calculation
    const totalNodeRamMb = clusterNodes.reduce((acc, n) => acc + (n.memory || 0), 0);
    const rawUsedRamGb = telemetry.totalMemory / 1024;
    let maxRamGb = totalNodeRamMb > 0 ? Math.round(totalNodeRamMb / 1024) : 0;
    if (maxRamGb < rawUsedRamGb) {
        const ramTiers = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
        maxRamGb = ramTiers.find((t) => t > rawUsedRamGb) || Math.ceil(rawUsedRamGb / 128) * 128;
    }
    const usedRamGbFormatted = rawUsedRamGb.toFixed(1);
    const ramFillPercent = Math.min(100, Math.round((rawUsedRamGb / maxRamGb) * 100));

    // Storage ceiling calculation
    const totalNodeDiskMb = clusterNodes.reduce((acc, n) => acc + (n.disk || 0), 0);
    const rawUsedDiskGb = telemetry.totalDisk / 1024;
    let maxDiskGb = totalNodeDiskMb > 0 ? Math.round(totalNodeDiskMb / 1024) : 0;
    if (maxDiskGb < rawUsedDiskGb) {
        const diskTiers = [500, 1000, 1024, 2000, 2048, 4000, 4096, 8000, 8192, 16000];
        maxDiskGb = diskTiers.find((t) => t > rawUsedDiskGb) || Math.ceil(rawUsedDiskGb / 1024) * 1024;
    }
    const usedDiskGbFormatted = rawUsedDiskGb.toFixed(1);
    const maxDiskGbFormatted = maxDiskGb.toLocaleString();
    const diskFillPercent = Math.min(100, Math.round((rawUsedDiskGb / maxDiskGb) * 100));

    return (
        <div className={`w-full font-sans select-none ${isAdmin && adminDisplayMode === 'map' ? 'pb-0' : 'pb-12'}`}>
            {/* Header: Editorial Page title with SangBleu / Newsreader serif */}
            <div
                className={`flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#1F1F1F] ${
                    isAdmin && adminDisplayMode === 'map' ? 'mb-2 pb-2' : 'mb-7 pb-5'
                }`}
            >
                <div>
                    <h1
                        className={`page-heading font-serif font-medium text-white tracking-[0.015em] antialiased m-0 ${
                            isAdmin && adminDisplayMode === 'map' ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                        }`}
                    >
                        {isAdmin ? 'Admin Infrastructure Overview' : 'My Servers & Bots'}
                    </h1>
                    <p
                        className={`text-[#A0A0A0] font-sans m-0 leading-relaxed ${
                            isAdmin && adminDisplayMode === 'map' ? 'text-[11px] mt-0.5' : 'text-xs mt-1.5'
                        }`}
                    >
                        {isAdmin
                            ? 'Live cluster telemetry, node capacity, and provisioned instances & bots across the entire fleet.'
                            : 'Live telemetry, resource utilization, and management for your active servers, bots, and application containers.'}
                    </p>
                </div>

                <div className='flex flex-wrap items-center gap-2 sm:gap-2.5'>
                    {isAdmin && (
                        <div className='gta-view-switcher flex items-center bg-[#0A0A0A] border border-[#1F1F1F] p-0.5 rounded-lg mr-1'>
                            <button
                                type='button'
                                onClick={() => setAdminDisplayMode('map')}
                                className={`gta-view-btn px-2.5 py-1 rounded text-xs font-mono transition-all cursor-pointer border-none ${
                                    adminDisplayMode === 'map'
                                        ? 'is-active bg-[#1F1F1F] text-white font-semibold shadow-sm'
                                        : 'bg-transparent text-[#8A8A8A] hover:text-white'
                                }`}
                                title='World Map & Cluster Telemetry'
                            >
                                Map Overview
                            </button>
                            <button
                                type='button'
                                onClick={() => setAdminDisplayMode('instances')}
                                className={`gta-view-btn px-2.5 py-1 rounded text-xs font-mono transition-all cursor-pointer border-none ${
                                    adminDisplayMode === 'instances'
                                        ? 'is-active bg-[#1F1F1F] text-white font-semibold shadow-sm'
                                        : 'bg-transparent text-[#8A8A8A] hover:text-white'
                                }`}
                                title='Instance Fleet List'
                            >
                                Instances List
                            </button>
                            <button
                                type='button'
                                onClick={() => setAdminDisplayMode('explorer')}
                                className={`gta-view-btn px-2.5 py-1 rounded text-xs font-mono transition-all cursor-pointer border-none ${
                                    adminDisplayMode === 'explorer'
                                        ? 'is-active bg-[#1F1F1F] text-white font-semibold shadow-sm'
                                        : 'bg-transparent text-[#8A8A8A] hover:text-white'
                                }`}
                                title='Sort Servers by Node, Storage, RAM, CPU & Expiry'
                            >
                                Fleet Sorter
                            </button>
                        </div>
                    )}
                    <button
                        type='button'
                        onClick={() => {
                            if (isAdmin && adminDisplayMode === 'map') {
                                setAdminDisplayMode('instances');
                            } else {
                                history.push('/instances');
                            }
                        }}
                        className='gta-pill-cta px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-all duration-150 inline-flex items-center justify-center gap-1.5 bg-[#0A0A0A] text-[#EDEDED] border border-[#1F1F1F] hover:bg-[#141414] hover:border-[#383838] shadow-sm'
                    >
                        <span>
                            {isAdmin && adminDisplayMode === 'map' ? 'View All Instances' : 'View Instances & Bots'}
                        </span>
                        <svg
                            className='w-3.5 h-3.5 shrink-0'
                            fill='none'
                            viewBox='0 0 24 24'
                            stroke='currentColor'
                            strokeWidth={2}
                        >
                            <path strokeLinecap='round' strokeLinejoin='round' d='M14 5l7 7m0 0l-7 7m7-7H3' />
                        </svg>
                    </button>
                </div>
            </div>

            {/* Main Content Layout */}
            {isAdmin && adminDisplayMode === 'map' ? (
                <div className='w-full'>
                    <AdminInfrastructureMap
                        fleet={fleetStats}
                        onViewInstances={() => setAdminDisplayMode('instances')}
                    />
                </div>
            ) : isAdmin && adminDisplayMode === 'explorer' ? (
                <div className='w-full'>
                    <DashboardFleetSorter
                        initialServers={servers?.items || []}
                        fleetStats={fleetStats}
                    />
                </div>
            ) : (
                <div className='flex flex-col lg:flex-row gap-6 items-start'>
                    {/* ---------- LEFT: TELEMETRY & INSTANCES ---------- */}
                    <section className='flex-1 min-w-0 w-full space-y-6'>
                        {/* Node & Game Telemetry */}
                        <div>
                            {/* 1. Cluster Telemetry Header - Unboxed plain-text label with thin bottom divider */}
                            <div className='flex items-center pb-3 mb-4 border-b border-[#1F1F1F]'>
                                <div className='flex flex-wrap items-center gap-2 sm:gap-2.5'>
                                    <h2 className='font-sans font-semibold text-sm text-white tracking-tight m-0'>
                                        {isAdmin ? 'Cluster Telemetry' : 'Resource Allocation'}
                                    </h2>
                                    <span className='text-[#52525B] text-xs select-none'>/</span>
                                    <span className='text-[11px] font-mono text-[#A0A0A0]'>
                                        {isAdmin ? 'Production Fleet' : 'My Instances & Bots'}
                                    </span>
                                </div>
                            </div>

                            {/* Discrete telemetry stat cards (1 level of container nesting) */}
                            <div className='gta-overview-kpi-grid grid grid-cols-2 md:grid-cols-4 gap-3.5'>
                                {/* Stat 1: Online Instances */}
                                <div className='gta-overview-kpi-card p-4 rounded-xl bg-[#080808] border border-[#1F1F1F] flex flex-col justify-between'>
                                    <div>
                                        <span className='text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block'>
                                            Online Instances
                                        </span>
                                        <div className='gta-kpi-number text-lg sm:text-xl font-mono font-bold text-white mt-1.5 tracking-tight flex items-baseline gap-1 whitespace-nowrap overflow-hidden'>
                                            <span className='gta-mint-num truncate'>{telemetry.runningCount}</span>
                                            <span className='gta-kpi-unit text-xs font-normal text-[#71717A] shrink-0'>
                                                / {telemetry.totalInstances} total
                                            </span>
                                        </div>
                                    </div>
                                    <div className='mt-3.5'>
                                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden'>
                                            <div
                                                className='h-full bg-[#10b981] rounded-full transition-all duration-500'
                                                style={{
                                                    width:
                                                        telemetry.totalInstances > 0
                                                            ? `${Math.round(
                                                                  (telemetry.runningCount / telemetry.totalInstances) *
                                                                      100
                                                              )}%`
                                                            : '0%',
                                                }}
                                            />
                                        </div>
                                        <span className='text-[10px] font-mono text-[#6B7280] mt-1 block truncate'>
                                            {telemetry.totalInstances > 0
                                                ? `${Math.round(
                                                      (telemetry.runningCount / telemetry.totalInstances) * 100
                                                  )}% verified online`
                                                : '0% online'}
                                        </span>
                                    </div>
                                </div>

                                {/* Stat 2: Allocated CPU */}
                                <div className='gta-overview-kpi-card p-4 rounded-xl bg-[#080808] border border-[#1F1F1F] flex flex-col justify-between'>
                                    <div>
                                        <span className='text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block'>
                                            Allocated CPU
                                        </span>
                                        <div className='gta-kpi-number text-lg sm:text-xl font-mono font-bold text-white mt-1.5 tracking-tight flex items-baseline gap-1 whitespace-nowrap overflow-hidden'>
                                            <span className='truncate'>{allocatedCoresFormatted}</span>
                                            <span className='gta-kpi-unit text-xs font-normal text-[#71717A] shrink-0'>
                                                Cores allocated
                                            </span>
                                        </div>
                                    </div>
                                    <div className='mt-3.5'>
                                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden'>
                                            <div
                                                className='h-full bg-[#2563eb] rounded-full transition-all duration-500'
                                                style={{ width: `${cpuPhysicalFillPercent}%` }}
                                            />
                                        </div>
                                        <span className='text-[10px] font-mono text-[#6B7280] mt-1 block truncate'>
                                            {overcommitRatio > 1
                                                ? `(${overcommitRatio.toFixed(1)}x Overcommit on ${clusterVcpus} vCPUs)`
                                                : `(${Math.round(overcommitRatio * 100)}% of ${clusterVcpus} vCPUs)`}
                                        </span>
                                    </div>
                                </div>

                                {/* Stat 3: Committed RAM */}
                                <div className='gta-overview-kpi-card p-4 rounded-xl bg-[#080808] border border-[#1F1F1F] flex flex-col justify-between'>
                                    <div>
                                        <span className='text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block'>
                                            Committed RAM
                                        </span>
                                        <div className='gta-kpi-number text-lg sm:text-xl font-mono font-bold text-white mt-1.5 tracking-tight flex items-baseline gap-1 whitespace-nowrap overflow-hidden'>
                                            <span className='truncate'>
                                                {usedRamGbFormatted}
                                            </span>
                                            <span className='gta-kpi-unit text-xs font-normal text-[#71717A] shrink-0'>/ {maxRamGb.toLocaleString()} GB</span>
                                        </div>
                                    </div>
                                    <div className='mt-3.5'>
                                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden'>
                                            <div
                                                className='h-full bg-[#8b5cf6] rounded-full transition-all duration-500'
                                                style={{ width: `${ramFillPercent}%` }}
                                            />
                                        </div>
                                        <span
                                            className='text-[10px] font-mono text-[#6B7280] mt-1 block truncate'
                                            title={`Dedicated (${ramFillPercent}% ceiling)`}
                                        >
                                            Dedicated ({ramFillPercent}% ceiling)
                                        </span>
                                    </div>
                                </div>

                                {/* Stat 4: Storage Pool */}
                                <div className='gta-overview-kpi-card p-4 rounded-xl bg-[#080808] border border-[#1F1F1F] flex flex-col justify-between'>
                                    <div>
                                        <span className='text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block'>
                                            Storage Pool
                                        </span>
                                        <div className='gta-kpi-number text-lg sm:text-xl font-mono font-bold text-white mt-1.5 tracking-tight flex items-baseline gap-1 whitespace-nowrap overflow-hidden'>
                                            <span className='truncate'>
                                                {usedDiskGbFormatted}
                                            </span>
                                            <span className='gta-kpi-unit text-xs font-normal text-[#71717A] shrink-0'>/ {maxDiskGbFormatted} GB</span>
                                        </div>
                                    </div>
                                    <div className='mt-3.5'>
                                        <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden'>
                                            <div
                                                className='h-full bg-[#f59e0b] rounded-full transition-all duration-500'
                                                style={{ width: `${diskFillPercent}%` }}
                                            />
                                        </div>
                                        <span
                                            className='text-[10px] font-mono text-[#6B7280] mt-1 block truncate'
                                            title={`NVMe / ZFS (${diskFillPercent}% ceiling)`}
                                        >
                                            NVMe / ZFS ({diskFillPercent}% ceiling)
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Active Instances & Bots List */}
                        <div className='pt-2'>
                            {/* 2. Active Instances Header & Toolbar - Unboxed plain-text label with thin bottom divider */}
                            <div className='flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-[#1F1F1F]'>
                                <div className='flex flex-wrap items-center gap-2 sm:gap-2.5'>
                                    <h2 className='font-sans font-semibold text-sm text-white tracking-tight m-0'>
                                        My Active Instances & Bots
                                    </h2>
                                    <span className='text-[11px] font-mono text-[#71717A]'>
                                        {searchQuery.trim()
                                            ? `(Showing ${filteredServers.length} matches)`
                                            : pagination && pagination.total > 0
                                            ? `(Showing ${
                                                  (pagination.currentPage - 1) * pagination.perPage + 1
                                              }–${Math.min(
                                                  pagination.currentPage * pagination.perPage,
                                                  pagination.total
                                              )} of ${pagination.total} • ${telemetry.runningCount} online)`
                                            : `(${filteredServers.length} Total • ${telemetry.runningCount} online)`}
                                    </span>
                                </div>

                                <div className='flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto'>
                                    {/* Segmented View Switcher: Card Grid vs. Compact Data Table */}
                                    <div className='gta-view-switcher h-[32px] box-border flex items-center bg-[#0A0A0A] border border-[#1F1F1F] p-0.5 rounded-lg'>
                                        <button
                                            type='button'
                                            onClick={() => setViewMode('grid')}
                                            className={`gta-view-btn h-full px-2.5 rounded-md text-xs font-mono inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                                viewMode === 'grid'
                                                    ? 'is-active bg-[#1F1F1F] text-white font-medium shadow-sm'
                                                    : 'text-[#A0A0A0] hover:text-white bg-transparent border-none'
                                            }`}
                                            title='Card Grid View'
                                        >
                                            <svg
                                                className='w-3.5 h-3.5'
                                                fill='none'
                                                viewBox='0 0 24 24'
                                                stroke='currentColor'
                                                strokeWidth={2}
                                            >
                                                <rect x='3' y='3' width='7' height='7' rx='1' />
                                                <rect x='14' y='3' width='7' height='7' rx='1' />
                                                <rect x='14' y='14' width='7' height='7' rx='1' />
                                                <rect x='3' y='14' width='7' height='7' rx='1' />
                                            </svg>
                                            <span className='hidden sm:inline'>Grid</span>
                                        </button>
                                        <button
                                            type='button'
                                            onClick={() => setViewMode('table')}
                                            className={`gta-view-btn h-full px-2.5 rounded-md text-xs font-mono inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                                viewMode === 'table'
                                                    ? 'is-active bg-[#1F1F1F] text-white font-medium shadow-sm'
                                                    : 'text-[#A0A0A0] hover:text-white bg-transparent border-none'
                                            }`}
                                            title='Compact Data Table View'
                                        >
                                            <svg
                                                className='w-3.5 h-3.5'
                                                fill='none'
                                                viewBox='0 0 24 24'
                                                stroke='currentColor'
                                                strokeWidth={2}
                                            >
                                                <path
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                    d='M4 6h16M4 12h16M4 18h16'
                                                />
                                            </svg>
                                            <span className='hidden sm:inline'>Table</span>
                                        </button>
                                    </div>

                                    <div className='relative flex-1 min-w-[150px] sm:flex-none'>
                                        <input
                                            type='text'
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder='Search servers, bots, nodes...'
                                            className='h-[32px] box-border border border-[#1F1F1F] hover:border-[#383838] focus:border-[#383838] rounded-lg px-3 text-xs text-white bg-[#0A0A0A] outline-none w-full sm:w-56 font-mono placeholder-[#525252] transition-colors flex items-center'
                                        />
                                    </div>
                                </div>
                            </div>

                            {filteredServers.length === 0 ? (
                                <div className='py-12 text-center text-xs text-[#A0A0A0] font-sans'>
                                    No instances or bots deployed or matching search.
                                </div>
                            ) : viewMode === 'grid' ? (
                                <>
                                    <div className='gta-server-grid grid grid-cols-1 md:grid-cols-2 gap-4'>
                                        {lunarShieldMeshes.map((mesh) => {
                                            const isOpen = openMeshKey === mesh.key;
                                            return (
                                                <div
                                                    key={`mesh-${mesh.key}`}
                                                    onClick={() => setOpenMeshKey((prev) => (prev === mesh.key ? null : mesh.key))}
                                                    className='gta-server-card relative rounded-2xl border border-violet-500/30 bg-[#0A0A0F] hover:border-violet-400/60 p-5 cursor-pointer transition-all flex flex-col justify-between gap-4'
                                                >
                                                    <div className='flex items-start justify-between gap-3'>
                                                        <div className='min-w-0'>
                                                            <div className='flex items-center gap-2 mb-1.5 flex-wrap'>
                                                                <span className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-500/15 text-violet-300 border border-violet-500/30'>
                                                                    LUNAR SHIELD PROXY
                                                                </span>
                                                                <span className='text-[11px] font-mono text-[#94a3b8]'>
                                                                    {mesh.servers.length} Linked Servers
                                                                </span>
                                                            </div>
                                                            <h3 className='text-base font-semibold text-white truncate m-0'>
                                                                {mesh.title}
                                                            </h3>
                                                            <p className='text-xs font-mono text-[#71717a] mt-1 mb-0 truncate'>
                                                                {mesh.servers.map((s) => s.node).filter((v, i, a) => a.indexOf(v) === i).join(' \u2192 ')}
                                                            </p>
                                                        </div>
                                                        <button
                                                            type='button'
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setOpenMeshKey((prev) => (prev === mesh.key ? null : mesh.key));
                                                            }}
                                                            className='shrink-0 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/40 transition-colors'
                                                        >
                                                            {isOpen ? 'Hide Mesh' : `Open (${mesh.servers.length})`}
                                                        </button>
                                                    </div>

                                                    <div className='flex items-center justify-between pt-3 border-t border-white/5 text-xs font-mono text-[#a1a1aa]'>
                                                        <span>
                                                            Online:{' '}
                                                            <strong className='text-emerald-400'>
                                                                {mesh.servers.filter((s) => serverStatuses[s.uuid] === 'running').length}
                                                            </strong>
                                                            /{mesh.servers.length}
                                                        </span>
                                                        <span>
                                                            Total RAM:{' '}
                                                            <strong className='text-white'>
                                                                {Math.round(
                                                                    (mesh.servers.reduce((acc, s) => acc + (s.limits?.memory || 0), 0) / 1024) * 10
                                                                ) / 10}{' '}
                                                                GiB
                                                            </strong>
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}

                                        {displayedServers.map((server) => (
                                            <LunarServerCard
                                                key={server.id}
                                                server={server}
                                                currentStatus={serverStatuses[server.uuid]}
                                                onOpenDetails={(s) => {
                                                    setSelectedServer(s);
                                                    setIsDetailsModalOpen(true);
                                                }}
                                                onStatusUpdate={handleStatusUpdate}
                                            />
                                        ))}
                                    </div>

                                    {activeMesh && (
                                        <div className='mt-5 rounded-2xl border border-violet-500/25 bg-[#07070b] p-4 sm:p-5'>
                                            <div className='flex items-center justify-between gap-3 mb-4'>
                                                <div>
                                                    <div className='text-xs font-mono uppercase tracking-wider text-violet-300 font-semibold'>
                                                        {activeMesh.title} — Secondary Section
                                                    </div>
                                                    <div className='text-xs text-[#71717a] mt-0.5'>
                                                        Select any individual proxy or auth server below to open its console &amp; files.
                                                    </div>
                                                </div>
                                                <button
                                                    type='button'
                                                    onClick={() => setOpenMeshKey(null)}
                                                    className='px-3 py-1 rounded-lg text-xs font-mono text-[#a1a1aa] hover:text-white bg-white/5 border border-white/10'
                                                >
                                                    Close
                                                </button>
                                            </div>
                                            <div className='gta-server-grid grid grid-cols-1 md:grid-cols-3 gap-4'>
                                                {activeMesh.servers.map((server) => (
                                                    <LunarServerCard
                                                        key={server.id}
                                                        server={server}
                                                        currentStatus={serverStatuses[server.uuid]}
                                                        onOpenDetails={(s) => {
                                                            setSelectedServer(s);
                                                            setIsDetailsModalOpen(true);
                                                        }}
                                                        onStatusUpdate={handleStatusUpdate}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div className='gta-fleet-table-wrap w-full overflow-x-auto rounded-xl border border-[#1F1F1F] bg-[#050505] shadow-lg'>
                                        <table className='w-full min-w-[760px] text-left border-collapse text-xs font-mono'>
                                            <thead>
                                                <tr className='border-b border-[#1F1F1F] bg-[#080808] text-[10px] text-[#6B7280] uppercase tracking-wider font-semibold'>
                                                    <th className='py-2.5 px-3.5 whitespace-nowrap w-[95px]'>Status</th>
                                                    <th className='py-2.5 px-3.5 min-w-[160px]'>Instance &amp; Node</th>
                                                    <th className='py-2.5 px-3.5 whitespace-nowrap min-w-[130px]'>
                                                        Endpoint
                                                    </th>
                                                    <th className='py-2.5 px-3.5 whitespace-nowrap min-w-[185px]'>
                                                        Compute &amp; Limits
                                                    </th>
                                                    <th className='gta-table-sticky py-2.5 px-3.5 whitespace-nowrap text-right sticky right-0 bg-[#080808] z-10 min-w-[170px] shadow-[-6px_0_10px_-4px_rgba(0,0,0,0.5)]'>
                                                        Actions
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className='divide-y divide-[#141414]'>
                                                {lunarShieldMeshes.map((mesh) => {
                                                    const isOpen = openMeshKey === mesh.key;
                                                    return (
                                                        <tr
                                                            key={`mesh-row-${mesh.key}`}
                                                            onClick={() => setOpenMeshKey((prev) => (prev === mesh.key ? null : mesh.key))}
                                                            className='hover:bg-violet-500/5 cursor-pointer transition-colors'
                                                        >
                                                            <td className='py-3 px-3.5'>
                                                                <span className='px-2 py-0.5 rounded-full text-[10px] bg-violet-500/15 text-violet-300 border border-violet-500/30'>
                                                                    MESH
                                                                </span>
                                                            </td>
                                                            <td className='py-3 px-3.5'>
                                                                <div className='text-white font-semibold'>{mesh.title}</div>
                                                                <div className='text-[11px] text-[#71717a]'>
                                                                    {mesh.servers.length} Linked Servers
                                                                </div>
                                                            </td>
                                                            <td className='py-3 px-3.5 text-[#a1a1aa]'>
                                                                {mesh.servers.map((s) => s.node).filter((v, i, a) => a.indexOf(v) === i).join(' \u2192 ')}
                                                            </td>
                                                            <td className='py-3 px-3.5 text-[#a1a1aa]'>
                                                                {mesh.servers.filter((s) => serverStatuses[s.uuid] === 'running').length}/{mesh.servers.length} Online
                                                            </td>
                                                            <td className='py-3 px-3.5 text-right'>
                                                                <button
                                                                    type='button'
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setOpenMeshKey((prev) => (prev === mesh.key ? null : mesh.key));
                                                                    }}
                                                                    className='px-2.5 py-1 rounded-md text-xs bg-violet-500/20 text-violet-200 border border-violet-500/40'
                                                                >
                                                                    {isOpen ? 'Hide Mesh' : `Open (${mesh.servers.length})`}
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                                {displayedServers.map((server) => (
                                                    <LunarServerTableRow
                                                        key={server.id}
                                                        server={server}
                                                        currentStatus={serverStatuses[server.uuid]}
                                                        onOpenDetails={(s) => {
                                                            setSelectedServer(s);
                                                            setIsDetailsModalOpen(true);
                                                        }}
                                                        onStatusUpdate={handleStatusUpdate}
                                                    />
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    {activeMesh && (
                                        <div className='mt-5 rounded-2xl border border-violet-500/25 bg-[#07070b] p-4 sm:p-5'>
                                            <div className='flex items-center justify-between gap-3 mb-4'>
                                                <div className='text-xs font-mono uppercase tracking-wider text-violet-300 font-semibold'>
                                                    {activeMesh.title} — Secondary Section
                                                </div>
                                                <button
                                                    type='button'
                                                    onClick={() => setOpenMeshKey(null)}
                                                    className='px-3 py-1 rounded-lg text-xs font-mono text-[#a1a1aa] hover:text-white bg-white/5 border border-white/10'
                                                >
                                                    Close
                                                </button>
                                            </div>
                                            <div className='gta-server-grid grid grid-cols-1 md:grid-cols-3 gap-4'>
                                                {activeMesh.servers.map((server) => (
                                                    <LunarServerCard
                                                        key={server.id}
                                                        server={server}
                                                        currentStatus={serverStatuses[server.uuid]}
                                                        onOpenDetails={(s) => {
                                                            setSelectedServer(s);
                                                            setIsDetailsModalOpen(true);
                                                        }}
                                                        onStatusUpdate={handleStatusUpdate}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* Pagination Footer - Unboxed with hairline top divider */}
                            {pagination && pagination.totalPages > 1 && (
                                <div className='pt-4 mt-6 border-t border-[#1F1F1F] flex flex-col sm:flex-row items-center justify-between gap-3'>
                                    <div className='text-xs font-mono text-[#A0A0A0]'>
                                        Showing{' '}
                                        <span className='text-white font-semibold'>
                                            {(pagination.currentPage - 1) * pagination.perPage + 1}
                                        </span>{' '}
                                        to{' '}
                                        <span className='text-white font-semibold'>
                                            {Math.min(pagination.currentPage * pagination.perPage, pagination.total)}
                                        </span>{' '}
                                        of <span className='text-white font-semibold'>{pagination.total}</span> servers
                                        (25 per page)
                                    </div>

                                    <div className='flex items-center gap-1.5'>
                                        {/* Previous Page Button */}
                                        <button
                                            type='button'
                                            disabled={pagination.currentPage <= 1}
                                            onClick={() => onPageSelect && onPageSelect(pagination.currentPage - 1)}
                                            className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-all duration-150 inline-flex items-center gap-1 border ${
                                                pagination.currentPage <= 1
                                                    ? 'opacity-40 cursor-not-allowed bg-transparent border-[#1F1F1F] text-[#52525B]'
                                                    : 'cursor-pointer bg-[#0A0A0A] text-[#EDEDED] border-[#1F1F1F] hover:bg-[#141414] hover:border-[#383838]'
                                            }`}
                                        >
                                            &larr; Prev
                                        </button>

                                        {/* Page Number Buttons */}
                                        {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                                            .filter((p) => {
                                                return (
                                                    p === 1 ||
                                                    p === pagination.totalPages ||
                                                    Math.abs(p - pagination.currentPage) <= 2
                                                );
                                            })
                                            .map((p, idx, arr) => {
                                                const prevP = arr[idx - 1];
                                                const showEllipsis = prevP && p - prevP > 1;
                                                const isActive = p === pagination.currentPage;

                                                return (
                                                    <React.Fragment key={p}>
                                                        {showEllipsis && (
                                                            <span className='px-1.5 text-xs text-[#52525B] font-mono select-none'>
                                                                …
                                                            </span>
                                                        )}
                                                        <button
                                                            type='button'
                                                            onClick={() => onPageSelect && onPageSelect(p)}
                                                            className={`w-7 h-7 rounded-md text-xs font-mono font-medium transition-all duration-150 inline-flex items-center justify-center border ${
                                                                isActive
                                                                    ? 'bg-[#FFFFFF] text-[#000000] border-transparent font-bold shadow-sm'
                                                                    : 'cursor-pointer bg-[#0A0A0A] text-[#A0A0A0] border-[#1F1F1F] hover:bg-[#141414] hover:text-white'
                                                            }`}
                                                        >
                                                            {p}
                                                        </button>
                                                    </React.Fragment>
                                                );
                                            })}

                                        {/* Next Page Button */}
                                        <button
                                            type='button'
                                            disabled={pagination.currentPage >= pagination.totalPages}
                                            onClick={() => onPageSelect && onPageSelect(pagination.currentPage + 1)}
                                            className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-all duration-150 inline-flex items-center gap-1 border ${
                                                pagination.currentPage >= pagination.totalPages
                                                    ? 'opacity-40 cursor-not-allowed bg-transparent border-[#1F1F1F] text-[#52525B]'
                                                    : 'cursor-pointer bg-[#0A0A0A] text-[#EDEDED] border-[#1F1F1F] hover:bg-[#141414] hover:border-[#383838]'
                                            }`}
                                        >
                                            Next &rarr;
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Sortable Fleet Matrix (Nodes, Storage, RAM, CPU, Expiry) */}
                        <DashboardFleetSorter
                            initialServers={servers?.items || []}
                            fleetStats={fleetStats}
                            compactHeader
                        />
                    </section>

                    {/* ---------- RIGHT: OPERATIONS HUB (1:1 Votion Rail) ---------- */}
                    <aside className='w-full lg:w-[320px] max-w-full lg:max-w-[340px] shrink-0 space-y-6'>
                        {isAdmin ? (
                            <>
                                {/* 1. Support Tickets Queue (Admin System-Wide) */}
                                {ticketsLoading ? (
                                    <div>
                                        <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                            <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                Support Queue
                                            </h3>
                                        </div>
                                        <div className='py-3 text-center text-xs text-[#A0A0A0] font-mono animate-pulse'>
                                            Checking support queue...
                                        </div>
                                    </div>
                                ) : openTickets.length > 0 ? (
                                    <div>
                                        <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                            <div className='flex items-center gap-2'>
                                                <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                    Support Queue
                                                </h3>
                                                <span className='text-[10px] font-mono px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-400 border-amber-500/30'>
                                                    {openTickets.length} pending
                                                </span>
                                            </div>
                                            <button
                                                type='button'
                                                onClick={() => history.push('/support')}
                                                className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                            >
                                                Manage &rarr;
                                            </button>
                                        </div>

                                        <div className='divide-y divide-[#141414]'>
                                            {openTickets.slice(0, 3).map((ticket) => (
                                                <div
                                                    key={ticket.id}
                                                    onClick={() => history.push('/support')}
                                                    className='py-2.5 hover:bg-white/[0.02] -mx-1 px-1 rounded transition-colors cursor-pointer'
                                                >
                                                    <div className='flex items-center gap-2'>
                                                        <span className='font-mono text-[11px] text-[#A0A0A0]'>
                                                            #T-{ticket.ticket_id || ticket.id}
                                                        </span>
                                                        <span className='text-xs flex-1 truncate text-white font-medium'>
                                                            {ticket.title}
                                                        </span>
                                                        <span
                                                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                                                                ticket.priority === 'critical' ||
                                                                ticket.priority === 'high'
                                                                    ? 'bg-red-500/10 text-red-400 border border-red-500/30'
                                                                    : ticket.priority === 'medium'
                                                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                                                                    : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                                            }`}
                                                        >
                                                            {ticket.priority || 'Normal'}
                                                        </span>
                                                    </div>
                                                    <div className='flex items-center justify-between text-[11px] text-[#A0A0A0] mt-1.5 font-sans'>
                                                        <span className='truncate max-w-[140px] text-[#D4D4D8] flex items-center gap-1.5'>
                                                            <svg
                                                                className='w-3 h-3 text-[#71717A] shrink-0'
                                                                fill='none'
                                                                viewBox='0 0 24 24'
                                                                stroke='currentColor'
                                                                strokeWidth='2'
                                                            >
                                                                <path
                                                                    strokeLinecap='round'
                                                                    strokeLinejoin='round'
                                                                    d='M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z'
                                                                />
                                                            </svg>
                                                            <span className='truncate'>
                                                                {ticket.user?.username || 'Client'}
                                                            </span>
                                                        </span>
                                                        <span className='text-[10px] font-mono text-[#71717A]'>
                                                            {formatRelativeTime(ticket.updated_at || ticket.created_at)}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className='gta-aside-ticket-pill flex items-center justify-between p-2.5 rounded-lg bg-[#080808] border border-[#1F1F1F] hover:border-[#2D2D2D] transition-colors'>
                                        <div className='flex items-center gap-2'>
                                            <span className='w-2 h-2 rounded-full bg-emerald-500 shrink-0' />
                                            <span className='text-xs font-sans font-medium text-white'>
                                                Support Queue:
                                            </span>
                                            <span className='text-[11px] font-mono text-[#A0A0A0]'>0 Pending</span>
                                        </div>
                                        <button
                                            type='button'
                                            onClick={() => history.push('/support')}
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            Manage &rarr;
                                        </button>
                                    </div>
                                )}

                                {/* 2. Cluster Nodes & Live Health */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <div className='flex items-center gap-2'>
                                            <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                Cluster Nodes
                                            </h3>
                                            <span className='text-[#383838] text-xs select-none ml-0.5'>&bull;</span>
                                            <span className='text-[#10B981] text-[10px] font-mono inline-flex items-center gap-1.5 ml-1'>
                                                <span className='w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse' />
                                                {nodesOnlineCount} / {nodesTotalCount} Online
                                            </span>
                                        </div>
                                        <a
                                            href='/admin/nodes'
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            Nodes &rarr;
                                        </a>
                                    </div>

                                    <div className='space-y-2'>
                                        {clusterNodes.slice(0, 4).map((node) => {
                                            const isOnline = node.status === 'online';
                                            const isMaint = node.maintenance_mode || node.status === 'maintenance';
                                            return (
                                                <div
                                                    key={node.id}
                                                    className='flex items-center justify-between py-2 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F]'
                                                >
                                                    <div className='flex items-center gap-2 min-w-0'>
                                                        <span
                                                            className={`w-2 h-2 rounded-full shrink-0 ${
                                                                isMaint
                                                                    ? 'bg-amber-400'
                                                                    : isOnline
                                                                    ? 'bg-[#10B981] animate-pulse'
                                                                    : 'bg-red-500'
                                                            }`}
                                                            title={
                                                                isMaint
                                                                    ? 'Maintenance'
                                                                    : isOnline
                                                                    ? 'Online'
                                                                    : 'Offline'
                                                            }
                                                        />
                                                        <div className='min-w-0'>
                                                            <div className='text-xs font-semibold text-white truncate flex items-center gap-1.5'>
                                                                <span className='truncate'>{node.name}</span>
                                                                <span className='text-[9px] font-mono px-1 py-0.2 rounded bg-[#1A1A1A] text-[#A0A0A0] uppercase'>
                                                                    {node.location || 'Node'}
                                                                </span>
                                                            </div>
                                                            <div className='text-[10px] font-mono text-[#71717A] truncate'>
                                                                {node.fqdn}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className='text-right shrink-0'>
                                                        <span className='text-xs font-mono font-medium text-[#EDEDED] block'>
                                                            {node.servers_count}
                                                        </span>
                                                        <span className='text-[9px] font-sans text-[#71717A] uppercase tracking-wider block'>
                                                            servers
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}

                                        <div className='pt-2'>
                                            <div className='flex justify-between items-center text-[10px] font-mono text-[#71717A] mb-1'>
                                                <span>Cluster Health</span>
                                                <span className='text-white font-medium'>
                                                    {nodesTotalCount > 0
                                                        ? Math.round((nodesOnlineCount / nodesTotalCount) * 100)
                                                        : 0}
                                                    %
                                                </span>
                                            </div>
                                            <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden'>
                                                <div
                                                    className='h-full bg-[#10B981] rounded-full transition-all duration-500'
                                                    style={{
                                                        width:
                                                            nodesTotalCount > 0
                                                                ? `${(nodesOnlineCount / nodesTotalCount) * 100}%`
                                                                : '0%',
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 3. Server Fleet Status & Capacity */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <div className='flex items-center gap-2'>
                                            <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                Server Fleet Status
                                            </h3>
                                            <span className='text-[10px] font-mono text-[#71717A]'>
                                                ({fleetTotalServers} Total)
                                            </span>
                                        </div>
                                        <a
                                            href='/admin/servers'
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            Fleet &rarr;
                                        </a>
                                    </div>

                                    <div className='space-y-3'>
                                        <div className='grid grid-cols-2 gap-2 text-xs font-mono'>
                                            <div className='bg-[#0A0A0A] border border-[#1F1F1F] rounded-lg p-2.5 flex flex-col justify-between'>
                                                <span className='text-[10px] uppercase text-[#71717A] flex items-center gap-1.5'>
                                                    <span className='w-1.5 h-1.5 rounded-full bg-[#10B981]' />
                                                    Running
                                                </span>
                                                <span className='text-lg font-bold text-white mt-1'>
                                                    {fleetRunningServers}
                                                </span>
                                            </div>

                                            <div className='bg-[#0A0A0A] border border-[#1F1F1F] rounded-lg p-2.5 flex flex-col justify-between'>
                                                <span className='text-[10px] uppercase text-[#71717A] flex items-center gap-1.5'>
                                                    <span className='w-1.5 h-1.5 rounded-full bg-[#52525B]' />
                                                    Offline
                                                </span>
                                                <span className='text-lg font-bold text-[#A0A0A0] mt-1'>
                                                    {fleetOfflineServers}
                                                </span>
                                            </div>

                                            <div className='bg-[#0A0A0A] border border-[#1F1F1F] rounded-lg p-2.5 flex flex-col justify-between'>
                                                <span className='text-[10px] uppercase text-[#71717A] flex items-center gap-1.5'>
                                                    <span className='w-1.5 h-1.5 rounded-full bg-amber-400' />
                                                    Suspended
                                                </span>
                                                <span
                                                    className={`text-lg font-bold mt-1 ${
                                                        fleetSuspendedServers > 0 ? 'text-amber-400' : 'text-[#A0A0A0]'
                                                    }`}
                                                >
                                                    {fleetSuspendedServers}
                                                </span>
                                            </div>

                                            <div className='bg-[#0A0A0A] border border-[#1F1F1F] rounded-lg p-2.5 flex flex-col justify-between'>
                                                <span className='text-[10px] uppercase text-[#71717A] flex items-center gap-1.5'>
                                                    <span className='w-1.5 h-1.5 rounded-full bg-blue-400' />
                                                    Installing
                                                </span>
                                                <span className='text-lg font-bold text-[#A0A0A0] mt-1'>
                                                    {fleetInstallingServers}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Segmented fleet distribution visual bar */}
                                        <div className='space-y-1.5'>
                                            <div className='h-1.5 w-full bg-[#141414] rounded-full overflow-hidden flex'>
                                                {fleetTotalServers > 0 && (
                                                    <>
                                                        <div
                                                            className='h-full bg-[#10B981] transition-all duration-500'
                                                            style={{
                                                                width: `${
                                                                    (fleetRunningServers / fleetTotalServers) * 100
                                                                }%`,
                                                            }}
                                                            title={`Running: ${fleetRunningServers}`}
                                                        />
                                                        <div
                                                            className='h-full bg-amber-400 transition-all duration-500'
                                                            style={{
                                                                width: `${
                                                                    (fleetSuspendedServers / fleetTotalServers) * 100
                                                                }%`,
                                                            }}
                                                            title={`Suspended: ${fleetSuspendedServers}`}
                                                        />
                                                        <div
                                                            className='h-full bg-blue-400 transition-all duration-500'
                                                            style={{
                                                                width: `${
                                                                    (fleetInstallingServers / fleetTotalServers) * 100
                                                                }%`,
                                                            }}
                                                            title={`Installing: ${fleetInstallingServers}`}
                                                        />
                                                        <div
                                                            className='h-full bg-[#52525B] transition-all duration-500'
                                                            style={{
                                                                width: `${
                                                                    (fleetOfflineServers / fleetTotalServers) * 100
                                                                }%`,
                                                            }}
                                                            title={`Offline: ${fleetOfflineServers}`}
                                                        />
                                                    </>
                                                )}
                                            </div>
                                            <div className='flex items-center justify-between text-[10px] font-mono text-[#71717A] pt-0.5'>
                                                <div className='flex flex-wrap items-center gap-2 sm:gap-2.5'>
                                                    <span className='flex items-center gap-1' title='Running instances'>
                                                        <span className='w-1.5 h-1.5 rounded-full bg-[#10B981]' />
                                                        <span className='text-[#EDEDED] font-medium'>
                                                            {fleetRunningServers}
                                                        </span>
                                                        <span className='text-[#71717A]'>live</span>
                                                    </span>
                                                    {fleetSuspendedServers > 0 && (
                                                        <span
                                                            className='flex items-center gap-1'
                                                            title='Suspended instances'
                                                        >
                                                            <span className='w-1.5 h-1.5 rounded-full bg-amber-400' />
                                                            <span className='text-amber-400 font-medium'>
                                                                {fleetSuspendedServers}
                                                            </span>
                                                        </span>
                                                    )}
                                                    <span
                                                        className='flex items-center gap-1'
                                                        title='Offline / stopped instances'
                                                    >
                                                        <span className='w-1.5 h-1.5 rounded-full bg-[#52525B]' />
                                                        <span className='text-[#A0A0A0] font-medium'>
                                                            {fleetOfflineServers}
                                                        </span>
                                                        <span className='text-[#71717A]'>off</span>
                                                    </span>
                                                </div>
                                                <span className='text-[#EDEDED] font-medium'>
                                                    {fleetTotalServers > 0
                                                        ? Math.round((fleetRunningServers / fleetTotalServers) * 100)
                                                        : 0}
                                                    % fleet online
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 4. Admin Quick Controls */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                            Admin Operations
                                        </h3>
                                        <span className='text-[10px] font-mono text-[#71717A] uppercase tracking-wider'>
                                            Root Controls
                                        </span>
                                    </div>

                                    <div className='grid grid-cols-2 gap-2 text-xs font-mono'>
                                        <a
                                            href='/admin/nodes'
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white no-underline'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-blue-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <rect x='2' y='2' width='20' height='8' rx='2' ry='2' />
                                                    <rect x='2' y='14' width='20' height='8' rx='2' ry='2' />
                                                    <line x1='6' y1='6' x2='6.01' y2='6' />
                                                    <line x1='6' y1='18' x2='6.01' y2='18' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Nodes
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>Daemon configs</div>
                                            </div>
                                        </a>

                                        <a
                                            href='/admin/servers'
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white no-underline'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-amber-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <polygon points='13 2 3 14 12 14 11 22 21 10 12 10 13 2' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Servers
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>Admin fleet</div>
                                            </div>
                                        </a>

                                        <button
                                            type='button'
                                            onClick={() => history.push('/user-management')}
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white text-left cursor-pointer'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-indigo-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <path d='M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2' />
                                                    <circle cx='9' cy='7' r='4' />
                                                    <path d='M23 21v-2a4 4 0 0 0-3-3.87' />
                                                    <path d='M16 3.13a4 4 0 0 1 0 7.75' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Users
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>Accounts</div>
                                            </div>
                                        </button>

                                        <button
                                            type='button'
                                            onClick={() => history.push('/billing-operations')}
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white text-left cursor-pointer'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-emerald-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <rect x='1' y='4' width='22' height='16' rx='2' ry='2' />
                                                    <line x1='1' y1='10' x2='23' y2='10' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Billing
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>Operations</div>
                                            </div>
                                        </button>

                                        <button
                                            type='button'
                                            onClick={() => history.push('/reimage-requests')}
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white text-left cursor-pointer'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-cyan-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <polyline points='23 4 23 10 17 10' />
                                                    <polyline points='1 20 1 14 7 14' />
                                                    <path d='M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Reimages
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>OS requests</div>
                                            </div>
                                        </button>

                                        <button
                                            type='button'
                                            onClick={() => history.push('/audit-logs')}
                                            className='group px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-[#1F1F1F] hover:border-[#383838] hover:bg-[#121212] transition-colors flex items-center gap-2 text-white text-left cursor-pointer'
                                        >
                                            <div className='w-6 h-6 rounded-md bg-[#141414] border border-[#222222] group-hover:border-[#383838] flex items-center justify-center shrink-0 text-zinc-400 group-hover:text-violet-400 transition-colors'>
                                                <svg
                                                    className='w-3.5 h-3.5'
                                                    viewBox='0 0 24 24'
                                                    fill='none'
                                                    stroke='currentColor'
                                                    strokeWidth='2'
                                                    strokeLinecap='round'
                                                    strokeLinejoin='round'
                                                >
                                                    <path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' />
                                                    <polyline points='9 12 11 14 15 10' />
                                                </svg>
                                            </div>
                                            <div className='truncate'>
                                                <div className='text-[11px] font-medium leading-none text-[#E5E5E5] group-hover:text-white transition-colors'>
                                                    Audit Logs
                                                </div>
                                                <div className='text-[9px] text-[#71717A] mt-0.5'>Security trails</div>
                                            </div>
                                        </button>
                                    </div>
                                </div>

                                {/* 5. Cluster Security & Audit Logs */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                            Cluster Security Audit
                                        </h3>
                                        <button
                                            type='button'
                                            onClick={() => history.push('/audit-logs')}
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            View all &rarr;
                                        </button>
                                    </div>

                                    <div className='space-y-3'>
                                        {activityLoading ? (
                                            <div className='py-2 text-center text-xs text-[#A0A0A0] font-mono animate-pulse'>
                                                Loading activity...
                                            </div>
                                        ) : activityLogs.length > 0 ? (
                                            <div className='divide-y divide-[#141414]'>
                                                {activityLogs.map((log, index) => {
                                                    const actor =
                                                        log.relationships?.actor?.attributes?.username ||
                                                        user?.username ||
                                                        'admin';
                                                    const time = formatRelativeTime(log.attributes?.timestamp);
                                                    const eventTitle = formatEventName(
                                                        log.attributes?.event,
                                                        log.attributes?.description
                                                    );

                                                    return (
                                                        <div
                                                            key={log.attributes?.id || index}
                                                            className='py-2 first:pt-0 last:pb-0 text-xs'
                                                        >
                                                            <div className='flex items-center justify-between text-[11px] text-[#A0A0A0] font-mono'>
                                                                <span className='text-white font-semibold'>
                                                                    {actor}
                                                                </span>
                                                                <span>{time}</span>
                                                            </div>
                                                            <div className='text-white mt-1 text-xs font-medium font-sans'>
                                                                {eventTitle}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className='py-2 text-center text-xs text-[#A0A0A0]'>
                                                No recent cluster events recorded.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                {/* 1. Open Tickets */}
                                {ticketsLoading ? (
                                    <div>
                                        <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                            <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                Open tickets
                                            </h3>
                                        </div>
                                        <div className='py-3 text-center text-xs text-[#A0A0A0] font-mono animate-pulse'>
                                            Checking support queue...
                                        </div>
                                    </div>
                                ) : openTickets.length > 0 ? (
                                    <div>
                                        <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                            <div className='flex items-center gap-2'>
                                                <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                                    Open tickets
                                                </h3>
                                                <span className='bg-[#0A0A0A] text-[#A0A0A0] border border-[#1F1F1F] text-[10px] font-mono px-2 py-0.5 rounded-full'>
                                                    {openTickets.length}
                                                </span>
                                            </div>
                                            <button
                                                type='button'
                                                onClick={() => history.push('/support')}
                                                className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                            >
                                                + New
                                            </button>
                                        </div>

                                        <div className='divide-y divide-[#141414]'>
                                            {openTickets.slice(0, 2).map((ticket) => (
                                                <div
                                                    key={ticket.id}
                                                    onClick={() => history.push('/support')}
                                                    className='py-2.5 hover:bg-white/[0.02] -mx-1 px-1 rounded transition-colors cursor-pointer'
                                                >
                                                    <div className='py-0.5'>
                                                        <div className='flex items-center gap-2'>
                                                            <span className='font-mono text-[11px] text-[#A0A0A0]'>
                                                                #T-{ticket.ticket_id || ticket.id}
                                                            </span>
                                                            <span className='text-xs flex-1 truncate text-white font-medium'>
                                                                {ticket.title}
                                                            </span>
                                                            <span className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#0A0A0A] border border-[#1F1F1F] text-[10px] font-mono text-[#EDEDED]'>
                                                                <span
                                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                                        ticket.status === 'open'
                                                                            ? 'bg-emerald-500'
                                                                            : ticket.status === 'answered'
                                                                            ? 'bg-purple-500'
                                                                            : 'bg-blue-500'
                                                                    }`}
                                                                />
                                                                {ticket.status === 'in_progress'
                                                                    ? 'In Progress'
                                                                    : ticket.status}
                                                            </span>
                                                        </div>
                                                        <p className='text-[11px] text-[#A0A0A0] mt-1.5 m-0 font-sans'>
                                                            {ticket.department} &bull; Updated{' '}
                                                            {formatRelativeTime(ticket.updated_at || ticket.created_at)}
                                                        </p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className='gta-aside-ticket-pill flex items-center justify-between p-2.5 rounded-lg bg-[#080808] border border-[#1F1F1F] hover:border-[#2D2D2D] transition-colors'>
                                        <div className='flex items-center gap-2'>
                                            <span className='w-2 h-2 rounded-full bg-emerald-500 shrink-0' />
                                            <span className='text-xs font-sans font-medium text-white'>
                                                Support Tickets:
                                            </span>
                                            <span className='text-[11px] font-mono text-[#A0A0A0]'>0 Active</span>
                                        </div>
                                        <button
                                            type='button'
                                            onClick={() => history.push('/support')}
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            + New &rarr;
                                        </button>
                                    </div>
                                )}

                                {/* 2. Account & Billing */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                            Account &amp; billing
                                        </h3>
                                        <button
                                            type='button'
                                            onClick={() => history.push('/billing')}
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            Manage &rarr;
                                        </button>
                                    </div>

                                    <div className='space-y-2.5 text-xs font-mono'>
                                        <div className='flex justify-between items-center'>
                                            <span className='text-[#A0A0A0]'>Next renewal due</span>
                                            <span className='text-white font-medium'>{nextDueDate}</span>
                                        </div>
                                        <div className='flex justify-between items-center'>
                                            <span className='text-[#A0A0A0]'>Active instances</span>
                                            <span className='text-white font-medium'>{serverList.length}</span>
                                        </div>
                                        <div className='flex justify-between items-center'>
                                            <span className='text-[#A0A0A0]'>Suspended instances</span>
                                            <span
                                                className={`font-medium ${
                                                    suspendedServers.length > 0 ? 'text-amber-500' : 'text-[#4ADE80]'
                                                }`}
                                            >
                                                {suspendedServers.length}
                                            </span>
                                        </div>

                                        {suspendedServers.length > 0 ? (
                                            <div className='mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-300 leading-relaxed font-sans flex items-center justify-between'>
                                                <span className='inline-flex items-center gap-1.5'>
                                                    <svg
                                                        width='12'
                                                        height='12'
                                                        viewBox='0 0 24 24'
                                                        fill='none'
                                                        stroke='currentColor'
                                                        strokeWidth='2'
                                                        className='text-amber-400'
                                                    >
                                                        <path d='M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' />
                                                        <line x1='12' y1='9' x2='12' y2='13' />
                                                        <line x1='12' y1='17' x2='12.01' y2='17' />
                                                    </svg>
                                                    {suspendedServers.length} server(s) suspended.
                                                </span>
                                                <button
                                                    type='button'
                                                    onClick={() => history.push('/billing')}
                                                    className='text-xs font-semibold underline ml-1 cursor-pointer bg-transparent border-none p-0 text-amber-200'
                                                >
                                                    Renew now &rarr;
                                                </button>
                                            </div>
                                        ) : (
                                            <div className='gta-aside-status-box mt-2.5 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 text-[11px] text-[#A0A0A0] leading-relaxed font-sans flex items-center gap-2'>
                                                <svg
                                                    className='w-3.5 h-3.5 text-emerald-500 shrink-0'
                                                    fill='none'
                                                    viewBox='0 0 24 24'
                                                    stroke='currentColor'
                                                    strokeWidth='2.5'
                                                >
                                                    <path
                                                        strokeLinecap='round'
                                                        strokeLinejoin='round'
                                                        d='M5 13l4 4L19 7'
                                                    />
                                                </svg>
                                                <span>
                                                    Billing account in good standing. All compute nodes cleared.
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* 3. Incidents & Audit */}
                                <div>
                                    <div className='flex items-center justify-between pb-2.5 mb-3 border-b border-[#1F1F1F]'>
                                        <h3 className='font-sans font-semibold text-xs text-white m-0'>
                                            Incidents &amp; audit
                                        </h3>
                                        <button
                                            type='button'
                                            onClick={() => history.push('/account/activity')}
                                            className='text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer bg-transparent border-none p-0'
                                        >
                                            View all &rarr;
                                        </button>
                                    </div>

                                    <div className='space-y-3'>
                                        {activityLoading ? (
                                            <div className='py-2 text-center text-xs text-[#A0A0A0] font-mono animate-pulse'>
                                                Loading activity...
                                            </div>
                                        ) : activityLogs.length > 0 ? (
                                            <div className='divide-y divide-[#141414]'>
                                                {activityLogs.map((log, index) => {
                                                    const actor =
                                                        log.relationships?.actor?.attributes?.username ||
                                                        user?.username ||
                                                        'user';
                                                    const time = formatRelativeTime(log.attributes?.timestamp);
                                                    const eventTitle = formatEventName(
                                                        log.attributes?.event,
                                                        log.attributes?.description
                                                    );

                                                    return (
                                                        <div
                                                            key={log.attributes?.id || index}
                                                            className='py-2 first:pt-0 last:pb-0 text-xs'
                                                        >
                                                            <div className='flex items-center justify-between text-[11px] text-[#A0A0A0] font-mono'>
                                                                <span className='text-white font-semibold'>
                                                                    {actor}
                                                                </span>
                                                                <span>{time}</span>
                                                            </div>
                                                            <div className='text-white mt-1 text-xs font-medium font-sans'>
                                                                {eventTitle}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className='py-2 text-center text-xs text-[#A0A0A0]'>
                                                No recent activity recorded.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}
                    </aside>
                </div>
            )}

            {/* Server Details Modal */}
            {selectedServer && (
                <ProductActionModal
                    isOpen={isDetailsModalOpen}
                    onClose={() => {
                        setIsDetailsModalOpen(false);
                        setSelectedServer(null);
                    }}
                    title={selectedServer.name}
                >
                    <div className='space-y-4 text-xs font-mono'>
                        <div className='flex justify-between py-2 border-b border-[#141414]'>
                            <span className='text-[#A0A0A0]'>UUID</span>
                            <span className='text-white'>{selectedServer.uuid}</span>
                        </div>
                        <div className='flex justify-between py-2 border-b border-[#141414]'>
                            <span className='text-[#A0A0A0]'>Identifier</span>
                            <span className='text-white'>{selectedServer.id}</span>
                        </div>
                        <div className='flex justify-between py-2 border-b border-[#141414]'>
                            <span className='text-[#A0A0A0]'>Node Location</span>
                            <span className='text-white'>{selectedServer.node || 'Local Node'}</span>
                        </div>
                        <div className='flex justify-between py-2 border-b border-[#141414]'>
                            <span className='text-[#A0A0A0]'>Allocated Ports</span>
                            <span className='text-white'>
                                {selectedServer.allocations?.map((a) => `${a.alias || a.ip}:${a.port}`).join(', ') ||
                                    'None'}
                            </span>
                        </div>
                        {selectedServer.isFiveM && (selectedServer as any).txadminUrl && (
                            <div className='flex justify-between items-center py-2 border-b border-[#141414]'>
                                <span className='text-[#A0A0A0]'>txAdmin Web Panel</span>
                                <a
                                    href={(selectedServer as any).txadminUrl}
                                    target='_blank'
                                    rel='noopener noreferrer'
                                    className='text-[#10B981] hover:underline flex items-center gap-1 font-semibold'
                                >
                                    <span>Port {(selectedServer as any).txadminPort || 40120}</span>
                                    <svg
                                        className='w-3.5 h-3.5'
                                        fill='none'
                                        viewBox='0 0 24 24'
                                        stroke='currentColor'
                                        strokeWidth={2}
                                    >
                                        <path
                                            strokeLinecap='round'
                                            strokeLinejoin='round'
                                            d='M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14'
                                        />
                                    </svg>
                                </a>
                            </div>
                        )}
                        <div className='flex justify-end pt-2'>
                            <button
                                type='button'
                                onMouseEnter={() => {
                                    setCachedServer(selectedServer);
                                    prefetchServerChunk();
                                }}
                                onClick={() => {
                                    setCachedServer(selectedServer);
                                    history.push(`/server/${selectedServer.id}`);
                                }}
                                className='px-4 py-2 rounded-md bg-[#FFFFFF] hover:bg-[#E5E5E5] text-[#000000] text-xs font-semibold transition-all cursor-pointer border-none shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98]'
                            >
                                <span>Open Server Console</span>
                                <svg
                                    className='w-3.5 h-3.5 shrink-0'
                                    fill='none'
                                    viewBox='0 0 24 24'
                                    stroke='currentColor'
                                    strokeWidth={2}
                                >
                                    <path strokeLinecap='round' strokeLinejoin='round' d='M14 5l7 7m0 0l-7 7m7-7H3' />
                                </svg>
                            </button>
                        </div>
                    </div>
                </ProductActionModal>
            )}
        </div>
    );
};
