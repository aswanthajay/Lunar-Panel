<?php

namespace Pterodactyl\Http\Controllers\Admin\Servers;

use Illuminate\View\View;
use Illuminate\Http\Request;
use Pterodactyl\Models\Nest;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\DatabaseHost;
use Pterodactyl\Models\ServerTransfer;
use Pterodactyl\Exceptions\DisplayException;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Services\Servers\EnvironmentService;
use Illuminate\Contracts\View\Factory as ViewFactory;
use Pterodactyl\Repositories\Eloquent\NestRepository;
use Pterodactyl\Repositories\Eloquent\NodeRepository;
use Pterodactyl\Repositories\Eloquent\MountRepository;
use Pterodactyl\Repositories\Eloquent\ServerRepository;
use Pterodactyl\Traits\Controllers\JavascriptInjection;
use Pterodactyl\Repositories\Eloquent\LocationRepository;
use Pterodactyl\Repositories\Eloquent\DatabaseHostRepository;

class ServerViewController extends Controller
{
    use JavascriptInjection;

    /**
     * ServerViewController constructor.
     */
    public function __construct(
        private DatabaseHostRepository $databaseHostRepository,
        private LocationRepository $locationRepository,
        private MountRepository $mountRepository,
        private NestRepository $nestRepository,
        private NodeRepository $nodeRepository,
        private ServerRepository $repository,
        private EnvironmentService $environmentService,
        private ViewFactory $view
    ) {
    }

    /**
     * Helper to verify if the requesting staff user can access this specific server.
     */
    protected function authorizeServerAccess(Request $request, Server $server, string $permission = 'servers.view'): void
    {
        /** @var \Pterodactyl\Models\User $user */
        $user = $request->user();
        if ($user && $user->root_admin) {
            return;
        }

        if (!$user || !$user->canAccessServer($server) || !$user->hasAdminPermission($permission)) {
            abort(403, 'You do not have administrative permission to access this server.');
        }
    }

    /**
     * Returns the index view for a server.
     */
    public function index(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.view');

        return $this->view->make('admin.servers.view.index', compact('server'));
    }

    /**
     * Returns the server details page.
     */
    public function details(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.view');

        return $this->view->make('admin.servers.view.details', compact('server'));
    }

    /**
     * Returns a view of server build settings.
     */
    public function build(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.build');

        $allocations = $server->node->allocations->toBase();
        $nodeIps = $allocations->pluck('ip')->unique()->values()->all();
        $usedPorts = $allocations->pluck('port')->map(fn ($p) => (int) $p)->flip()->all();
        $suggestedPort = 25565;
        while (isset($usedPorts[$suggestedPort]) && $suggestedPort < 65535) {
            ++$suggestedPort;
        }

        return $this->view->make('admin.servers.view.build', [
            'server' => $server,
            'assigned' => $allocations->where('server_id', $server->id)->sortBy('port')->sortBy('ip'),
            'unassigned' => $allocations->where('server_id', null)->sortBy('port')->sortBy('ip'),
            'nodeIps' => $nodeIps,
            'suggestedPort' => $suggestedPort,
        ]);
    }

    /**
     * Returns the server startup management page.
     *
     * @throws \Pterodactyl\Exceptions\Repository\RecordNotFoundException
     */
    public function startup(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.startup');

        $nests = $this->nestRepository->getWithEggs();
        $variables = $this->environmentService->handle($server);

        $this->plainInject([
            'server' => $server,
            'server_variables' => $variables,
            'nests' => $nests->map(function (Nest $item) {
                return array_merge($item->toArray(), [
                    'eggs' => $item->eggs->keyBy('id')->toArray(),
                ]);
            })->keyBy('id'),
        ]);

        return $this->view->make('admin.servers.view.startup', compact('server', 'nests'));
    }

    /**
     * Returns all the databases that exist for the server.
     */
    public function database(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.database');

        return $this->view->make('admin.servers.view.database', [
            'hosts' => $this->databaseHostRepository->all(),
            'server' => $server,
        ]);
    }

    /**
     * Returns all the mounts that exist for the server.
     */
    public function mounts(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.mounts');

        $server->load('mounts');

        return $this->view->make('admin.servers.view.mounts', [
            'mounts' => $this->mountRepository->getMountListForServer($server),
            'server' => $server,
        ]);
    }

    /**
     * Returns the base server management page, or an exception if the server
     * is in a state that cannot be recovered from.
     *
     * @throws \Pterodactyl\Exceptions\DisplayException
     */
    public function manage(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.manage');

        if ($server->status === Server::STATUS_INSTALL_FAILED) {
            throw new DisplayException('This server is in a failed install state and cannot be recovered. Please delete and re-create the server.');
        }

        // Check if the panel doesn't have at least 2 nodes configured.
        $nodes = $this->nodeRepository->all();
        $canTransfer = false;
        if (count($nodes) >= 2) {
            $canTransfer = true;
        }

        $pendingCleanupTransfer = ServerTransfer::query()
            ->with('oldNode')
            ->where('server_id', $server->id)
            ->where('successful', true)
            ->where('archived', false)
            ->latest('id')
            ->first();

        $serverDatabaseCount = $server->databases()->count();
        $nodeDatabaseHosts = DatabaseHost::query()
            ->selectRaw('node_id, COUNT(*) as host_count')
            ->whereNotNull('node_id')
            ->groupBy('node_id')
            ->pluck('host_count', 'node_id');

        \JavaScript::put([
            'nodeData' => $this->nodeRepository->getNodesForServerCreation(),
            'serverDatabaseCount' => $serverDatabaseCount,
            'nodeDatabaseHosts' => $nodeDatabaseHosts,
        ]);

        return $this->view->make('admin.servers.view.manage', [
            'server' => $server,
            'locations' => $this->locationRepository->all(),
            'canTransfer' => $canTransfer,
            'pendingCleanupTransfer' => $pendingCleanupTransfer,
            'serverDatabaseCount' => $serverDatabaseCount,
            'nodeDatabaseHosts' => $nodeDatabaseHosts,
        ]);
    }

    /**
     * Returns the server deletion page.
     */
    public function delete(Request $request, Server $server): View
    {
        $this->authorizeServerAccess($request, $server, 'servers.delete');

        return $this->view->make('admin.servers.view.delete', compact('server'));
    }
}
