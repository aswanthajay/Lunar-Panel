<?php

namespace Pterodactyl\Http\Controllers\Admin;

use Illuminate\Support\Str;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Contracts\View\View;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Nest;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\LunarShield\LunarShieldAgentService;
use Pterodactyl\Services\Servers\ServerCreationService;

class LunarShieldController extends Controller
{
    public function __construct(private LunarShieldAgentService $agent)
    {
    }

    /**
     * Render the Lunar Shield XDP & Deployment admin view.
     */
    public function index(): View
    {
        $nest = Nest::query()
            ->with(['eggs' => fn ($q) => $q->orderBy('id')])
            ->where('name', 'Lunar Shield')
            ->first();

        $eggIds = $nest ? $nest->eggs->pluck('id')->all() : [];

        $servers = empty($eggIds)
            ? collect()
            : Server::query()
                ->with(['node', 'egg', 'allocation'])
                ->whereIn('egg_id', $eggIds)
                ->orderBy('id')
                ->get();

        $nodes = Node::query()
            ->withCount(['allocations as free_allocations_count' => fn ($q) => $q->whereNull('server_id')])
            ->orderBy('id')
            ->get();

        $users = User::query()
            ->orderBy('id')
            ->get(['id', 'username', 'email']);

        return view('admin.lunar-shield.index', [
            'nest' => $nest,
            'servers' => $servers,
            'nodes' => $nodes,
            'users' => $users,
            'agentConfigured' => $this->agent->isConfigured(),
            'defaults' => [
                'mumbai_ip' => config('services.lunar_shield.mumbai_ip'),
                'sg_ip' => config('services.lunar_shield.sg_ip'),
                'panel_ip' => config('services.lunar_shield.panel_ip'),
                'game_port' => config('services.lunar_shield.game_port'),
            ],
        ]);
    }

    /**
     * Proxy live XDP telemetry from Mumbai in-agent (/v1/health).
     */
    public function status(): JsonResponse
    {
        $result = $this->agent->health();

        return response()->json($result);
    }

