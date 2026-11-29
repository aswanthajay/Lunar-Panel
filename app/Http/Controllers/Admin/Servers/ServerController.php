<?php

namespace Pterodactyl\Http\Controllers\Admin\Servers;

use Carbon\Carbon;
use Illuminate\View\View;
use Illuminate\Http\Request;
use Illuminate\Http\RedirectResponse;
use Prologue\Alerts\AlertsMessageBag;
use Pterodactyl\Models\Server;
use Spatie\QueryBuilder\QueryBuilder;
use Spatie\QueryBuilder\AllowedFilter;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Filters\AdminServerFilter;
use Pterodactyl\Services\Servers\SuspensionService;
use Illuminate\Contracts\View\Factory as ViewFactory;

class ServerController extends Controller
{
    /**
     * ServerController constructor.
     */
    public function __construct(
        private ViewFactory $view,
        private AlertsMessageBag $alert
    ) {
    }

    /**
     * Returns all the servers that exist on the system using a paginated result set. If
     * a query is passed along in the request it is also passed to the repository function.
     */
    public function index(Request $request): View
    {
        $query = Server::query()->with('node', 'user', 'allocation');

        /** @var \Pterodactyl\Models\User $user */
        $user = $request->user();
        if ($user && !$user->root_admin) {
            $allowedServerIds = $user->getAllowedServerIds();
            if ($allowedServerIds !== null) {
                $query->whereIn('servers.id', $allowedServerIds);
            }

            $allowedNodeIds = $user->getAllowedNodeIds();
            if ($allowedNodeIds !== null) {
                $query->whereIn('servers.node_id', $allowedNodeIds);
            }

            $allowedLocationIds = $user->getAllowedLocationIds();
            if ($allowedLocationIds !== null) {
                $query->whereHas('node', function ($q) use ($allowedLocationIds) {
                    $q->whereIn('location_id', $allowedLocationIds);
                });
            }
        }

        $expiryStatus = $request->query('expiry_status');
        if ($expiryStatus === 'expiring_soon') {
            $query->whereNotNull('servers.expires_at')
                ->where('servers.expires_at', '>=', Carbon::now())
                ->where('servers.expires_at', '<=', Carbon::now()->addDays(7));
        } elseif ($expiryStatus === 'expired') {
            $query->whereNotNull('servers.expires_at')
                ->where('servers.expires_at', '<', Carbon::now());
        } elseif ($expiryStatus === 'suspended') {
            $query->where('servers.status', Server::STATUS_SUSPENDED);
        } elseif ($expiryStatus === 'permanent') {
            $query->whereNull('servers.expires_at');
        }

        $servers = QueryBuilder::for($query)
            ->allowedFilters([
                AllowedFilter::exact('owner_id'),
                AllowedFilter::custom('*', new AdminServerFilter()),
            ])
            ->paginate((int) config()->get('pterodactyl.paginate.admin.servers', 25));

        return $this->view->make('admin.servers.index', [
            'servers' => $servers,
            'currentExpiryStatus' => $expiryStatus,
        ]);
    }

    /**
     * Toggle suspension status for a single server directly from the admin roster.
     */
    public function quickSuspend(Request $request, Server $server, SuspensionService $suspensionService): RedirectResponse
    {
        $user = $request->user();
        if ($user && !$user->root_admin) {
            $allowedServers = $user->getAllowedServerIds();
            if ($allowedServers !== null && !in_array($server->id, $allowedServers, true)) {
                abort(403, 'Unauthorized server action.');
            }
        }

        $action = $server->isSuspended() ? SuspensionService::ACTION_UNSUSPEND : SuspensionService::ACTION_SUSPEND;
        $suspensionService->toggle($server, $action);

        $this->alert->success(sprintf(
            'Server "%s" has been %s.',
            $server->name,
            $action === SuspensionService::ACTION_SUSPEND ? 'suspended' : 'unsuspended'
        ))->flash();

        return redirect()->back();
    }

    /**
     * Apply a bulk action (extend expiry, suspend, or unsuspend) across selected servers.
     */
    public function bulkAction(Request $request, SuspensionService $suspensionService): RedirectResponse
    {
        $validated = $request->validate([
            'action' => 'required|string|in:extend_7,extend_30,extend_90,suspend,unsuspend',
            'server_ids' => 'required|array|min:1|max:100',
            'server_ids.*' => 'integer|exists:servers,id',
        ]);

        $query = Server::query()->whereIn('id', $validated['server_ids']);
        $user = $request->user();
        if ($user && !$user->root_admin) {
            $allowedServers = $user->getAllowedServerIds();
            if ($allowedServers !== null) {
                $query->whereIn('id', $allowedServers);
            }
            $allowedNodes = $user->getAllowedNodeIds();
            if ($allowedNodes !== null) {
                $query->whereIn('node_id', $allowedNodes);
            }
        }

        $servers = $query->get();
        if ($servers->isEmpty()) {
            $this->alert->warning('No permitted servers selected for bulk action.')->flash();

            return redirect()->back();
        }

        $count = 0;
        $action = $validated['action'];

        foreach ($servers as $server) {
            if (in_array($action, ['extend_7', 'extend_30', 'extend_90'], true)) {
                $days = (int) str_replace('extend_', '', $action);
                $baseDate = ($server->expires_at && Carbon::parse($server->expires_at)->isFuture())
                    ? Carbon::parse($server->expires_at)
                    : Carbon::now();
                $server->forceFill(['expires_at' => $baseDate->addDays($days)->endOfDay()])->save();
                ++$count;
            } elseif ($action === 'suspend' && !$server->isSuspended()) {
                $suspensionService->toggle($server, SuspensionService::ACTION_SUSPEND);
                ++$count;
            } elseif ($action === 'unsuspend' && $server->isSuspended()) {
                $suspensionService->toggle($server, SuspensionService::ACTION_UNSUSPEND);
                ++$count;
            }
        }

        $this->alert->success("Bulk action completed on {$count} server(s).")->flash();

        return redirect()->back();
    }
}
