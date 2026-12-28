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
            ->with(['allocations' => fn ($q) => $q->select(['id', 'node_id', 'ip', 'ip_alias', 'port'])->limit(1)])
            ->orderBy('id')
            ->get();

        $users = User::query()
            ->orderBy('id')
            ->get(['id', 'username', 'email']);

        $profiles = $this->agent->getPublicProfiles();
        $activeProfileId = $this->agent->getActiveProfileId();
        $activeProfile = collect($profiles)->firstWhere('id', $activeProfileId) ?? ($profiles[0] ?? []);

        return view('admin.lunar-shield.index', [
            'nest' => $nest,
            'servers' => $servers,
            'nodes' => $nodes,
            'users' => $users,
            'profiles' => $profiles,
            'activeProfileId' => $activeProfileId,
            'activeProfile' => $activeProfile,
            'agentConfigured' => $this->agent->isConfigured($activeProfileId),
        ]);
    }

    /**
     * Proxy live XDP telemetry from the selected profile's in-agent (/v1/health).
     */
    public function status(Request $request): JsonResponse
    {
        $profileId = $request->query('profile_id');
        return response()->json($this->agent->health(is_string($profileId) ? $profileId : null));
    }

    /**
     * Toggle fail-open mode on the selected profile's in-agent.
     */
    public function toggleFailOpen(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
            'profile_id' => ['nullable', 'string', 'max:64'],
        ]);

        $result = $this->agent->setFailOpen(
            (bool) $validated['enabled'],
            $validated['profile_id'] ?? null
        );

        $statusCode = ($result['reachable'] && empty($result['error'])) ? 200 : 502;
        return response()->json($result, $statusCode);
    }

    /**
     * Create or update a Lunar Shield Config Profile.
     */
    public function saveProfile(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id' => ['nullable', 'string', 'max:64'],
            'name' => ['required', 'string', 'max:64'],
            'agent_url' => ['nullable', 'url', 'max:255'],
            'agent_secret' => ['nullable', 'string', 'max:256'],
            'sg_node_id' => ['nullable', 'integer', 'exists:nodes,id'],
            'mumbai_node_id' => ['nullable', 'integer', 'exists:nodes,id'],
            'sg_public_ip' => ['nullable', 'string', 'max:64'],
            'mumbai_public_ip' => ['nullable', 'string', 'max:64'],
            'panel_ip' => ['nullable', 'string', 'max:64'],
            'interface' => ['required', 'string', 'max:32'],
            'game_port' => ['required', 'integer', 'min:1', 'max:65535'],
            'pterodactyl_bridge_ip' => ['required', 'string', 'max:64'],
            'attach_mode' => ['required', 'in:auto,drv,skb'],
            'max_syn_pps' => ['required', 'integer', 'min:1', 'max:1000000'],
            'max_pkt_pps' => ['required', 'integer', 'min:10', 'max:10000000'],
            'global_syn_pps' => ['required', 'integer', 'min:10', 'max:10000000'],
            'default_join_ttl_sec' => ['required', 'integer', 'min:5', 'max:3600'],
            'max_ttl_sec' => ['required', 'integer', 'min:30', 'max:86400'],
            'attack_drop_pps_alert' => ['required', 'integer', 'min:100', 'max:10000000'],
            'drop_ip_frags' => ['sometimes', 'boolean'],
            'drop_udp_game' => ['sometimes', 'boolean'],
            'set_active' => ['sometimes', 'boolean'],
        ]);

        $saved = $this->agent->upsertProfile($validated, (bool) ($validated['set_active'] ?? true));

        return response()->json([
            'ok' => true,
            'active_profile_id' => $this->agent->getActiveProfileId(),
            'profile_id' => $saved['id'],
            'profiles' => $this->agent->getPublicProfiles(),
        ]);
    }

    public function activateProfile(string $profileId): JsonResponse
    {
        if (!$this->agent->setActiveProfile($profileId)) {
            return response()->json(['ok' => false, 'error' => 'Profile not found.'], 404);
        }

        return response()->json([
            'ok' => true,
            'active_profile_id' => $this->agent->getActiveProfileId(),
        ]);
    }

    public function deleteProfile(string $profileId): JsonResponse
    {
        if (!$this->agent->deleteProfile($profileId)) {
            return response()->json(['ok' => false, 'error' => 'Cannot delete the last remaining profile or profile not found.'], 422);
        }

        return response()->json([
            'ok' => true,
            'active_profile_id' => $this->agent->getActiveProfileId(),
            'profiles' => $this->agent->getPublicProfiles(),
        ]);
    }

    /**
     * Generate Edge + Protected XDP deployment automation configs and install scripts.
     */
    public function generateBundle(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'profile_id' => ['nullable', 'string', 'max:64'],
            'interface' => ['required', 'string', 'max:32'],
            'game_port' => ['required', 'integer', 'min:1', 'max:65535'],
            'mumbai_public_ip' => ['required', 'string', 'max:64'],
            'sg_public_ip' => ['required', 'string', 'max:64'],
            'panel_ip' => ['required', 'string', 'max:64'],
            'pterodactyl_bridge_ip' => ['required', 'string', 'max:64'],
            'attach_mode' => ['required', 'in:auto,drv,skb'],
            'max_syn_pps' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'max_pkt_pps' => ['nullable', 'integer', 'min:10', 'max:10000000'],
            'global_syn_pps' => ['nullable', 'integer', 'min:10', 'max:10000000'],
            'default_join_ttl_sec' => ['nullable', 'integer', 'min:5', 'max:3600'],
            'max_ttl_sec' => ['nullable', 'integer', 'min:30', 'max:86400'],
            'attack_drop_pps_alert' => ['nullable', 'integer', 'min:100', 'max:10000000'],
            'drop_ip_frags' => ['sometimes', 'boolean'],
            'drop_udp_game' => ['sometimes', 'boolean'],
            'generate_secret' => ['sometimes', 'boolean'],
        ]);

        return response()->json([
            'ok' => true,
            'bundle' => $this->agent->generateDeploymentBundle($validated),
        ]);
    }

    /**
     * Generate a short-lived single-use 1-click installer command for the XDP host.
     */
    public function createInstallLink(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'profile_id' => ['nullable', 'string', 'max:64'],
        ]);

        $info = $this->agent->createInstallerToken($validated['profile_id'] ?? null);
        $url = url('/lunar-shield/install/' . $info['token']);

        return response()->json([
            'ok' => true,
            'url' => $url,
            'command' => "curl -fsSL \"{$url}\" | sudo bash",
            'expires_in' => $info['expires_in'],
            'profile_name' => $info['profile_name'],
        ]);
    }

    /**
     * Serve the single-use bash installer script to the dedicated XDP host.
     */
    public function serveInstallScript(string $token)
    {
        $script = $this->agent->consumeInstallerScript($token);
        if ($script === null) {
            return response(
                "#!/usr/bin/env bash\necho 'ERROR: Lunar Shield installer link is invalid, expired, or already used.' >&2\nexit 1\n",
                404,
                ['Content-Type' => 'text/x-shellscript; charset=utf-8', 'Cache-Control' => 'no-store']
            );
        }

        return response($script, 200, [
            'Content-Type' => 'text/x-shellscript; charset=utf-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * Provision a complete 3-server Lunar Shield mesh (Edge + Auth Lobby + Protected Proxy)
     * using dynamic nodes/profile config from Admin.
     */
    public function provisionMesh(Request $request, ServerCreationService $creationService): JsonResponse
    {
        $validated = $request->validate([
            'profile_id' => ['nullable', 'string', 'max:64'],
            'mesh_name' => ['required', 'string', 'max:48'],
            'owner_id' => ['required', 'integer', 'exists:users,id'],
            'sg_node_id' => ['required', 'integer', 'exists:nodes,id'],
            'mumbai_node_id' => ['required', 'integer', 'exists:nodes,id'],
            'auth_egg_type' => ['required', 'in:limbo,paper'],
            'sg_memory' => ['required', 'integer', 'min:256', 'max:32768'],
            'auth_memory' => ['required', 'integer', 'min:64', 'max:16384'],
            'mumbai_memory' => ['required', 'integer', 'min:256', 'max:32768'],
        ]);

        $profile = $this->agent->getProfile($validated['profile_id'] ?? null);
        $bridgeIp = trim((string) ($profile['pterodactyl_bridge_ip'] ?? '172.18.0.1'));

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
            return response()->json(['ok' => false, 'error' => 'Edge node requires at least 2 free allocations (Edge Proxy + Auth Lobby).'], 422);
        }

        $mumbaiAlloc = Allocation::query()
            ->where('node_id', $validated['mumbai_node_id'])
            ->whereNull('server_id')
            ->orderBy('id')
            ->first();

        if (!$mumbaiAlloc) {
            return response()->json(['ok' => false, 'error' => 'Protected XDP node has no free allocations.'], 422);
        }

        $meshName = trim($validated['mesh_name']);
        $meshSlug = Str::slug($meshName) ?: 'mesh-' . Str::lower(Str::random(4));
        $tag = "[lunar-shield-mesh:{$meshSlug}]";
        $sharedSecret = !empty($profile['agent_secret']) ? (string) $profile['agent_secret'] : bin2hex(random_bytes(32));
        $velocitySecret = bin2hex(random_bytes(16));
        $mumbaiPublicIp = $profile['mumbai_public_ip'] ?: ($mumbaiAlloc->ip_alias ?: $mumbaiAlloc->ip);
        $controlUrl = !empty($profile['agent_url']) ? rtrim((string) $profile['agent_url'], '/') : "http://{$mumbaiPublicIp}:9443";

        $firstImage = fn ($egg) => collect($egg->docker_images ?? [])->values()->first() ?: 'ghcr.io/pterodactyl/yolks:java_21';

        try {
            $mumbaiServer = $creationService->handle([
                'name' => "{$meshName} - Mumbai Proxy",
                'description' => "Lunar Shield Protected Velocity Proxy {$tag}",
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
                    'LOCAL_AGENT_URL' => "http://{$bridgeIp}:9444",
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
                'description' => "Lunar Shield Edge Velocity {$tag}",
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
                    'IN_CONTROL_URL' => $controlUrl,
                    'IN_TRANSFER_HOST' => $mumbaiPublicIp,
                    'IN_TRANSFER_PORT' => (string) $mumbaiAlloc->port,
                    'SHARED_SECRET' => $sharedSecret,
                    'JOIN_TTL_SECONDS' => (string) ($profile['default_join_ttl_sec'] ?? 45),
                    'TRIGGER_MODE' => 'PLUGIN_MESSAGE',
                    'BLOCK_CMDS_BEFORE_LOGIN' => 'true',
                ],
                'start_on_completion' => false,
            ]);

            return response()->json([
                'ok' => true,
                'mesh_tag' => $tag,
                'servers' => [
                    ['role' => 'Edge Proxy', 'id' => $sgServer->id, 'identifier' => $sgServer->uuidShort, 'name' => $sgServer->name, 'address' => ($sgAllocs[0]->ip_alias ?: $sgAllocs[0]->ip) . ':' . $sgAllocs[0]->port],
                    ['role' => 'Auth', 'id' => $authServer->id, 'identifier' => $authServer->uuidShort, 'name' => $authServer->name, 'address' => ($sgAllocs[1]->ip_alias ?: $sgAllocs[1]->ip) . ':' . $sgAllocs[1]->port],
                    ['role' => 'Protected Proxy', 'id' => $mumbaiServer->id, 'identifier' => $mumbaiServer->uuidShort, 'name' => $mumbaiServer->name, 'address' => "{$mumbaiPublicIp}:{$mumbaiAlloc->port}"],
                ],
            ]);
        } catch (\Throwable $e) {
            return response()->json(['ok' => false, 'error' => $e->getMessage()], 500);
        }
    }
}