    /**
     * Toggle fail-open mode on the Mumbai in-agent.
     */
    public function toggleFailOpen(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
        ]);

        $result = $this->agent->setFailOpen((bool) $validated['enabled']);

        $statusCode = ($result['reachable'] && empty($result['error'])) ? 200 : 502;
        return response()->json($result, $statusCode);
    }

    /**
     * Generate SG + Mumbai deployment automation configs and install scripts.
     */
    public function generateBundle(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'interface' => ['required', 'string', 'max:32'],
            'game_port' => ['required', 'integer', 'min:1', 'max:65535'],
            'mumbai_public_ip' => ['required', 'string', 'max:64'],
            'sg_public_ip' => ['required', 'string', 'max:64'],
            'panel_ip' => ['required', 'string', 'max:64'],
            'pterodactyl_bridge_ip' => ['required', 'string', 'max:64'],
            'attach_mode' => ['required', 'in:auto,drv,skb'],
            'generate_secret' => ['sometimes', 'boolean'],
        ]);

        return response()->json([
            'ok' => true,
            'bundle' => $this->agent->generateDeploymentBundle($validated),
        ]);
    }

    /**
     * Provision a complete 3-server Lunar Shield mesh (SG Edge + Auth Lobby + Mumbai Proxy)
     * with matching SHARED_SECRET, VELOCITY_SECRET, and [lunar-shield-mesh:<slug>] tags.
     */
    public function provisionMesh(Request $request, ServerCreationService $creationService): JsonResponse
    {
        $validated = $request->validate([
            'mesh_name' => ['required', 'string', 'max:48'],
            'owner_id' => ['required', 'integer', 'exists:users,id'],
            'sg_node_id' => ['required', 'integer', 'exists:nodes,id'],
            'mumbai_node_id' => ['required', 'integer', 'exists:nodes,id'],
            'auth_egg_type' => ['required', 'in:limbo,paper'],
            'sg_memory' => ['required', 'integer', 'min:256', 'max:32768'],
            'auth_memory' => ['required', 'integer', 'min:64', 'max:16384'],
            'mumbai_memory' => ['required', 'integer', 'min:256', 'max:32768'],
        ]);

        $nest = Nest::query()->with('eggs')->where('name', 'Lunar Shield')->first();
        if (!$nest) {
            return response()->json(['ok' => false, 'error' => 'Lunar Shield nest not found. Run LunarShieldSeeder first.'], 422);
        }

        $sgEgg = $nest->eggs->firstWhere('name', 'Lunar Shield SG Edge (Velocity 3.4)');
        $mumbaiEgg = $nest->eggs->firstWhere('name', 'Lunar Shield Mumbai Proxy (Velocity 3.4)');
        $authEggName = $validated['auth_egg_type'] === 'limbo'
            ? 'Lunar Shield Limbo (NanoLimbo)'
            : 'Lunar Shield Auth Lobby (Paper + AuthBridge)';
        $authEgg = $nest->eggs->firstWhere('name', $authEggName);

        if (!$sgEgg || !$mumbaiEgg || !$authEgg) {
            return response()->json(['ok' => false, 'error' => 'One or more Lunar Shield eggs are missing. Re-run LunarShieldSeeder.'], 422);
        }

        $sgAllocs = Allocation::query()
            ->where('node_id', $validated['sg_node_id'])
            ->whereNull('server_id')
            ->orderBy('id')
            ->limit(2)
            ->get();

        if ($sgAllocs->count() < 2) {
            return response()->json(['ok' => false, 'error' => 'SG node requires at least 2 free allocations (SG Edge + Auth Lobby).'], 422);
        }

        $mumbaiAlloc = Allocation::query()
            ->where('node_id', $validated['mumbai_node_id'])
            ->whereNull('server_id')
            ->orderBy('id')
            ->first();

        if (!$mumbaiAlloc) {
            return response()->json(['ok' => false, 'error' => 'Mumbai node has no free allocations.'], 422);
        }

        $meshName = trim($validated['mesh_name']);
        $meshSlug = Str::slug($meshName) ?: 'mesh-' . Str::lower(Str::random(4));
        $tag = "[lunar-shield-mesh:{$meshSlug}]";
        $sharedSecret = bin2hex(random_bytes(32));
        $velocitySecret = bin2hex(random_bytes(16));
        $mumbaiPublicIp = $mumbaiAlloc->ip_alias ?: $mumbaiAlloc->ip;

        $firstImage = fn ($egg) => collect($egg->docker_images ?? [])->values()->first() ?: 'ghcr.io/pterodactyl/yolks:java_21';

        try {
            $mumbaiServer = $creationService->handle([
                'name' => "{$meshName} - Mumbai Proxy",
                'description' => "Lunar Shield Mumbai Velocity Proxy {$tag}",
                'owner_id' => (int) $validated['owner_id'],
                'node_id' => (int) $validated['mumbai_node_id'],
                'allocation_id' => $mumbaiAlloc->id,
                'nest_id' => $nest->id,
                'egg_id' => $mumbaiEgg->id,
                'startup' => $mumbaiEgg->startup,
                'image' => $firstImage($mumbaiEgg),
                'memory' => (int) $validated['mumbai_memory'],
                'swap' => 0,
                'disk' => 2048,
                'io' => 500,
                'cpu' => 0,
                'oom_disabled' => true,
                'environment' => [
                    'LOCAL_AGENT_URL' => 'http://172.18.0.1:9444',
                    'PUBLIC_TRANSFER_HOST' => $mumbaiPublicIp,
                    'PUBLIC_TRANSFER_PORT' => (string) $mumbaiAlloc->port,
                    'SHARED_SECRET' => $sharedSecret,
                ],
                'start_on_completion' => false,
            ]);

            $authEnv = $validated['auth_egg_type'] === 'limbo'
                ? ['FORWARDING_TYPE' => 'MODERN', 'VELOCITY_SECRET' => $velocitySecret]
                : [];

            $authServer = $creationService->handle([
                'name' => "{$meshName} - Auth " . ($validated['auth_egg_type'] === 'limbo' ? 'Limbo' : 'Lobby'),
                'description' => "Lunar Shield Auth Holding Server {$tag}",
                'owner_id' => (int) $validated['owner_id'],
                'node_id' => (int) $validated['sg_node_id'],
                'allocation_id' => $sgAllocs[1]->id,
                'nest_id' => $nest->id,
                'egg_id' => $authEgg->id,
                'startup' => $authEgg->startup,
                'image' => $firstImage($authEgg),
                'memory' => (int) $validated['auth_memory'],
                'swap' => 0,
                'disk' => $validated['auth_egg_type'] === 'limbo' ? 512 : 4096,
                'io' => 500,
                'cpu' => 0,
                'oom_disabled' => true,
                'environment' => $authEnv,
                'start_on_completion' => false,
            ]);

            $sgServer = $creationService->handle([
                'name' => "{$meshName} - SG Edge",
                'description' => "Lunar Shield Singapore Edge Velocity {$tag}",
                'owner_id' => (int) $validated['owner_id'],
                'node_id' => (int) $validated['sg_node_id'],
                'allocation_id' => $sgAllocs[0]->id,
                'nest_id' => $nest->id,
                'egg_id' => $sgEgg->id,
                'startup' => $sgEgg->startup,
                'image' => $firstImage($sgEgg),
                'memory' => (int) $validated['sg_memory'],
                'swap' => 0,
                'disk' => 2048,
                'io' => 500,
                'cpu' => 0,
                'oom_disabled' => true,
                'environment' => [
                    'IN_CONTROL_URL' => "http://{$mumbaiPublicIp}:9443",
                    'IN_TRANSFER_HOST' => $mumbaiPublicIp,
                    'IN_TRANSFER_PORT' => (string) $mumbaiAlloc->port,
                    'SHARED_SECRET' => $sharedSecret,
                    'TRIGGER_MODE' => 'PLUGIN_MESSAGE',
                    'BLOCK_CMDS_BEFORE_LOGIN' => 'true',
                ],
                'start_on_completion' => false,
            ]);

            return response()->json([
                'ok' => true,
                'mesh_tag' => $tag,
                'servers' => [
                    ['role' => 'SG Edge', 'id' => $sgServer->id, 'identifier' => $sgServer->uuidShort, 'name' => $sgServer->name, 'address' => ($sgAllocs[0]->ip_alias ?: $sgAllocs[0]->ip) . ':' . $sgAllocs[0]->port],
                    ['role' => 'Auth', 'id' => $authServer->id, 'identifier' => $authServer->uuidShort, 'name' => $authServer->name, 'address' => ($sgAllocs[1]->ip_alias ?: $sgAllocs[1]->ip) . ':' . $sgAllocs[1]->port],
                    ['role' => 'Mumbai Proxy', 'id' => $mumbaiServer->id, 'identifier' => $mumbaiServer->uuidShort, 'name' => $mumbaiServer->name, 'address' => "{$mumbaiPublicIp}:{$mumbaiAlloc->port}"],
                ],
            ]);
        } catch (\Throwable $e) {
            return response()->json(['ok' => false, 'error' => $e->getMessage()], 500);
        }
    }
}
