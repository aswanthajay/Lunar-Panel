<?php

namespace Pterodactyl\Http\Controllers\Api\Application\Servers;

use Illuminate\Support\Arr;
use Pterodactyl\Models\Server;
use Illuminate\Http\JsonResponse;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Services\Marionette\LogSanitizerService;
use Pterodactyl\Repositories\Wings\DaemonFileRepository;
use Pterodactyl\Repositories\Wings\DaemonServerRepository;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Pterodactyl\Http\Requests\Api\Application\Servers\GetServerRequest;
use Pterodactyl\Http\Controllers\Api\Application\ApplicationApiController;

class ServerDiagnosticsController extends ApplicationApiController
{
    public function __construct(
        private DaemonServerRepository $daemonServerRepository,
        private DaemonFileRepository $daemonFileRepository,
        private LogSanitizerService $sanitizer
    ) {
        parent::__construct();
    }

    /**
     * GET /api/application/servers/{server}/console/tail?lines=60
     */
    public function consoleTail(GetServerRequest $request, string $server): JsonResponse
    {
        $model = $this->resolveServer($server);
        $requestedLines = $this->clampInt($request->query('lines'), 50, 1, 200);

        $result = $this->fetchTailWithFallback($model, $requestedLines);

        return new JsonResponse([
            'ok' => true,
            'identifier' => $model->uuidShort,
            'source' => $result['source'],
            'lines' => $result['lines'],
            'truncated' => $result['truncated'],
            'output' => $result['output'],
        ]);
    }

    /**
     * GET /api/application/servers/{server}/diagnostics
     */
    public function diagnostics(GetServerRequest $request, string $server): JsonResponse
    {
        $model = $this->resolveServer($server)->loadMissing(['node', 'egg', 'variables']);

        $state = 'unknown';
        $utilization = [];
        $lastExitCode = null;
        $oomKilled = false;

        try {
            $details = $this->daemonServerRepository->setServer($model)->getDetails();
            $state = (string) ($details['state'] ?? 'unknown');
            $utilization = is_array($details['utilization'] ?? null) ? $details['utilization'] : [];

            if (isset($details['exit_code'])) {
                $lastExitCode = (int) $details['exit_code'];
            } elseif (isset($utilization['exit_code'])) {
                $lastExitCode = (int) $utilization['exit_code'];
            }

            $oomKilled = (bool) ($details['oom_killed'] ?? $utilization['oom_killed'] ?? false);
        } catch (\Throwable) {
            // Keep safe defaults if Wings is temporarily unreachable; never leak node IP/token
            $state = 'unreachable';
        }

        // Fall back to latest crash activity log for exit_code if Wings didn't report it
        if ($lastExitCode === null) {
            $lastCrash = $model->activity()
                ->where('event', 'like', '%crash%')
                ->latest('timestamp')
                ->first();
            if ($lastCrash && isset($lastCrash->properties['exit_code'])) {
                $lastExitCode = (int) $lastCrash->properties['exit_code'];
            }
        }

        $tail = $this->fetchTailWithFallback($model, 80);
        $recentErrors = $this->sanitizer->extractRecentErrors($tail['output'], 5);

        $memoryBytes = (int) ($utilization['memory_bytes'] ?? 0);
        $diskBytes = (int) ($utilization['disk_bytes'] ?? 0);

        return new JsonResponse([
            'ok' => true,
            'identifier' => $model->uuidShort,
            'name' => $model->name,
            'state' => $state,
            'suspended' => (bool) $model->isSuspended(),
            'installing' => $model->status === Server::STATUS_INSTALLING,
            'node_name' => $model->node?->name,
            'egg_name' => $model->egg?->name,
            'docker_image' => $model->image,
            'resources' => [
                'cpu_absolute' => round((float) ($utilization['cpu_absolute'] ?? 0), 2),
                'cpu_limit' => (int) $model->cpu,
                'memory_mb' => round($memoryBytes / 1048576, 2),
                'memory_limit_mb' => (int) $model->memory,
                'disk_mb' => round($diskBytes / 1048576, 2),
                'disk_limit_mb' => (int) $model->disk,
                'uptime_ms' => (int) ($utilization['uptime'] ?? 0),
            ],
            'last_exit_code' => $lastExitCode,
            'oom_killed' => $oomKilled,
            'startup_command' => $this->buildRedactedStartup($model),
            'recent_errors' => $recentErrors,
        ]);
    }

