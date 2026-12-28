import { Server } from '@/api/server/getServer';

export const isLunarShieldServer = (s: Pick<Server, 'nestName' | 'eggName'> | null | undefined): boolean => {
    if (!s) return false;
    return s.nestName === 'Lunar Shield' || (s.eggName?.startsWith('Lunar Shield') ?? false);
};

export const getLunarShieldRoleOrder = (s: Pick<Server, 'eggName' | 'name'>): number => {
    const label = `${s.eggName || ''} ${s.name}`.toLowerCase();
    if (label.includes('sg edge')) return 1;
    if (label.includes('limbo') || label.includes('auth lobby')) return 2;
    if (label.includes('mumbai')) return 3;
    return 4;
};

export const getLunarShieldRoleLabel = (
    s: Pick<Server, 'eggName' | 'name'>
): 'SG Edge' | 'Auth Limbo' | 'Mumbai Proxy' | 'Mesh Node' => {
    const order = getLunarShieldRoleOrder(s);
    if (order === 1) return 'SG Edge';
    if (order === 2) return 'Auth Limbo';
    if (order === 3) return 'Mumbai Proxy';
    return 'Mesh Node';
};

/**
 * Derive a per-project mesh key so multiple Lunar Shield setups owned by the
 * same user stay grouped separately.
 * Supports explicit `[lunar-shield-mesh:<slug>]` tags in description or falls
 * back to stripping role suffixes from the server name.
 */
export const getLunarShieldMeshKey = (s: Pick<Server, 'name' | 'description'>): string => {
    const descMatch = (s.description || '').match(/\[lunar-shield-mesh:([^\]]+)\]/i);
    if (descMatch && descMatch[1]) {
        return descMatch[1].trim().toLowerCase();
    }

    const stripped = (s.name || '')
        .replace(/\s*[-|:]\s*(sg\s*edge|auth\s*(limbo|lobby)|mumbai\s*proxy|nanolimbo).*$/i, '')
        .replace(/\b(lunar\s*shield)\b/gi, '')
        .trim()
        .toLowerCase();

    return stripped || 'default';
};

export const getLunarShieldMeshTitle = (meshServers: Server[]): string => {
    if (!meshServers.length) return 'Lunar Shield Proxy Mesh';
    const first = meshServers[0];
    const key = getLunarShieldMeshKey(first);
    if (key === 'default') return 'Lunar Shield Proxy Mesh';

    const rawPrefix = (first.name || '')
        .replace(/\s*[-|:]\s*(sg\s*edge|auth\s*(limbo|lobby)|mumbai\s*proxy|nanolimbo).*$/i, '')
        .trim();

    return rawPrefix ? `${rawPrefix} — Lunar Shield Mesh` : `${key.toUpperCase()} — Lunar Shield Mesh`;
};
