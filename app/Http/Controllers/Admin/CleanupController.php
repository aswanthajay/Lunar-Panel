<?php

namespace Pterodactyl\Http\Controllers\Admin;

use Illuminate\View\View;
use GuzzleHttp\Client;
use Illuminate\Http\Request;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Http\RedirectResponse;
use Prologue\Alerts\AlertsMessageBag;
use Pterodactyl\Models\ServerTransfer;
use Pterodactyl\Http\Controllers\Controller;
use GuzzleHttp\Exception\ClientException;

class CleanupController extends Controller
{
    public function __construct(private AlertsMessageBag $alert)
    {
    }

    /**
     * Render the Transferred Backups & Orphan Containers Cleanup center.
     */
    public function index(): View
    {
        $transfers = ServerTransfer::query()
            ->where('successful', true)
            ->where('archived', false)
            ->with(['server.node', 'oldNode', 'newNode'])
            ->latest('id')
            ->get();

        $liveCount = 0;
        $staleCount = 0;
        $totalDiskMb = 0;

        foreach ($transfers as $t) {
            $hasServer = !is_null($t->server);
            $hasOldNode = !is_null($t->oldNode);
            $sameNode = $hasServer && ((int) $t->old_node === (int) $t->server->node_id);

            if ($hasServer && $hasOldNode && !$sameNode) {
                $liveCount++;
                $totalDiskMb += (int) ($t->server->disk ?? 0);
            } else {
                $staleCount++;
            }
        }

        $nodes = Node::query()
            ->withCount('servers')
            ->orderBy('name')
            ->get();

        $inProgressCount = ServerTransfer::query()->whereNull('successful')->count();

        return view('admin.cleanup.index', [
            'transfers' => $transfers,
            'liveCount' => $liveCount,
            'staleCount' => $staleCount,
            'totalDiskGb' => round($totalDiskMb / 1024, 1),
            'nodes' => $nodes,
            'inProgressCount' => $inProgressCount,
        ]);
    }

    /**
     * Delete selected or ALL preserved old-node server copies safely.
     */
    public function deleteTransfers(Request $request): RedirectResponse
    {
        $mode = $request->input('mode', 'selected');
        $skipRemote = $request->boolean('dismiss_only');
        $transferIds = array_filter(array_map('intval', (array) $request->input('transfer_ids', [])));

        $query = ServerTransfer::query()
            ->where('successful', true)
            ->where('archived', false)
            ->with(['server', 'oldNode']);

        if ($mode !== 'all') {
            if (empty($transferIds)) {
                $this->alert->warning('Select at least one transferred server copy to clean up.')->flash();
                return redirect()->route('admin.cleanup');
            }
            $query->whereIn('id', $transferIds);
        }

        $transfers = $query->get();
        if ($transfers->isEmpty()) {
            $this->alert->info('No pending transferred server copies matched your request.')->flash();
            return redirect()->route('admin.cleanup');
        }

        $user = $request->user();
        $deleted = 0;
        $alreadyGone = 0;
        $archivedStale = 0;
        $failed = [];
        $blocked = [];

        foreach ($transfers as $t) {
            // If dismiss-only, simply mark archived without touching Wings.
            if ($skipRemote) {
                $this->markTransferArchived($t->id);
                $archivedStale++;
                continue;
            }

            // If server or old node no longer exists in DB, mark stale entry archived.
            if (is_null($t->server) || is_null($t->oldNode)) {
                $this->markTransferArchived($t->id);
                $archivedStale++;
                continue;
            }

            // SAFETY GUARD: Never delete from the node currently hosting the active server!
            if ((int) $t->old_node === (int) $t->server->node_id) {
                $blocked[] = "#{$t->id} ({$t->server->name}: old node equals active node)";
                continue;
            }

            // SAFETY GUARD: Never touch if an active transfer is currently running for this server.
            $inProgress = ServerTransfer::query()
                ->where('server_id', $t->server_id)
                ->whereNull('successful')
                ->exists();
            if ($inProgress) {
                $blocked[] = "#{$t->id} ({$t->server->name}: transfer currently in progress)";
                continue;
            }

            try {
                $this->makeWingsClient($t->oldNode)->delete('/api/servers/' . $t->server->uuid);
                $this->markTransferArchived($t->id);
                $deleted++;

                Log::warning('Admin cleanup deleted preserved old-node transfer copy.', [
                    'admin_id' => $user?->id,
                    'admin_email' => $user?->email,
                    'transfer_id' => $t->id,
                    'server_id' => $t->server->id,
                    'server_uuid' => $t->server->uuid,
                    'old_node_id' => $t->old_node,
                    'old_node_name' => $t->oldNode->name,
                ]);
            } catch (ClientException $e) {
                if ($e->getResponse()->getStatusCode() === 404) {
                    // Remote copy is already gone — safe to mark cleaned.
                    $this->markTransferArchived($t->id);
                    $alreadyGone++;
                } else {
                    $failed[] = "#{$t->id} ({$t->oldNode->name}: HTTP {$e->getResponse()->getStatusCode()})";
                }
            } catch (\Throwable $e) {
                $failed[] = "#{$t->id} ({$t->oldNode->name}: {$e->getMessage()})";
            }
        }

        $parts = [];
        if ($deleted > 0) $parts[] = "Deleted {$deleted} remote " . ($deleted === 1 ? 'copy' : 'copies');
        if ($alreadyGone > 0) $parts[] = "{$alreadyGone} already removed on node";
        if ($archivedStale > 0) $parts[] = "Archived {$archivedStale} stale record(s)";

        if (!empty($parts)) {
            $this->alert->success(implode(' · ', $parts) . '.')->flash();
        }
        if (!empty($blocked)) {
            $this->alert->warning('Protected / skipped: ' . implode(', ', $blocked))->flash();
        }
        if (!empty($failed)) {
            $this->alert->danger('Failed to delete: ' . implode('; ', array_slice($failed, 0, 5)))->flash();
        }

        return redirect()->route('admin.cleanup');
    }

