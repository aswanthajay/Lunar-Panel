import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'lunar_blur_ip';
const EVENT_NAME = 'lunar:ip-blur-change';

const readBlurred = (): boolean => {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        return saved === null ? true : saved !== 'false';
    } catch {
        return true;
    }
};

export const useIpBlur = (): [boolean, () => void] => {
    const [blurred, setBlurred] = useState<boolean>(readBlurred);

    useEffect(() => {
        const sync = () => setBlurred(readBlurred());
        window.addEventListener(EVENT_NAME, sync);
        window.addEventListener('storage', sync);
        return () => {
            window.removeEventListener(EVENT_NAME, sync);
            window.removeEventListener('storage', sync);
        };
    }, []);

    const toggle = useCallback(() => {
        const next = !readBlurred();
        try {
            window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
        } catch {
            // ignore storage errors
        }
        setBlurred(next);
        window.dispatchEvent(new Event(EVENT_NAME));
    }, []);

    return [blurred, toggle];
};
