import React, { memo, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEthernet, faHdd, faMemory, faMicrochip, faServer } from '@fortawesome/free-solid-svg-icons';
import { Link } from 'react-router-dom';
import { Server } from '@/api/server/getServer';
import getServerResourceUsage, { ServerPowerState, ServerStats } from '@/api/server/getServerResourceUsage';
import { bytesToString, ip, mbToBytes } from '@/lib/formatters';
import tw from 'twin.macro';
import GreyRowBox from '@/components/elements/GreyRowBox';
import Spinner from '@/components/elements/Spinner';
import CopyOnClick from '@/components/elements/CopyOnClick';
import styled from 'styled-components/macro';
import isEqual from 'react-fast-compare';
import { setCachedServer, prefetchServerChunk } from '@/lib/serverCache';
import { useIpBlur } from '@/lib/useIpBlur';

// Determines if the current value is in an alarm threshold so we can show it in red rather
// than the more faded default style.
const isAlarmState = (current: number, limit: number): boolean => limit > 0 && current / (limit * 1024 * 1024) >= 0.9;

const Icon = memo(
    styled(FontAwesomeIcon)<{ $alarm: boolean }>`
        ${(props) => (props.$alarm ? tw`text-red-400` : tw`text-neutral-500`)};
    `,
    isEqual
);