    /**
     * Quick action to archive all stale records (deleted server or deleted old node).
     */
    public function archiveStaleTransfers(): RedirectResponse
    {
        $transfers = ServerTransfer::query()
            ->where('successful', true)
            ->where('archived', false)
            ->with(['server', 'oldNode'])
            ->get();

        $count = 0;
        foreach ($transfers as $t) {
            $isStale = is_null($t->server) || is_null($t->oldNode);
            if ($isStale) {
                $this->markTransferArchived($t->id);
                $count++;
            }
        }

        $this->alert->success("Archived {$count} stale transfer " . ($count === 1 ? 'record' : 'records') . ' (no active files deleted).')->flash();
        return redirect()->route('admin.cleanup');
    }

    /**
     * Read-only scan across selected/all Wings nodes for orphan & cross-node leftover containers.
     */
    public function scanNodes(Request $request): JsonResponse
    {
        $nodeId = $request->input('node_id');
        $nodesQuery = Node::query()->withCount('servers')->orderBy('name');
        if (!empty($nodeId) && $nodeId !== 'all') {
            $nodesQuery->where('id', (int) $nodeId);
        }
        $nodes = $nodesQuery->get();

        // Preload DB server lookup: uuid => server info
        $allServers = Server::query()
            ->with('node:id,name')
            ->get(['id', 'uuid', 'uuidShort', 'name', 'node_id', 'disk', 'memory'])
            ->keyBy('uuid');

        // Any UUID with an in-progress transfer is strictly protected.
        $activeTransferUuids = ServerTransfer::query()
            ->whereNull('successful')
            ->with('server:id,uuid')
            ->get()
            ->pluck('server.uuid')
            ->filter()
            ->flip()
            ->toArray();

        $nodeSummaries = [];
        $findings = [];
        $totalOrphans = 0;
        $totalCrossNode = 0;
        $totalBytes = 0;

        foreach ($nodes as $node) {
            try {
                $res = $this->makeWingsClient($node, 8, 4)->get('/api/servers');
                $items = json_decode($res->getBody()->getContents(), true);

                if (!is_array($items)) {
                    $nodeSummaries[] = [
                        'id' => $node->id,
                        'name' => $node->name,
                        'status' => 'error',
                        'error' => 'Unexpected non-array response from Wings.',
                        'wings_count' => 0,
                        'db_count' => $node->servers_count,
                        'orphans' => 0,
                        'cross_node' => 0,
                    ];
                    continue;
                }

                $nodeOrphans = 0;
                $nodeCross = 0;

                foreach ($items as $item) {
                    $cfg = $item['configuration'] ?? [];
                    $uuid = $item['uuid'] ?? ($cfg['uuid'] ?? null);
                    if (!$uuid || !is_string($uuid)) {
                        continue;
                    }

                    // Active server properly belonging to this node? Never show!
                    $dbServer = $allServers->get($uuid);
                    if ($dbServer && (int) $dbServer->node_id === (int) $node->id) {
                        continue;
                    }

                    $state = strtolower((string) ($item['state'] ?? 'unknown'));
                    $diskBytes = (int) ($item['utilization']['disk_bytes'] ?? 0);
                    $memBytes = (int) ($item['utilization']['memory_bytes'] ?? 0);
                    $isProtected = isset($activeTransferUuids[$uuid]);

                    $type = $dbServer ? 'cross_node' : 'orphan';
                    if ($type === 'orphan') {
                        $nodeOrphans++;
                        $totalOrphans++;
                    } else {
                        $nodeCross++;
                        $totalCrossNode++;
                    }
                    $totalBytes += $diskBytes;

                    $findings[] = [
                        'node_id' => $node->id,
                        'node_name' => $node->name,
                        'uuid' => $uuid,
                        'uuid_short' => substr($uuid, 0, 8),
                        'type' => $type,
                        'state' => $state,
                        'disk_bytes' => $diskBytes,
                        'disk_mb' => round($diskBytes / 1048576, 1),
                        'mem_mb' => round($memBytes / 1048576, 1),
                        'server_name' => $dbServer?->name ?? ($cfg['meta']['name'] ?? 'Unknown / Deleted'),
                        'active_node_name' => $dbServer?->node?->name ?? null,
                        'active_node_id' => $dbServer?->node_id ?? null,
                        'server_id' => $dbServer?->id ?? null,
                        'protected' => $isProtected,
                    ];
                }

                $nodeSummaries[] = [
                    'id' => $node->id,
                    'name' => $node->name,
                    'status' => 'online',
                    'error' => null,
                    'wings_count' => count($items),
                    'db_count' => $node->servers_count,
                    'orphans' => $nodeOrphans,
                    'cross_node' => $nodeCross,
                ];
            } catch (\Throwable $e) {
                $nodeSummaries[] = [
                    'id' => $node->id,
                    'name' => $node->name,
                    'status' => 'offline',
                    'error' => $e->getMessage(),
                    'wings_count' => 0,
                    'db_count' => $node->servers_count,
                    'orphans' => 0,
                    'cross_node' => 0,
                ];
            }
        }

        return response()->json([
            'ok' => true,
            'scanned_at' => now()->format('H:i:s \U\T\C'),
            'nodes' => $nodeSummaries,
            'findings' => $findings,
            'totals' => [
                'orphans' => $totalOrphans,
                'cross_node' => $totalCrossNode,
                'recoverable_gb' => round($totalBytes / 1073741824, 2),
            ],
        ]);
    }

