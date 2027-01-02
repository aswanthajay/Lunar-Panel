<?php

namespace Pterodactyl\Http\Controllers\Api\Client\Servers\FiveM;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Permission;
use Pterodactyl\Models\ServerVariable;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Repositories\Wings\DaemonFileRepository;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;

class FiveMArtifactsController extends ClientApiController
{
    private const ARTIFACT_MIRROR = 'https://runtime.fivem.net/artifacts/fivem/build_proot_linux/master/';

    public function __construct(private DaemonFileRepository $fileRepository)
    {
        parent::__construct();
    }

    /**
     * Return current server artifact config plus official Cfx.re Linux builds.
     */
    public function index(Request $request, Server $server): JsonResponse
    {
        $user = $request->user();
        if (!$user->can(Permission::ACTION_STARTUP_READ, $server) && !$user->can(Permission::ACTION_FILE_READ, $server)) {
            return response()->json(['error' => 'Permission denied.'], 403);
        }

        $versionVar = $server->variables()->where('env_variable', 'FIVEM_VERSION')->first();
        $currentVersion = $versionVar ? trim((string) ($versionVar->pivot->variable_value ?? $versionVar->default_value)) : '';

        // Detect installed alpine folder / citizen runtime on disk
        $alpinePresent = false;
        $hasServerCfg = false;
        try {
            $root = $this->fileRepository->setServer($server)->getDirectory('/');
            foreach ($root as $entry) {
                $name = strtolower((string) ($entry['name'] ?? ''));
                if ($name === 'alpine' && empty($entry['file'])) {
                    $alpinePresent = true;
                }
                if ($name === 'server.cfg' && !empty($entry['file'])) {
                    $hasServerCfg = true;
                }
            }
        } catch (\Throwable) {
            // Wings may be unreachable; keep graceful state
        }

        $catalog = $this->fetchArtifactCatalog();

        return response()->json([
            'success' => true,
            'current_version' => $currentVersion !== '' ? $currentVersion : 'recommended',
            'has_version_var' => $versionVar !== null,
            'alpine_present' => $alpinePresent,
            'has_server_cfg' => $hasServerCfg,
            'txadmin_port' => $server->getTxAdminPort(),
            'txadmin_url' => $server->getTxAdminUrl(),
            'recommended' => $catalog['recommended'],
            'optional' => $catalog['optional'],
            'latest' => $catalog['latest'],
            'builds' => $catalog['builds'],
            'fetched_at' => $catalog['fetched_at'],
            'source' => $catalog['source'],
        ]);
    }

    /**
     * Update the FIVEM_VERSION startup variable to switch artifacts on next restart.
     */
    public function update(Request $request, Server $server): JsonResponse
    {
        if (!$request->user()->can(Permission::ACTION_STARTUP_UPDATE, $server)) {
            return response()->json(['error' => 'Permission denied: startup.update required.'], 403);
        }

        $validated = $request->validate([
            'version' => 'required|string|max:64',
        ]);

        $version = trim((string) $validated['version']);
        // Allow "recommended", "latest", "optional", or build numbers / hashes (e.g. "12913-xxxx" or "12913")
        if (!preg_match('/^(recommended|latest|optional|\d{3,6}(?:-[A-Za-z0-9]{6,64})?)$/i', $version)) {
            return response()->json([
                'error' => 'Invalid artifact version format. Choose a build from the list or use "recommended" / "latest".',
            ], 422);
        }

        $variable = $server->variables()->where('env_variable', 'FIVEM_VERSION')->first();
        if (!$variable) {
            return response()->json([
                'error' => 'This FiveM egg does not expose a FIVEM_VERSION startup variable. Update the artifact in Startup Settings or via your egg configuration.',
            ], 422);
        }

        $old = (string) ($variable->pivot->variable_value ?? $variable->default_value);

        ServerVariable::query()->updateOrCreate(
            [
                'server_id' => $server->id,
                'variable_id' => $variable->id,
            ],
            [
                'variable_value' => $version,
            ]
        );

        Activity::event('server:startup.edit')
            ->subject($server)
            ->property([
                'variable' => 'FIVEM_VERSION',
                'old' => $old,
                'new' => $version,
            ])
            ->log();

        return response()->json([
            'success' => true,
            'version' => $version,
            'message' => "Artifact version updated to {$version}. Reinstall or restart your server to apply the new FXServer runtime.",
        ]);
    }