const IconDescription = styled.p<{ $alarm: boolean }>`
    ${tw`text-sm font-mono ml-2`};
    ${(props) => (props.$alarm ? tw`text-red-500` : tw`text-[#1a1a1a] dark:text-[#ededed]`)};
`;

const StatusIndicatorBox = styled(GreyRowBox)<{ $status: ServerPowerState | undefined }>`
    ${tw`grid grid-cols-12 gap-4 relative`};

    & .status-bar {
        ${tw`w-2 bg-red-500 absolute right-0 z-20 rounded-full m-1 opacity-50 transition-all duration-150`};
        height: calc(100% - 0.5rem);

        ${({ $status }) =>
            !$status || $status === 'offline'
                ? tw`bg-red-500`
                : $status === 'running'
                ? tw`bg-green-500`
                : tw`bg-yellow-500`};
    }

    &:hover .status-bar {
        ${tw`opacity-75`};
    }
`;

type Timer = ReturnType<typeof setInterval>;

export default ({ server, className }: { server: Server; className?: string }) => {
    const interval = useRef<Timer>(null) as React.MutableRefObject<Timer>;
    const [isSuspended, setIsSuspended] = useState(server.status === 'suspended');
    const [stats, setStats] = useState<ServerStats | null>(null);
    const [ipBlurred] = useIpBlur();

    const getStats = () =>
        getServerResourceUsage(server.uuid)
            .then((data) => setStats(data))
            .catch((error) => console.error(error));

    useEffect(() => {
        setIsSuspended(stats?.isSuspended || server.status === 'suspended');
    }, [stats?.isSuspended, server.status]);

    useEffect(() => {
        // Don't waste a HTTP request if there is nothing important to show to the user because
        // the server is suspended.
        if (isSuspended) return;

        getStats().then(() => {
            interval.current = setInterval(() => getStats(), 30000);
        });

        return () => {
            interval.current && clearInterval(interval.current);
        };
    }, [isSuspended]);

    const alarms = { cpu: false, memory: false, disk: false };
    if (stats) {
        alarms.cpu = server.limits.cpu === 0 ? false : stats.cpuUsagePercent >= server.limits.cpu * 0.9;
        alarms.memory = isAlarmState(stats.memoryUsageInBytes, server.limits.memory);
        alarms.disk = server.limits.disk === 0 ? false : isAlarmState(stats.diskUsageInBytes, server.limits.disk);
    }

    const diskLimit = server.limits.disk !== 0 ? bytesToString(mbToBytes(server.limits.disk)) : 'Unlimited';
    const memoryLimit = server.limits.memory !== 0 ? bytesToString(mbToBytes(server.limits.memory)) : 'Unlimited';
    const cpuLimit = server.limits.cpu !== 0 ? server.limits.cpu + ' %' : 'Unlimited';

    return (
        <StatusIndicatorBox
            as={Link}
            to={`/server/${server.id}`}
            className={className}
            $status={stats?.status}
            onMouseEnter={() => {
                setCachedServer(server);
                prefetchServerChunk();
            }}
            onClick={() => {
                setCachedServer(server);
            }}
        >
            <div css={tw`flex items-center col-span-12 sm:col-span-5 lg:col-span-6`}>
                <div className={'icon mr-4'}>
                    <FontAwesomeIcon icon={faServer} />
                </div>
                <div>
                    <p css={tw`text-base font-sans font-medium text-[#1a1a1a] dark:text-white break-words`}>{server.name}</p>
                    {!!server.description && (
                        <p css={tw`text-sm text-[#656b6b] dark:text-[#a0a0a0] break-words line-clamp-2`}>{server.description}</p>
                    )}
                    {(server.expiresAt || server.billingAmount) && (
                        <div css={tw`flex items-center gap-2 mt-1 text-xs font-mono flex-wrap`}>
                            {server.expiresAt ? (
                                <span css={tw`text-[#656b6b] dark:text-[#a0a0a0] flex items-center gap-1`}>
                                    <span css={tw`text-emerald-500`}>●</span>
                                    <span>
                                        {(() => {
                                            const exp = new Date(server.expiresAt);
                                            const today = new Date();
                                            today.setHours(0, 0, 0, 0);
                                            const diff = Math.round((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                                            if (diff > 0) return `Expires in ${diff}d (${exp.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`;
                                            if (diff === 0) return 'Expires today';
                                            return `Expired ${Math.abs(diff)}d ago`;
                                        })()}
                                    </span>
                                </span>
                            ) : (
                                <span css={tw`text-[#656b6b] dark:text-[#a0a0a0] flex items-center gap-1`}>
                                    <span css={tw`text-emerald-500`}>●</span>
                                    <span>Never expires</span>
                                </span>
                            )}
                            {server.billingAmount && (
                                <span css={tw`text-[#b45309] dark:text-amber-400 font-semibold bg-amber-100 dark:bg-amber-950/30 px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-500/20`}>
                                    ₹{server.billingAmount.toLocaleString('en-IN')}/mo to renew
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </div>
            <div css={tw`flex-1 ml-4 lg:block lg:col-span-2 hidden`}>
                <div css={tw`flex justify-center items-center`}>
                    <FontAwesomeIcon icon={faEthernet} css={tw`text-[#656b6b] dark:text-[#a0a0a0]`} />
                    {server.allocations
                        .filter((alloc) => alloc.isDefault)
                        .map((allocation) => {
                            const allocText = `${allocation.alias || ip(allocation.ip)}:${allocation.port}`;
                            return (
                                <CopyOnClick key={allocation.ip + allocation.port.toString()} text={allocText}>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                        }}
                                        css={tw`text-sm font-mono text-[#656b6b] dark:text-[#a0a0a0] hover:text-[#10b981] ml-2 cursor-pointer transition-colors bg-transparent border-0 p-0`}
                                        className={`transition-all duration-200 ${ipBlurred ? 'blur-[5px] select-none' : ''}`}
                                        title="Click to copy IP:Port"
                                    >
                                        {allocText}
                                    </button>
                                </CopyOnClick>
                            );
                        })}
                </div>
            </div>
            <div css={tw`hidden col-span-7 lg:col-span-4 sm:flex items-baseline justify-center`}>
                {!stats || isSuspended ? (
                    isSuspended ? (
                        <div css={tw`flex-1 text-center`}>
                            <span css={tw`bg-red-500 rounded px-2 py-1 text-red-100 text-xs`}>
                                {server.status === 'suspended' ? 'Suspended' : 'Connection Error'}
                            </span>
                        </div>
                    ) : server.isTransferring || server.status ? (
                        <div css={tw`flex-1 text-center`}>
                            <span css={tw`bg-neutral-500 rounded px-2 py-1 text-neutral-100 text-xs`}>
                                {server.isTransferring
                                    ? 'Transferring'
                                    : server.status === 'installing'
                                    ? 'Installing'
                                    : server.status === 'restoring_backup'
                                    ? 'Restoring Backup'
                                    : 'Unavailable'}
                            </span>
                        </div>
                    ) : (
                        <Spinner size={'small'} />
                    )
                ) : (
                    <React.Fragment>
                        <div css={tw`flex-1 ml-4 sm:block hidden`}>
                            <div css={tw`flex justify-center`}>
                                <Icon icon={faMicrochip} $alarm={alarms.cpu} />
                                <IconDescription $alarm={alarms.cpu}>
                                    {stats.cpuUsagePercent.toFixed(2)} %
                                </IconDescription>
                            </div>
                            <p css={tw`text-xs font-mono text-[#656b6b] dark:text-[#a0a0a0] text-center mt-1`}>of {cpuLimit}</p>
                        </div>
                        <div css={tw`flex-1 ml-4 sm:block hidden`}>
                            <div css={tw`flex justify-center`}>
                                <Icon icon={faMemory} $alarm={alarms.memory} />
                                <IconDescription $alarm={alarms.memory}>
                                    {bytesToString(stats.memoryUsageInBytes)}
                                </IconDescription>
                            </div>
                            <p css={tw`text-xs font-mono text-[#656b6b] dark:text-[#a0a0a0] text-center mt-1`}>of {memoryLimit}</p>
                        </div>
                        <div css={tw`flex-1 ml-4 sm:block hidden`}>
                            <div css={tw`flex justify-center`}>
                                <Icon icon={faHdd} $alarm={alarms.disk} />
                                <IconDescription $alarm={alarms.disk}>
                                    {bytesToString(stats.diskUsageInBytes)}
                                </IconDescription>
                            </div>
                            <p css={tw`text-xs font-mono text-[#656b6b] dark:text-[#a0a0a0] text-center mt-1`}>of {diskLimit}</p>
                        </div>
                    </React.Fragment>
                )}
            </div>
            <div className={'status-bar'} />
        </StatusIndicatorBox>
    );
};
