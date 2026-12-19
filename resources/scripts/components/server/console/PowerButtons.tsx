import React, { useEffect, useState } from 'react';
import Can from '@/components/elements/Can';
import { ServerContext } from '@/state/server';
import { PowerAction } from '@/components/server/console/ServerConsoleContainer';
import { Dialog } from '@/components/elements/dialog';

interface PowerButtonProps {
    className?: string;
}

export default ({ className }: PowerButtonProps) => {
    const [open, setOpen] = useState(false);
    const rawStatus = ServerContext.useStoreState((state) => state.status.value);
    const isRestarting = ServerContext.useStoreState((state) => state.status.isRestarting);
    const setIsRestarting = ServerContext.useStoreActions((actions) => actions.status.setIsRestarting);
    const status = rawStatus || 'offline';
    const instance = ServerContext.useStoreState((state) => state.socket.instance);

    const isOffline = status === 'offline';
    const isStopping = status === 'stopping';
    const isStarting = status === 'starting';
    const killable = isStopping;

    const onButtonClick = (
        action: PowerAction | 'kill-confirmed',
        e: React.MouseEvent<HTMLButtonElement, MouseEvent>
    ): void => {
        e.preventDefault();
        if (action === 'kill') {
            return setOpen(true);
        }

        if (action === 'restart') {
            setIsRestarting(true);
        } else if (action === 'start' || action === 'stop' || action === 'kill-confirmed') {
            setIsRestarting(false);
        }

        if (instance) {
            setOpen(false);
            instance.send('set state', action === 'kill-confirmed' ? 'kill' : action);
        }
    };

    useEffect(() => {
        if (status === 'offline') {
            setOpen(false);
        }
    }, [status]);

    return (
        <div className={className}>
            <Dialog.Confirm
                open={open}
                hideCloseIcon
                onClose={() => setOpen(false)}
                title={'Forcibly Stop Process'}
                confirm={'Continue'}
                onConfirmed={onButtonClick.bind(this, 'kill-confirmed')}
            >
                Forcibly stopping a server can lead to data corruption.
            </Dialog.Confirm>
            <Can action={'control.start'}>
                <button
                    type="button"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-medium text-xs text-[#09090b] bg-[#fafafa] hover:bg-[#e4e4e7] transition-colors cursor-pointer border border-[#fafafa] disabled:opacity-30 disabled:pointer-events-none disabled:cursor-not-allowed select-none"
                    disabled={!isOffline}
                    onClick={onButtonClick.bind(this, 'start')}
                >
                    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                    </svg>
                    <span>Start</span>
                </button>
            </Can>
            <Can action={'control.restart'}>
                <button
                    type="button"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-medium text-xs text-[#f4f4f5] bg-[#121215] hover:bg-[#1c1c21] border border-[#27272a] hover:border-[#3f3f46] transition-colors cursor-pointer disabled:opacity-30 disabled:text-neutral-500 disabled:border-[#1F1F1F] disabled:bg-[#0A0A0A] disabled:pointer-events-none disabled:cursor-not-allowed select-none"
                    disabled={isOffline || isStarting || isStopping || isRestarting}
                    onClick={onButtonClick.bind(this, 'restart')}
                >
                    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span>Restart</span>
                </button>
            </Can>
            <Can action={'control.stop'}>
                <button
                    type="button"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-medium text-xs text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 hover:border-rose-500/50 transition-colors cursor-pointer disabled:opacity-30 disabled:text-neutral-500 disabled:bg-[#0A0A0A] disabled:border-[#1F1F1F] disabled:pointer-events-none disabled:cursor-not-allowed select-none"
                    disabled={isOffline}
                    onClick={onButtonClick.bind(this, killable ? 'kill' : 'stop')}
                >
                    <span className="w-2 h-2 rounded-[2px] bg-[#ff6b6b] shrink-0" />
                    <span>{killable ? 'Kill' : 'Stop'}</span>
                </button>
            </Can>
        </div>
    );
};
