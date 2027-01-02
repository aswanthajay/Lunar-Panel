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
    private const ARTIFACT_API = 'https://changelogs-live.fivem.net/api/changelog/versions/linux/server';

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
     * Fetch official Cfx.re Linux FXServer artifacts via JSON API (cached 10 minutes).
     */
    protected function fetchArtifactCatalog(): array
    {
        return Cache::remember('fivem_artifacts_linux_master_v2', now()->addMinutes(10), function () {
            $recommended = null;
            $optional = null;
            $latest = null;
            $builds = [];
            $source = 'mirror';

            try {
                $res = Http::timeout(10)
                    ->withHeaders(['User-Agent' => 'LunarPanel/2.0 (FiveM Artifact Manager)'])
                    ->get(self::ARTIFACT_API);

                if ($res->ok()) {
                    $json = $res->json();
                    if (is_array($json)) {
                        $recBuild = (string) ($json['recommended'] ?? '');
                        $optBuild = (string) ($json['optional'] ?? '');
                        $latBuild = (string) ($json['latest'] ?? '');
                        $recUrl = (string) ($json['recommended_download'] ?? '');
                        $optUrl = (string) ($json['optional_download'] ?? '');
                        $latUrl = (string) ($json['latest_download'] ?? '');
                        $recTx = (string) ($json['recommended_txadmin'] ?? '');
                        $latTx = (string) ($json['latest_txadmin'] ?? '');

                        if ($recBuild !== '') {
                            $recommended = [
                                'build' => $recBuild,
                                'id' => $recBuild,
                                'tag' => 'recommended',
                                'txadmin' => $recTx ?: null,
                                'download_url' => $recUrl,
                            ];
                        }
                        if ($optBuild !== '') {
                            $optional = [
                                'build' => $optBuild,
                                'id' => $optBuild,
                                'tag' => 'optional',
                                'txadmin' => (string) ($json['optional_txadmin'] ?? '') ?: null,
                                'download_url' => $optUrl,
                            ];
                        }
                        if ($latBuild !== '') {
                            $latest = [
                                'build' => $latBuild,
                                'id' => $latBuild,
                                'tag' => 'latest',
                                'txadmin' => $latTx ?: null,
                                'download_url' => $latUrl,
                            ];
                        }

                        $urlMap = [];
                        if ($recBuild && $recUrl) $urlMap[$recBuild] = $recUrl;
                        if ($optBuild && $optUrl) $urlMap[$optBuild] = $optUrl;
                        if ($latBuild && $latUrl) $urlMap[$latBuild] = $latUrl;

                        $policy = is_array($json['support_policy'] ?? null) ? $json['support_policy'] : [];
                        $allIds = array_unique(array_filter(array_merge(
                            array_keys($policy),
                            [$recBuild, $optBuild, $latBuild]
                        )));

                        foreach ($allIds as $bid) {
                            $bStr = (string) $bid;
                            if (!ctype_digit($bStr)) {
                                continue;
                            }
                            $builds[] = [
                                'build' => (int) $bStr,
                                'id' => $bStr,
                                'is_recommended' => ($bStr === $recBuild),
                                'is_optional' => ($bStr === $optBuild),
                                'is_latest' => ($bStr === $latBuild),
                                'download_url' => $urlMap[$bStr] ?? 'https://docs.fivem.net/docs/server-download/?platform=legacy&os=linux',
                            ];
                        }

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
