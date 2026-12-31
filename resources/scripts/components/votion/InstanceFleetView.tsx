import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useUserRole } from '@/plugins/useUserRole';
import { useHistory } from 'react-router-dom';
import useSWR from 'swr';
import { PaginatedResult } from '@/api/http';
import { Server } from '@/api/server/getServer';
import getServers, { getFleetStats, FleetStats } from '@/api/getServers';
import CopyOnClick from '@/components/elements/CopyOnClick';
import { Skeleton } from '@/components/elements/Skeleton';
import { TableSkeleton } from '@/components/elements/TableSkeleton';
import getServerResourceUsage, { ServerPowerState, ServerStats, setServerStatsCache } from '@/api/server/getServerResourceUsage';
import { bytesToString } from '@/lib/formatters';
import ServerStatusBox from '@/components/elements/ServerStatusBox';
import { setCachedServer, prefetchServerChunk } from '@/lib/serverCache';

interface InstanceFleetRowProps {
    server: Server;
    currentStatus?: string;
    initialStats?: {
        status?: string;
        memory_bytes?: number;
        cpu_absolute?: number;
        disk_bytes?: number;
        network_rx_bytes?: number;
        network_tx_bytes?: number;
        uptime?: number;
    };
    onStatusUpdate?: (uuid: string, status: ServerPowerState | 'suspended' | 'installing' | 'offline') => void;
}

const parseServerStats = (raw: any, isSuspended: boolean): ServerStats | null => {
    if (!raw) return null;
    let st: ServerPowerState = (raw.status as ServerPowerState) || 'offline';
    const mem = raw.memory_bytes ?? raw.memoryUsageInBytes ?? 0;
    if ((st === 'starting' || st === 'running') && mem > 0) {
        st = 'running';
    }
    return {
        status: st,
        isSuspended,
        memoryUsageInBytes: mem,
        cpuUsagePercent: raw.cpu_absolute ?? raw.cpuUsagePercent ?? 0,
        diskUsageInBytes: raw.disk_bytes ?? raw.diskUsageInBytes ?? 0,
        networkRxInBytes: raw.network_rx_bytes ?? raw.networkRxInBytes ?? 0,
        networkTxInBytes: raw.network_tx_bytes ?? raw.networkTxInBytes ?? 0,
        uptime: raw.uptime ?? 0,
    };
};