    /**
     * Fetch & parse official Cfx.re Linux FXServer artifacts (cached 10 minutes).
     */
    protected function fetchArtifactCatalog(): array
    {
        return Cache::remember('fivem_artifacts_linux_master', now()->addMinutes(10), function () {
            $recommended = null;
            $optional = null;
            $builds = [];
            $source = 'mirror';

            try {
                $res = Http::timeout(10)
                    ->withHeaders(['User-Agent' => 'LunarPanel/2.0 (FiveM Artifact Manager)'])
                    ->get(self::ARTIFACT_MIRROR);

                if ($res->ok()) {
                    $html = $res->body();

                    // Match Recommended / Optional buttons on Cfx.re mirror
                    if (preg_match('/href="\.\/(\d+-[a-f0-9]+)\/fx\.tar\.xz"[^>]*>\s*<span[^>]*>\s*LATEST\s+RECOMMENDED\s*\((\d+)\)/is', $html, $m)) {
                        $recommended = [
                            'build' => $m[2],
                            'id' => $m[1],
                            'tag' => 'recommended',
                            'download_url' => self::ARTIFACT_MIRROR . $m[1] . '/fx.tar.xz',
                        ];
                    }

                    if (preg_match('/href="\.\/(\d+-[a-f0-9]+)\/fx\.tar\.xz"[^>]*>\s*<span[^>]*>\s*LATEST\s+OPTIONAL\s*\((\d+)\)/is', $html, $m)) {
                        $optional = [
                            'build' => $m[2],
                            'id' => $m[1],
                            'tag' => 'optional',
                            'download_url' => self::ARTIFACT_MIRROR . $m[1] . '/fx.tar.xz',
                        ];
                    }

                    // Fallback recommended/optional detection from panel-block labels
                    if (preg_match_all('/href="\.\/(\d+-[a-f0-9]+)\/fx\.tar\.xz"[^>]*>(.*?)<\/a>/is', $html, $matches, PREG_SET_ORDER)) {
                        $seen = [];
                        foreach ($matches as $row) {
                            $id = $row[1];
                            $label = strtolower(strip_tags($row[2]));
                            $buildNum = explode('-', $id)[0];

                            if (!$recommended && str_contains($label, 'recommended')) {
                                $recommended = [
                                    'build' => $buildNum,
                                    'id' => $id,
                                    'tag' => 'recommended',
                                    'download_url' => self::ARTIFACT_MIRROR . $id . '/fx.tar.xz',
                                ];
                            }
                            if (!$optional && str_contains($label, 'optional')) {
                                $optional = [
                                    'build' => $buildNum,
                                    'id' => $id,
                                    'tag' => 'optional',
                                    'download_url' => self::ARTIFACT_MIRROR . $id . '/fx.tar.xz',
                                ];
                            }

                            if (isset($seen[$id])) {
                                continue;
                            }
                            $seen[$id] = true;

                            $builds[] = [
                                'build' => (int) $buildNum,
                                'id' => $id,
                                'is_recommended' => $recommended && $recommended['id'] === $id,
                                'is_optional' => $optional && $optional['id'] === $id,
                                'download_url' => self::ARTIFACT_MIRROR . $id . '/fx.tar.xz',
                            ];
                        }

                        // Sort newest build first, keep top 40
                        usort($builds, fn ($a, $b) => $b['build'] <=> $a['build']);
                        $builds = array_slice($builds, 0, 40);
                    }
                }
            } catch (\Throwable) {
                $source = 'fallback';
            }

            if (empty($builds)) {
                $source = 'fallback';
            }

            $latest = $builds[0] ?? $optional ?? $recommended;
            if ($recommended) {
                foreach ($builds as &$b) {
                    $b['is_recommended'] = ($b['id'] === $recommended['id']);
                }
                unset($b);
            }
            if ($optional) {
                foreach ($builds as &$b) {
                    $b['is_optional'] = ($b['id'] === $optional['id']);
                }
                unset($b);
            }

            return [
                'recommended' => $recommended,
                'optional' => $optional,
                'latest' => $latest,
                'builds' => $builds,
                'fetched_at' => now()->toIso8601String(),
                'source' => $source,
            ];
        });
    }
}