    /**
     * Safely delete verified orphan or cross-node leftover containers from Wings.
     * Re-checks live DB ownership right before every DELETE call.
     */
    public function deleteOrphans(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'items' => 'required|array|min:1',
            'items.*.node_id' => 'required|integer|exists:nodes,id',
            'items.*.uuid' => 'required|string|max:64',
            'force_running' => 'sometimes|boolean',
        ]);

        $forceRunning = $request->boolean('force_running');
        $user = $request->user();
        $nodesById = Node::query()->get()->keyBy('id');

        $deleted = [];
        $skipped = [];
        $errors = [];

        foreach ($validated['items'] as $entry) {
            $nodeId = (int) $entry['node_id'];
            $uuid = trim($entry['uuid']);
            $node = $nodesById->get($nodeId);

            if (!$node || !preg_match('/^[a-f0-9-]{8,64}$/i', $uuid)) {
                $errors[] = "{$uuid}: Invalid node or UUID format.";
                continue;
            }

            // HARD SAFETY CHECK 1: Must NOT be an active server on this node.
            $activeHere = Server::query()
                ->where('uuid', $uuid)
                ->where('node_id', $nodeId)
                ->exists();
            if ($activeHere) {
                $skipped[] = "{$uuid} on {$node->name}: BLOCKED — active server belongs to this node!";
                continue;
            }

            // HARD SAFETY CHECK 2: Must NOT have an in-progress transfer.
            $inTransfer = ServerTransfer::query()
                ->whereNull('successful')
                ->whereHas('server', fn ($q) => $q->where('uuid', $uuid))
                ->exists();
            if ($inTransfer) {
                $skipped[] = "{$uuid} on {$node->name}: BLOCKED — transfer in progress!";
                continue;
            }

            $client = $this->makeWingsClient($node, 10, 4);

            // HARD SAFETY CHECK 3: Inspect live state before deleting.
            try {
                $detailRes = $client->get('/api/servers/' . $uuid);
                $detail = json_decode($detailRes->getBody()->getContents(), true);
                $state = strtolower((string) ($detail['state'] ?? 'unknown'));
                if ($state === 'running' && !$forceRunning) {
                    $skipped[] = "{$uuid} on {$node->name}: SKIPPED — container is running (enable Force Running to delete).";
                    continue;
                }
            } catch (ClientException $e) {
                if ($e->getResponse()->getStatusCode() === 404) {
                    $skipped[] = "{$uuid} on {$node->name}: Already gone on node.";
                    continue;
                }
            } catch (\Throwable $e) {
                $errors[] = "{$uuid} on {$node->name}: Could not inspect state ({$e->getMessage()}).";
                continue;
            }

            try {
                $client->delete('/api/servers/' . $uuid);
                $deleted[] = ['node_id' => $nodeId, 'uuid' => $uuid, 'node_name' => $node->name];

                // Archive any matching pending transfer record on this old node.
                $srv = Server::query()->where('uuid', $uuid)->first(['id']);
                if ($srv) {
                    ServerTransfer::query()
                        ->where('server_id', $srv->id)
                        ->where('old_node', $nodeId)
                        ->where('successful', true)
                        ->where('archived', false)
                        ->update(['archived' => true]);
                }

                Log::warning('Admin cleanup deleted orphan/leftover container from Wings.', [
                    'admin_id' => $user?->id,
                    'admin_email' => $user?->email,
                    'node_id' => $nodeId,
                    'node_name' => $node->name,
                    'uuid' => $uuid,
                    'server_exists_elsewhere' => (bool) $srv,
                ]);
            } catch (ClientException $e) {
                if ($e->getResponse()->getStatusCode() === 404) {
                    $skipped[] = "{$uuid} on {$node->name}: Already deleted on node.";
                } else {
                    $errors[] = "{$uuid} on {$node->name}: HTTP {$e->getResponse()->getStatusCode()}";
                }
            } catch (\Throwable $e) {
                $errors[] = "{$uuid} on {$node->name}: {$e->getMessage()}";
            }
        }

        return response()->json([
            'ok' => empty($errors),
            'deleted' => $deleted,
            'skipped' => $skipped,
            'errors' => $errors,
        ]);
    }

    /**
     * Marks a transfer record archived via query builder so stale rows whose
     * server has already been deleted do not fail Pterodactyl's exists:servers,id rule.
     */
    private function markTransferArchived(int $transferId): void
    {
        ServerTransfer::query()->where('id', $transferId)->update(['archived' => true]);
    }

    private function makeWingsClient(Node $node, float $timeout = 10, float $connectTimeout = 4): Client
    {
        return new Client([
            'base_uri' => $node->getConnectionAddress(),
            'timeout' => $timeout,
            'connect_timeout' => $connectTimeout,
            'verify' => config('app.env') === 'production',
            'headers' => [
                'Authorization' => 'Bearer ' . $node->getDecryptedKey(),
                'Accept' => 'application/json',
                'Content-Type' => 'application/json',
            ],
        ]);
    }
}
