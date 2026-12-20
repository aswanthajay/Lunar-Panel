<?php

namespace Pterodactyl\Services\Marionette;

use Carbon\CarbonImmutable;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Ticket;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\TicketMessage;

class MarionetteWebhookService
{
    public function sendServerEvent(
        string $event,
        Server $server,
        ?string $reason = null,
        ?int $exitCode = null
    ): void {
        $webhookUrl = trim((string) config('services.marionette.webhook_url', ''));
        if ($webhookUrl === '') {
            return;
        }

        $server->loadMissing(['user', 'node']);

        $payload = [
            'event' => $event,
            'server_identifier' => $server->uuidShort,
            'server_name' => $server->name,
            'node_id' => $server->node_id,
            'node_name' => $server->node?->name,
            'discord_id' => $server->user?->discord_id,
            'reason' => $reason,
            'exit_code' => $exitCode,
            'timestamp' => CarbonImmutable::now()->toAtomString(),
        ];

        $this->dispatch($webhookUrl, $event, $payload);
    }

    public function sendTicketEvent(
        string $event,
        Ticket $ticket,
        ?TicketMessage $message = null
    ): void {
        $webhookUrl = trim((string) config('services.marionette.webhook_url', ''));
        if ($webhookUrl === '') {
            return;
        }

        $ticket->loadMissing(['user', 'server']);

        $payload = [
            'event' => $event,
            'ticket' => [
                'id' => $ticket->id,
                'ticket_id' => $ticket->ticket_id,
                'title' => $ticket->title,
                'department' => $ticket->department,
                'priority' => $ticket->priority,
                'status' => $ticket->status,
                'user' => $ticket->user ? [
                    'id' => $ticket->user->id,
                    'username' => $ticket->user->username,
                    'email' => $ticket->user->email,
                    'discord_id' => $ticket->user->discord_id,
                ] : null,
                'server' => $ticket->server ? [
                    'id' => $ticket->server->id,
                    'identifier' => $ticket->server->uuidShort,
                    'name' => $ticket->server->name,
                ] : null,
            ],
        ];

        if ($message !== null) {
            $message->loadMissing('user');
            $author = $message->user?->username
                ?? ($message->is_staff ? 'Staff' : ($ticket->user?->username ?? 'User'));

            $payload['message'] = [
                'id' => $message->id,
                'body' => $message->message,
                'author' => $author,
                'is_staff' => (bool) $message->is_staff,
            ];
        }

        $this->dispatch($webhookUrl, $event, $payload);
    }

    public function dispatch(string $webhookUrl, string $event, array $payload): void
    {
        try {
            $body = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            $headers = [
                'Accept' => 'application/json',
                'X-Marionette-Event' => $event,
            ];

            $secret = trim((string) config('services.marionette.webhook_secret', ''));
            if ($secret !== '') {
                $headers['X-Marionette-Secret'] = $secret;
                $headers['X-Marionette-Signature'] = 'sha256=' . hash_hmac('sha256', $body, $secret);
            }

            Http::withHeaders($headers)
                ->withBody($body, 'application/json')
                ->timeout(3)
                ->post($webhookUrl);
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch Marionette webhook.', [
                'event' => $event,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