const InstanceFleetRow: React.FC<InstanceFleetRowProps> = ({ server, currentStatus, initialStats, onStatusUpdate }) => {
    const history = useHistory();
    const alloc = server.allocations?.[0];
    const isSuspended = server.status === 'suspended' || server.isNodeUnderMaintenance;
    const isInstalling = server.status === 'installing' || server.status === 'restoring_backup';

    const [stats, setStats] = useState<ServerStats | null>(() => parseServerStats(initialStats, isSuspended));
    const [isChecking, setIsChecking] = useState(!isSuspended && !isInstalling && !currentStatus && !initialStats);

    // Sync stats whenever parent fleetStats provides fresh data
    useEffect(() => {
        if (initialStats) {
            const parsed = parseServerStats(initialStats, isSuspended);
            if (parsed) {
                setStats(parsed);
                setIsChecking(false);
                if (parsed.status) {
                    onStatusUpdate?.(server.uuid, parsed.status);
                }
            }
        }
    }, [initialStats, isSuspended, server.uuid, onStatusUpdate]);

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

        // If we do not have stats yet from the parent fleet payload, fetch on mount
        if (!initialStats) {
            getServerResourceUsage(server.uuid)
                .then((data) => {
                    if (isMounted) {
                        setStats(data);
                        setIsChecking(false);
                        const effectiveStatus = (data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0))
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
        }

        const timer = setInterval(() => {
            getServerResourceUsage(server.uuid)
                .then((data) => {
                    if (isMounted) {
                        setStats(data);
                        const effectiveStatus = (data.status === 'running' || (data.status === 'starting' && data.memoryUsageInBytes > 0))
                            ? 'running'
                            : data.status;
                        onStatusUpdate?.(server.uuid, effectiveStatus);
                    }
                })
                .catch(() => {});
        }, 20000);

        return () => {
            isMounted = false;
            clearInterval(timer);
        };
    }, [server.uuid, isSuspended, isInstalling]);

    const activeStatus = stats?.status || currentStatus;

    let statusKey = 'offline';

    if (isSuspended || activeStatus === 'suspended') {
        statusKey = 'suspended';
    } else if (isInstalling || activeStatus === 'installing') {
        statusKey = 'installing';
    } else if (isChecking && !stats && !currentStatus) {
        statusKey = 'syncing';
    } else if (activeStatus === 'running' || (activeStatus === 'starting' && (stats?.memoryUsageInBytes ?? 0) > 0)) {
        statusKey = 'running';
    } else if (activeStatus === 'starting') {
        statusKey = 'starting';
    } else if (activeStatus === 'restarting') {
        statusKey = 'restarting';
    } else if (activeStatus === 'stopping') {
        statusKey = 'stopping';
    } else {
        statusKey = 'offline';
    }
    const isBooting = statusKey === 'starting' || statusKey === 'syncing' || statusKey === 'installing';
    const isTelemetryAwaiting = isBooting && (!stats || stats.memoryUsageInBytes === 0);

    const isLive = (statusKey === 'running' || statusKey === 'starting' || statusKey === 'restarting') && !!stats && stats.memoryUsageInBytes > 0;

    // Memory formatting
    const hasMemoryLimit = server.limits.memory > 0;
    const memoryLimitFormatted = hasMemoryLimit
        ? server.limits.memory >= 1024
            ? `${(server.limits.memory / 1024).toFixed(server.limits.memory % 1024 === 0 ? 0 : 1)} GB`
            : `${server.limits.memory.toLocaleString()} MB`
        : null;

    let memoryUsageStr = '0 MB';
    if (isTelemetryAwaiting) {
        memoryUsageStr = '--';
    } else if (isLive && stats) {
        memoryUsageStr = bytesToString(stats.memoryUsageInBytes);
    }

    const memoryPercent = isLive && stats && hasMemoryLimit
        ? Math.min(100, (stats.memoryUsageInBytes / (server.limits.memory * 1024 * 1024)) * 100)
        : 0;

    // CPU formatting
    const hasCpuLimit = server.limits.cpu > 0;
    let cpuUsageStr = '0.0%';
    if (isTelemetryAwaiting) {
        cpuUsageStr = '--';
    } else if (isLive && stats) {
        cpuUsageStr = `${stats.cpuUsagePercent.toFixed(1)}%`;
    }

    const cpuPercent = isLive && stats
        ? hasCpuLimit
            ? Math.min(100, (stats.cpuUsagePercent / server.limits.cpu) * 100)
            : Math.min(100, stats.cpuUsagePercent)
        : 0;

    return (
        <tr
            className="h-[54px] hover:bg-[#080808] transition-colors group cursor-pointer"
            onMouseEnter={() => {
                setCachedServer(server);
                prefetchServerChunk();
            }}
            onClick={() => {
                setCachedServer(server);
                history.push(`/server/${server.id}`);
            }}
        >
            {/* Server ID */}
            <td className="py-2 px-3 sm:px-4 font-mono text-[11px] text-[#737373] group-hover:text-[#A0A0A0] whitespace-nowrap">
                <div className="min-h-[34px] flex items-center">
                    {server.id}
                </div>
            </td>

            {/* Server Name (no duplicate ID underneath) */}
            <td className="py-2 px-3 sm:px-4 whitespace-nowrap">
                <div className="min-h-[34px] flex items-center">
                    <span className="font-sans text-xs sm:text-sm font-medium text-[#FFFFFF] tracking-tight truncate max-w-[160px] sm:max-w-[200px]" title={server.name}>
                        {server.name}
                    </span>
                </div>
            </td>

            {/* Status Box */}
            <td className="py-2 px-3 whitespace-nowrap">
                <div className="gta-row-status min-h-[34px] flex items-center">
                    <ServerStatusBox status={statusKey} size="small" />
                </div>
            </td>

            {/* Host Node */}
            <td className="py-2 px-3 text-xs font-mono text-[#D4D4D4] whitespace-nowrap">
                <div className="min-h-[34px] flex items-center max-w-[150px] truncate" title={server.node || 'Local Node'}>
                    <span className="truncate">{server.node || 'Local Node'}</span>
                </div>
            </td>

            {/* Connection Address with CopyOnClick */}
            <td className="py-2 px-3 whitespace-nowrap">
                <div className="min-h-[34px] flex items-center">
                    {alloc ? (
                        <CopyOnClick text={`${alloc.alias || alloc.ip}:${alloc.port}`}>
                            <div className="gta-row-address inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#0A0A0A] border border-[#1A1A1A] hover:border-[#333333] font-mono text-[11px] text-[#D4D4D4] hover:text-[#FFFFFF] cursor-pointer transition-colors">
                                <span>{alloc.alias || alloc.ip}:{alloc.port}</span>
                                <svg className="w-3 h-3 text-[#6B7280]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                </svg>
                            </div>
                        </CopyOnClick>
                    ) : (
                        <span className="font-mono text-xs text-[#525252]">—</span>
                    )}
                </div>
            </td>

            {/* Memory */}
            <td className="py-2 px-3 whitespace-nowrap">
                <div className="min-h-[34px] flex flex-col justify-center">
                    <div className="font-mono text-xs text-[#FFFFFF] flex items-baseline">
                        {isTelemetryAwaiting ? (
                            <span className="text-[#A0A0A0] font-normal animate-pulse">--</span>
                        ) : (
                            <span>{memoryUsageStr}</span>
                        )}
                        {hasMemoryLimit ? (
                            <span className="text-[#737373] text-[11px] ml-1">/ {memoryLimitFormatted}</span>
                        ) : (
                            <span className="text-[#525252] text-[10px] ml-1.5 font-sans">(Unlimited)</span>
                        )}
                    </div>
                    <div className="h-1 w-20 bg-[#141414] rounded-full overflow-hidden mt-1">
                        {isTelemetryAwaiting ? (
                            <div className="h-full bg-blue-500/40 rounded-full animate-pulse w-full" />
                        ) : memoryPercent > 0.5 ? (
                            <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                    memoryPercent >= 90 ? 'bg-rose-500' : 'bg-neutral-300 dark:bg-neutral-400'
                                }`}
                                style={{ width: `${memoryPercent}%` }}
                            />
                        ) : null}
                    </div>
                </div>
            </td>

            {/* CPU */}
            <td className="py-2 px-3 whitespace-nowrap">
                <div className="min-h-[34px] flex flex-col justify-center">
                    <div className="font-mono text-xs text-[#FFFFFF] flex items-baseline">
                        {isTelemetryAwaiting ? (
                            <span className="text-[#A0A0A0] font-normal animate-pulse">--</span>
                        ) : (
                            <span>{cpuUsageStr}</span>
                        )}
                        {hasCpuLimit && (
                            <span className="text-[#737373] text-[11px] ml-1">/ {server.limits.cpu}%</span>
                        )}
                    </div>
                    <div className="h-1 w-16 bg-[#141414] rounded-full overflow-hidden mt-1">
                        {isTelemetryAwaiting ? (
                            <div className="h-full bg-blue-500/40 rounded-full animate-pulse w-full" />
                        ) : cpuPercent > 0.5 ? (
                            <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                    cpuPercent >= 90 ? 'bg-rose-500' : 'bg-neutral-300 dark:bg-neutral-400'
                                }`}
                                style={{ width: `${cpuPercent}%` }}
                            />
                        ) : null}
                    </div>
                </div>
            </td>

            {/* Actions (Sticky right edge to ensure Console button is always visible) */}
            <td className="py-2 px-3 sm:px-4 text-right whitespace-nowrap sticky right-0 bg-[#000000] group-hover:bg-[#080808] z-10 transition-colors shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.6)]">
                <div className="min-h-[34px] flex items-center justify-end">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setCachedServer(server);
                            history.push(`/server/${server.id}`);
                        }}
                        className="gta-fleet-console-btn px-3 py-1.5 rounded-full bg-[#FFFFFF] hover:bg-[#E5E5E5] text-[#000000] text-xs font-semibold transition-all cursor-pointer border-none shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                        <span>Console</span>
                        <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                    </button>
                </div>
            </td>
        </tr>
    );
};

