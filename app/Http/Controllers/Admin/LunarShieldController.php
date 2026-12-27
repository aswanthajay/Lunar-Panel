<?php

namespace Pterodactyl\Http\Controllers\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Contracts\View\View;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Nest;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\LunarShield\LunarShieldAgentService;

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

        $nodes = Node::query()->orderBy('id')->get();

        return view('admin.lunar-shield.index', [
            'nest' => $nest,
            'servers' => $servers,
            'nodes' => $nodes,
            'agentConfigured' => $this->agent->isConfigured(),
            'defaults' => [
                'mumbai_ip' => config('services.lunar_shield.mumbai_ip'),
                'sg_ip' => config('services.lunar_shield.sg_ip'),
                'wg_mumbai_ip' => config('services.lunar_shield.wg_mumbai_ip'),
                'wg_sg_ip' => config('services.lunar_shield.wg_sg_ip'),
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
            'wg_mumbai_ip' => ['required', 'string', 'max:64'],
            'wg_sg_ip' => ['required', 'string', 'max:64'],
            'pterodactyl_bridge_ip' => ['required', 'string', 'max:64'],
            'attach_mode' => ['required', 'in:auto,drv,skb'],
            'generate_secret' => ['sometimes', 'boolean'],
        ]);

        return response()->json([
            'ok' => true,
            'bundle' => $this->agent->generateDeploymentBundle($validated),
        ]);
    }
}