    /**
     * GET /api/application/servers/{server}/events?limit=20
     */
    public function events(GetServerRequest $request, string $server): JsonResponse
    {
        $model = $this->resolveServer($server);
        $limit = $this->clampInt($request->query('limit'), 20, 1, 100);

        $logs = $model->activity()
            ->with('actor')
            ->whereNotIn('activity_logs.event', ActivityLog::DISABLED_EVENTS)
            ->withoutInternalCommands()
            ->latest('timestamp')
            ->limit($limit)
            ->get();

        $events = $logs->map(function (ActivityLog $log) {
            $props = $log->properties ? $log->properties->toArray() : [];
            $sanitizedProps = [];
            foreach ($props as $k => $v) {
                $sanitizedProps[$k] = is_string($v) ? $this->sanitizer->redact($v) : $v;
            }

            $actor = $log->actor;
            $actorSummary = null;
            if ($actor) {
                $actorSummary = [
                    'username' => $actor->username ?? ($actor->name ?? null),
                    'is_admin' => (bool) ($actor->root_admin ?? false),
                ];
            }

            return [
                'id' => $log->id,
                'event' => $log->event,
                'description' => $log->description ? $this->sanitizer->redact($log->description) : null,
                'actor' => $actorSummary,
                'properties' => $sanitizedProps,
                'timestamp' => $log->timestamp?->toAtomString(),
            ];
        })->values();

        return new JsonResponse([
            'ok' => true,
            'identifier' => $model->uuidShort,
            'events' => $events,
        ]);
    }

    /**
     * Fetch console tail from Wings first, falling back to /logs/latest.log.
     *
     * @return array{source: string, lines: int, truncated: bool, output: string}
     */
    private function fetchTailWithFallback(Server $server, int $lines): array
    {
        // 1. Primary: Wings container stdout/stderr logs
        try {
            $rawLines = $this->daemonServerRepository->setServer($server)->getLogs($lines);
            $formatted = $this->sanitizer->formatTail($rawLines, $lines);

            return [
                'source' => 'wings_console',
                'lines' => $formatted['lines'],
                'truncated' => $formatted['truncated'],
                'output' => $formatted['output'],
            ];
        } catch (\Throwable) {
            // Fall through to /logs/latest.log
        }

        // 2. Fallback: /logs/latest.log file on server
        try {
            $content = $this->daemonFileRepository->setServer($server)->getContent('/logs/latest.log', 2 * 1024 * 1024);
            $formatted = $this->sanitizer->formatTail($content, $lines);

            return [
                'source' => 'file:/logs/latest.log',
                'lines' => $formatted['lines'],
                'truncated' => $formatted['truncated'],
                'output' => $formatted['output'],
            ];
        } catch (\Throwable) {
            return [
                'source' => 'unavailable',
                'lines' => 0,
                'truncated' => false,
                'output' => '',
            ];
        }
    }

    private function resolveServer(string $ref): Server
    {
        $clean = trim($ref);
        $query = Server::query();

        if (ctype_digit($clean)) {
            $server = $query->where('id', (int) $clean)->first();
        } else {
            $server = $query->where('uuidShort', $clean)->orWhere('uuid', $clean)->first();
        }

        if (!$server) {
            throw new NotFoundHttpException('Server not found.');
        }

        return $server;
    }

    private function buildRedactedStartup(Server $server): string
    {
        $startup = (string) $server->startup;
        $vars = [];
        foreach ($server->variables as $var) {
            $envKey = (string) $var->env_variable;
            $val = (string) ($var->server_value ?? $var->default_value ?? '');
            if (preg_match('/(TOKEN|SECRET|PASSWORD|PASSWD|KEY|WEBHOOK|AUTH)/i', $envKey)) {
                $val = '[REDACTED]';
            }
            $vars['{{' . $envKey . '}}'] = $val;
        }
        $vars['{{SERVER_MEMORY}}'] = (string) $server->memory;
        $vars['{{SERVER_PORT}}'] = (string) Arr::get($server->allocation, 'port', '');

        $resolved = strtr($startup, $vars);

        return $this->sanitizer->redact($resolved);
    }

    private function clampInt(mixed $value, int $default, int $min, int $max): int
    {
        if ($value === null || $value === '') {
            return $default;
        }
        $parsed = filter_var($value, FILTER_VALIDATE_INT);
        if ($parsed === false) {
            return $default;
        }

        return max($min, min($max, $parsed));
    }
}