export const InstanceFleetView: React.FC = () => {
    const history = useHistory();
    const { isAdmin } = useUserRole();
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const [filterType, setFilterType] = useState<'all' | 'running' | 'stopped'>('all');
    const [pageSize, setPageSize] = useState<number>(25);
    const [page, setPage] = useState(1);
    const [serverStatuses, setServerStatuses] = useState<Record<string, string>>({});

    // Debounce search input by 300ms to eliminate redundant API queries under high concurrency
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedQuery(searchQuery.trim());
            setPage(1);
        }, 300);
        return () => clearTimeout(handler);
    }, [searchQuery]);

    const handleStatusUpdate = useCallback((uuid: string, status: string) => {
        setServerStatuses((prev) => {
            if (prev[uuid] === status) return prev;
            return { ...prev, [uuid]: status };
        });
    }, []);

    // Fleet-wide stats directly from database (server-cached for 10s)
    const { data: fleetStats } = useSWR<FleetStats>(
        ['/api/client/stats', isAdmin],
        () => getFleetStats(isAdmin ? 'admin-all' : undefined),
        { refreshInterval: 15000 }
    );

    // Fetch paginated servers from backend (25 rows per page)
    const { data: servers } = useSWR<PaginatedResult<Server>>(
        ['/api/client/servers-fleet', isAdmin, page, pageSize, debouncedQuery],
        () =>
            getServers({
                page,
                perPage: pageSize,
                query: debouncedQuery || undefined,
                type: isAdmin ? 'admin-all' : undefined,
            }),
        { revalidateOnFocus: false }
    );

    const allServers = servers?.items || [];
    const pagination = servers?.pagination;
    const totalPages = pagination?.totalPages || 1;
    const totalItems = pagination?.total || 0;

    // Synchronize fleet-wide server power statuses and cache from backend stats
    useEffect(() => {
        if (fleetStats?.statuses && Object.keys(fleetStats.statuses).length > 0) {
            setServerStatuses((prev) => ({ ...fleetStats.statuses, ...prev }));
        }
        if (fleetStats?.resources && Object.keys(fleetStats.resources).length > 0) {
            Object.entries(fleetStats.resources).forEach(([uuid, res]: [string, any]) => {
                let st: ServerPowerState = res.status || 'offline';
                const mem = res.memory_bytes ?? 0;
                if ((st === 'starting' || st === 'running') && mem > 0) {
                    st = 'running';
                }
                setServerStatsCache(
                    uuid,
                    {
                        status: st,
                        isSuspended: false,
                        memoryUsageInBytes: mem,
                        cpuUsagePercent: res.cpu_absolute ?? 0,
                        diskUsageInBytes: res.disk_bytes ?? 0,
                        networkRxInBytes: res.network_rx_bytes ?? 0,
                        networkTxInBytes: res.network_tx_bytes ?? 0,
                        uptime: res.uptime ?? 0,
                    },
                    25000
                );
            });
        }
    }, [fleetStats?.statuses, fleetStats?.resources]);

    const telemetry = useMemo(() => {
        let totalCpu = fleetStats?.cpu ?? 0;
        let totalMemory = fleetStats?.memory ?? 0;
        let totalDisk = fleetStats?.disk ?? 0;

        if (!fleetStats) {
            allServers.forEach((server) => {
                totalCpu += server.limits.cpu || 0;
                totalMemory += server.limits.memory || 0;
                totalDisk += server.limits.disk || 0;
            });
        }

        const runningCount = fleetStats?.running ?? 0;
        const totalInstances = fleetStats?.total ?? totalItems;
        const stoppedCount = Math.max(0, totalInstances - runningCount);

        return {
            totalInstances,
            runningCount,
            stoppedCount,
            totalCpu,
            totalMemory,
            totalDisk,
        };
    }, [allServers, fleetStats, totalItems]);

    const allocatedCores = telemetry.totalCpu / 100;
    const allocatedCoresFormatted = allocatedCores >= 10 ? Math.round(allocatedCores) : allocatedCores.toFixed(1);

    // Apply quick client-side status filter to visible page rows
    const paginatedItems = useMemo(() => {
        if (filterType === 'all') return allServers;
        return allServers.filter((s) => {
            const currentStatus = serverStatuses[s.uuid];
            if (filterType === 'running') return currentStatus === 'running' || currentStatus === 'starting';
            if (filterType === 'stopped') return currentStatus !== 'running' && currentStatus !== 'starting';
            return true;
        });
    }, [allServers, filterType, serverStatuses]);

    return (
        <div className="w-full font-sans select-none pb-12">
            <div className="w-full max-w-[1400px] mx-auto">
                {/* Header: Editorial Page title with SangBleu / Newsreader serif */}
                <div className="gta-fleet-header flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#141414] pb-6 mb-6">
                    <div>
                        <h1 className="text-3xl sm:text-4xl font-serif font-normal text-[#FFFFFF] tracking-tight m-0">
                            {isAdmin ? 'All Instances & Bots' : 'My Servers & Bots'}
                        </h1>
                        <p className="text-xs text-[#8A8A8A] font-sans mt-1.5 m-0 leading-relaxed">
                            {isAdmin
                                ? 'High-performance servers, discord bots, app containers, and instances across all nodes.'
                                : 'Your active servers, bots, and provisioned container environments.'}
                        </p>
                    </div>

                    <div className="gta-fleet-controls flex flex-wrap items-center gap-3.5 sm:gap-4">
                        {/* Filter Pill Switcher */}
                        <div className="flex items-center gap-2.5">
                            <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-wider">Status</span>
                            <div className="gta-fleet-status-group flex items-center bg-[#0A0A0A] border border-[#1F1F1F] rounded-full p-1 gap-1">
                                {(['all', 'running', 'stopped'] as const).map((t) => {
                                    const count =
                                        t === 'all'
                                            ? telemetry.totalInstances
                                            : t === 'running'
                                            ? telemetry.runningCount
                                            : telemetry.stoppedCount;
                                    const isActive = filterType === t;
                                    return (
                                        <button
                                            key={t}
                                            type="button"
                                            onClick={() => setFilterType(t)}
                                            className={`gta-fleet-status-btn inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] uppercase font-mono tracking-wider transition-colors cursor-pointer border-none ${
                                                isActive
                                                    ? 'is-active bg-[#FFFFFF] text-[#000000] font-semibold shadow-sm'
                                                    : 'bg-transparent text-[#737373] hover:text-[#FFFFFF]'
                                            }`}
                                        >
                                            <span>{t}</span>
                                            <span className={isActive ? 'text-[#34D399]' : 'opacity-70'}>{count}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Page Size Dropdown Control */}
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider font-mono text-[#6B7280]">Show</span>
                            <div className="gta-fleet-show flex items-center bg-[#0A0A0A] border border-[#1F1F1F] rounded-full px-3 py-1.5 gap-2 text-xs font-mono">
                                <select
                                    value={pageSize}
                                    onChange={(e) => {
                                        setPageSize(Number(e.target.value));
                                        setPage(1);
                                    }}
                                    className="bg-transparent text-[#FFFFFF] text-[11px] font-mono cursor-pointer border-none outline-none pr-1"
                                >
                                    <option value={25} className="bg-[#0A0A0A] text-[#FFFFFF]">25 rows</option>
                                    <option value={50} className="bg-[#0A0A0A] text-[#FFFFFF]">50 rows</option>
                                    <option value={100} className="bg-[#0A0A0A] text-[#FFFFFF]">100 rows</option>
                                </select>
                            </div>
                        </div>

                        {/* Search Bar */}
                        <div className="gta-fleet-search-wrap relative flex items-center ml-auto">
                            <svg
                                className="w-3.5 h-3.5 text-[#6b6285] absolute left-3.5 pointer-events-none"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={2}
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                            </svg>
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Filter servers, bots, nodes"
                                className="gta-fleet-search w-64 text-xs bg-[#000000] border border-[#1F1F1F] hover:border-[#383838] focus:border-[#FFFFFF] rounded-full pl-9 pr-4 py-2 text-[#FFFFFF] placeholder-[#6b6285] font-mono outline-none transition-colors"
                            />
                        </div>
                    </div>
                </div>

                {/* Fleet Overview Micro-Bento */}
                <div className="gta-kpi-grid grid grid-cols-2 md:grid-cols-4 bg-[#000000] border border-[#1F1F1F] rounded-lg mb-6 divide-y md:divide-y-0 md:divide-x divide-[#141414] overflow-hidden">
                    <div className="gta-kpi-cell p-4 sm:p-5">
                        <span className="text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block">
                            Total Instances
                        </span>
                        <div className="gta-kpi-number text-2xl font-mono font-medium text-[#FFFFFF] mt-1">
                            {!servers && !fleetStats ? (
                                <Skeleton height={28} width={50} rounded="sm" className="my-0.5" />
                            ) : (
                                telemetry.totalInstances
                            )}
                        </div>
                        <span className="text-[10px] font-mono text-[#525252] mt-1 block">
                            {allServers.length > 0 ? `${allServers.length} provisioned in fleet` : 'Provisioned containers'}
                        </span>
                    </div>

                    <div className="gta-kpi-cell p-4 sm:p-5">
                        <span className="text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block">
                            Active Fleet
                        </span>
                        <div className={`gta-kpi-number text-2xl font-mono font-medium mt-1 flex items-center gap-2 ${
                            telemetry.runningCount > 0 ? 'text-[#10B981]' : 'text-[#A0A0A0]'
                        }`}>
                            {!servers && !fleetStats ? (
                                <Skeleton height={28} width={70} rounded="sm" className="my-0.5" />
                            ) : (
                                <>
                                    <span className={`gta-hide-dot w-2 h-2 rounded-full ${
                                        telemetry.runningCount > 0 ? 'bg-[#10B981] animate-pulse' : 'bg-[#525252]'
                                    }`} />
                                    {telemetry.runningCount}{' '}
                                    <span className="gta-kpi-unit text-xs font-normal text-[#737373]">online</span>
                                </>
                            )}
                        </div>
                        <span className="text-[10px] font-mono text-[#525252] mt-1 block">
                            {telemetry.stoppedCount} stopped / standby
                        </span>
                    </div>

                    <div className="gta-kpi-cell p-4 sm:p-5">
                        <span className="text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block">
                            Committed RAM
                        </span>
                        <div className="gta-kpi-number text-2xl font-mono font-medium text-[#FFFFFF] mt-1 flex items-baseline gap-1.5">
                            {!servers && !fleetStats ? (
                                <Skeleton height={28} width={65} rounded="sm" className="my-0.5" />
                            ) : (
                                <>
                                    <span>{(telemetry.totalMemory / 1024).toFixed(1)}</span>
                                    <span className="gta-kpi-unit text-xs font-normal text-[#737373]">GB</span>
                                </>
                            )}
                        </div>
                        <span className="text-[10px] font-mono text-[#525252] mt-1 block">
                            Dedicated memory pool
                        </span>
                    </div>

                    <div className="gta-kpi-cell p-4 sm:p-5">
                        <span className="text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280] block">
                            Allocated CPU
                        </span>
                        <div className="gta-kpi-number text-2xl font-mono font-medium text-[#FFFFFF] mt-1 flex items-baseline gap-1.5">
                            {!servers && !fleetStats ? (
                                <Skeleton height={28} width={60} rounded="sm" className="my-0.5" />
                            ) : (
                                <>
                                    <span>{allocatedCoresFormatted}</span>
                                    <span className="gta-kpi-unit text-xs font-normal text-[#737373]">Cores</span>
                                </>
                            )}
                        </div>
                        <span className="text-[10px] font-mono text-[#525252] mt-1 block">
                            {telemetry.totalCpu.toLocaleString()}% fleet allocation
                        </span>
                    </div>
                </div>

                {/* Main Table View */}
                <div className="gta-fleet-table-wrap bg-[#000000] border border-[#1F1F1F] rounded-lg shadow-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-[#F3F4F6] border-collapse min-w-[940px]">
                            <thead className="bg-[#050505] border-b border-[#141414] text-[10px] font-semibold font-sans uppercase tracking-[0.1em] text-[#6B7280]">
                                <tr>
                                    <th className="py-2.5 px-3 sm:px-4 w-20 whitespace-nowrap">Server ID</th>
                                    <th className="py-2.5 px-3 sm:px-4">Server Name</th>
                                    <th className="py-2.5 px-3 w-28">Status</th>
                                    <th className="py-2.5 px-3">Host Node</th>
                                    <th className="py-2.5 px-3">Connection Address</th>
                                    <th className="py-2.5 px-3 w-32">Memory</th>
                                    <th className="py-2.5 px-3 w-28">CPU</th>
                                    <th className="py-2.5 px-3 sm:px-4 text-right sticky right-0 bg-[#050505] z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.6)]">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#141414]">
                                {!servers ? (
                                    <TableSkeleton
                                        rows={6}
                                        columns={[
                                            { width: '45px', align: 'left' },
                                            { width: '150px', align: 'left' },
                                            { width: '65px', align: 'left' },
                                            { width: '90px', align: 'left' },
                                            { width: '120px', align: 'left' },
                                            { width: '70px', align: 'left' },
                                            { width: '50px', align: 'left' },
                                            { width: '90px', align: 'right' },
                                        ]}
                                    />
                                ) : allServers.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-12 text-center text-xs text-[#737373] font-sans">
                                            No instances or bots found matching criteria.
                                        </td>
                                    </tr>
                                ) : (
                                    paginatedItems.map((server) => (
                                        <InstanceFleetRow
                                            key={server.id}
                                            server={server}
                                            currentStatus={serverStatuses[server.uuid]}
                                            initialStats={fleetStats?.resources?.[server.uuid]}
                                            onStatusUpdate={handleStatusUpdate}
                                        />
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination / Fleet Count Footer */}
                    <div className="gta-fleet-footer bg-[#050505] border-t border-[#141414] px-5 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <div className="text-xs font-mono text-[#737373]">
                            Showing{' '}
                            <span className="text-[#FFFFFF] font-semibold">
                                {totalItems === 0 ? 0 : (page - 1) * pageSize + 1}
                            </span>{' '}
                            to{' '}
                            <span className="text-[#FFFFFF] font-semibold">
                                {Math.min(page * pageSize, totalItems)}
                            </span>{' '}
                            of{' '}
                            <span className="text-[#FFFFFF] font-semibold">
                                {totalItems}
                            </span>{' '}
                            instances & bots ({pageSize} per page)
                        </div>

                        {totalPages > 1 && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={page <= 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors border ${
                                        page <= 1
                                            ? 'opacity-40 cursor-not-allowed bg-transparent border-[#1F1F1F] text-[#525252]'
                                            : 'cursor-pointer bg-[#0A0A0A] text-[#EDEDED] border-[#1F1F1F] hover:bg-[#161616] hover:border-[#383838]'
                                    }`}
                                >
                                    &larr; Prev
                                </button>

                                {Array.from({ length: totalPages }, (_, i) => i + 1)
                                    .filter((p) => {
                                        return (
                                            p === 1 ||
                                            p === totalPages ||
                                            Math.abs(p - page) <= 2
                                        );
                                    })
                                    .map((p, idx, arr) => {
                                        const prevP = arr[idx - 1];
                                        const showEllipsis = prevP && p - prevP > 1;
                                        const isActive = p === page;

                                        return (
                                            <React.Fragment key={p}>
                                                {showEllipsis && (
                                                    <span className="px-1.5 text-xs text-[#525252] font-mono select-none">
                                                        …
                                                    </span>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setPage(p)}
                                                    className={`w-7 h-7 rounded-md text-xs font-mono font-medium transition-colors border ${
                                                        isActive
                                                            ? 'bg-[#FFFFFF] text-[#000000] border-transparent font-bold'
                                                            : 'cursor-pointer bg-[#0A0A0A] text-[#A0A0A0] border-[#1F1F1F] hover:bg-[#161616] hover:text-white'
                                                    }`}
                                                >
                                                    {p}
                                                </button>
                                            </React.Fragment>
                                        );
                                    })}

                                <button
                                    type="button"
                                    disabled={page >= totalPages}
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors border ${
                                        page >= totalPages
                                            ? 'opacity-40 cursor-not-allowed bg-transparent border-[#1F1F1F] text-[#525252]'
                                            : 'cursor-pointer bg-[#0A0A0A] text-[#EDEDED] border-[#1F1F1F] hover:bg-[#161616] hover:border-[#383838]'
                                    }`}
                                >
                                    Next &rarr;
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
export default InstanceFleetView;

