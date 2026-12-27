import http, { FractalResponseData, FractalResponseList } from '@/api/http';
import { rawDataToServerAllocation, rawDataToServerEggVariable } from '@/api/transformers';
import { ServerEggVariable, ServerStatus } from '@/api/server/types';
import { setCachedServer } from '@/lib/serverCache';

export interface Allocation {
    id: number;
    ip: string;
    alias: string | null;
    port: number;
    notes: string | null;
    isDefault: boolean;
}

export interface Server {
    id: string;
    internalId: number | string;
    uuid: string;
    name: string;
    node: string;
    isNodeUnderMaintenance: boolean;
    status: ServerStatus;
    sftpDetails: {
        ip: string;
        port: number;
    };
    invocation: string;
    dockerImage: string;
    eggName?: string | null;
    nestName?: string | null;
    description: string;
    limits: {
        memory: number;
        swap: number;
        disk: number;
        io: number;
        cpu: number;
        threads: string;
    };
    eggFeatures: string[];
    featureLimits: {
        databases: number;
        allocations: number;
        backups: number;
    };
    isTransferring: boolean;
    variables: ServerEggVariable[];
    allocations: Allocation[];
    expiresAt: string | null;
    isExpired: boolean;
    billingAmount: number | null;
    billingCurrency: string;
    gameType: string;
    isMinecraft: boolean;
    isBedrock: boolean;
    isSamp: boolean;
    isFiveM: boolean;
    txadminPort?: number | null;
    txadminUrl?: string | null;
    votionCodeMode?: 'both' | 'full' | 'lite';
}

export const rawDataToServerObject = ({ attributes: data }: FractalResponseData): Server => ({
    id: data.identifier,
    internalId: data.internal_id,
    uuid: data.uuid,
    name: data.name,
    node: data.node,
    isNodeUnderMaintenance: data.is_node_under_maintenance,
    status: data.status,
    invocation: data.invocation,
    dockerImage: data.docker_image,
    eggName: data.egg_name || null,
    nestName: data.nest_name || null,
    sftpDetails: {
        ip: data.sftp_details.ip,
        port: data.sftp_details.port,
    },
    description: data.description ? (data.description.length > 0 ? data.description : null) : null,
    limits: { ...data.limits },
    eggFeatures: data.egg_features || [],
    featureLimits: { ...data.feature_limits },
    isTransferring: data.is_transferring,
    expiresAt: data.expires_at || null,
    isExpired: Boolean(data.is_expired),
    billingAmount: data.billing_amount !== undefined && data.billing_amount !== null ? Number(data.billing_amount) : null,
    billingCurrency: data.billing_currency || 'INR',
    gameType: data.game_type || 'auto',
    isMinecraft: Boolean(data.is_minecraft),
    isBedrock: Boolean(data.is_bedrock),
    isSamp: Boolean(data.is_samp),
    isFiveM: Boolean(data.is_fivem),
    txadminPort: data.txadmin_port ? Number(data.txadmin_port) : null,
    txadminUrl: data.txadmin_url || null,
    votionCodeMode: data.votion_code_mode || 'both',
    variables: ((data.relationships?.variables as FractalResponseList | undefined)?.data || []).map(
        rawDataToServerEggVariable
    ),
    allocations: ((data.relationships?.allocations as FractalResponseList | undefined)?.data || []).map(
        rawDataToServerAllocation
    ),
});

export default (uuid: string): Promise<[Server, string[]]> => {
    return new Promise((resolve, reject) => {
        http.get(`/api/client/servers/${uuid}`)
            .then(({ data }) => {
                const server = rawDataToServerObject(data);
                // eslint-disable-next-line camelcase
                const permissions = data.meta?.is_server_owner ? ['*'] : data.meta?.user_permissions || [];
                setCachedServer(server, permissions);
                return resolve([server, permissions]);
            })
            .catch(reject);
    });
};
