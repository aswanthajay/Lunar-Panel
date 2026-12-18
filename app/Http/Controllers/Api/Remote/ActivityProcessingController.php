<?php

namespace Pterodactyl\Http\Controllers\Api\Remote;

use Carbon\Carbon;
use Illuminate\Support\Str;
use Pterodactyl\Models\User;
use Webmozart\Assert\Assert;
use Pterodactyl\Models\Server;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Models\ActivityLogSubject;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Http\Requests\Api\Remote\ActivityEventRequest;

class ActivityProcessingController extends Controller
{
    public function __invoke(ActivityEventRequest $request)
    {
        $tz = Carbon::now()->getTimezone();

        /** @var \Pterodactyl\Models\Node $node */
        $node = $request->attributes->get('node');

        $servers = $node->servers()->whereIn('uuid', $request->servers())->get()->keyBy('uuid');
        $users = User::query()->whereIn('uuid', $request->users())->get()->keyBy('uuid');

        $logs = [];
        foreach ($request->input('data') as $datum) {
            /** @var \Pterodactyl\Models\Server|null $server */
            $server = $servers->get($datum['server']);
            if (is_null($server) || !Str::startsWith($datum['event'], 'server:')) {
                continue;
            }

            // Exclude automated/telemetry console commands (such as TPS checks, Spark probes) from activity logs
            if ($datum['event'] === 'server:console.command') {
                $cmd = $datum['metadata']['command'] ?? null;
                if (ActivityLog::isIgnoredConsoleCommand($cmd)) {
                    continue;
                }
            }

            try {
                $when = Carbon::createFromFormat(
                    \DateTimeInterface::RFC3339,
                    preg_replace('/(\.\d+)Z$/', 'Z', $datum['timestamp']),
                    'UTC'
                );
            } catch (\Exception $exception) {
                Log::warning($exception, ['timestamp' => $datum['timestamp']]);

                // If we cannot parse the value for some reason don't blow up this request, just go ahead
                // and log the event with the current time, and set the metadata value to have the original
                // timestamp that was provided.
                $when = Carbon::now();
                $datum['metadata'] = array_merge($datum['metadata'] ?? [], ['original_timestamp' => $datum['timestamp']]);
            }

            $log = [
                'ip' => empty($datum['ip']) ? '127.0.0.1' : $datum['ip'],
                'event' => $datum['event'],
                'properties' => json_encode($datum['metadata'] ?? []),
                // We have to change the time to the current timezone due to the way Laravel is handling
                // the date casting internally. If we just leave it in UTC it ends up getting double-cast
                // and the time is way off.
                'timestamp' => $when->setTimezone($tz),
            ];

            if ($user = $users->get($datum['user'])) {
                // Actions done by root administrators on client servers must not be logged
                if ($user->root_admin && $server->owner_id !== $user->id) {
                    continue;
                }
                $log['actor_id'] = $user->id;
                $log['actor_type'] = $user->getMorphClass();
            }

            if (!isset($logs[$datum['server']])) {
                $logs[$datum['server']] = [];
            }

            $logs[$datum['server']][] = $log;
        }

        foreach ($logs as $key => $data) {
            Assert::isInstanceOf($server = $servers->get($key), Server::class);

            $batch = [];
            foreach ($data as $datum) {
                $id = ActivityLog::insertGetId($datum);
                $batch[] = [
                    'activity_log_id' => $id,
                    'subject_id' => $server->id,
                    'subject_type' => $server->getMorphClass(),
                ];

                $ev = strtolower($datum['event']);

                // Trigger Web Push notification and Marionette webhook on server crash
                if (str_contains($ev, 'crash')) {
                    try {
                        $meta = is_array($datum['metadata'] ?? null) ? $datum['metadata'] : [];
                        $exitCode = isset($meta['exit_code']) ? (int) $meta['exit_code'] : null;
                        $oom = !empty($meta['oom_killed']);
                        $reason = $oom ? 'Out of Memory (OOM Kill)' : ($meta['reason'] ?? 'Server process crashed');
                        app(\Pterodactyl\Services\Marionette\MarionetteWebhookService::class)->sendServerEvent(
                            'server.crash',
                            $server,
                            is_string($reason) ? $reason : 'Server process crashed',
                            $exitCode
                        );
                    } catch (\Throwable) {}

                    try {
                        $pushService = app(\Pterodactyl\Services\Notifications\WebPushNotificationService::class);
                        $nodeName = $node ? $node->name : 'Unknown Node';
                        $pushService->sendToServerStakeholders(
                            $server,
                            "Server Crashed: {$server->name}",
                            "Your server '{$server->name}' encountered a crash or unexpected shutdown.",
                            "/server/{$server->uuidShort}",
                            null,
                            'server_crash'
                        );
                        $pushService->sendToAllAdmins(
                            "Admin Alert: Server Crash",
                            "Server '{$server->name}' on node '{$nodeName}' has crashed.",
                            "/server/{$server->uuidShort}",
                            null,
                            'admin_node_status'
                        );
                    } catch (\Throwable) {}
                }

                // Check and trigger per-server Discord webhook alert
                if (!empty($server->discord_webhook_url)) {
                    $discordEvent = null;
                    if (str_contains($ev, 'crash')) {
                        $discordEvent = 'crash';
                    } elseif (str_contains($ev, 'power.start')) {
                        $discordEvent = 'start';
                    } elseif (str_contains($ev, 'power.stop')) {
                        $discordEvent = 'stop';
                    } elseif (str_contains($ev, 'power.restart')) {
                        $discordEvent = 'restart';
                    } elseif (str_contains($ev, 'power.kill')) {
                        $discordEvent = 'kill';
                    }

                    if ($discordEvent) {
                        try {
                            app(\Pterodactyl\Services\Discord\DiscordWebhookService::class)->sendNotification(
                                $server,
                                $discordEvent,
                                ['reason' => $datum['properties'] ?? null]
                            );
                        } catch (\Throwable) {}
                    }
                }
            }

            ActivityLogSubject::insert($batch);
        }
    }
}
