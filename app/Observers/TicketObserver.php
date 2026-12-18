<?php

namespace Pterodactyl\Observers;

use Pterodactyl\Models\Ticket;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;

class TicketObserver
{
    public function created(Ticket $ticket): void
    {
        $webhookUrl = trim((string) config('services.marionette.webhook_url', ''));
        if ($webhookUrl === '') {
            return;
        }

        try {
            $ticket->loadMissing(['user', 'server']);

            $payload = [
                'event' => 'ticket.created',
                'ticket' => [
                    'id' => $ticket->id,
                    'ticket_id' => $ticket->ticket_id,
                    'title' => $ticket->title,
                    'department' => $ticket->department,
                    'priority' => $ticket->priority,
                    'status' => $ticket->status,
                    'user' => $ticket->user ? [
                        'id' => $ticket->user->id,
                        'uuid' => $ticket->user->uuid,
                        'username' => $ticket->user->username,
                        'email' => $ticket->user->email,
                        'discord_id' => $ticket->user->discord_id,
                        'discord_username' => $ticket->user->discord_username,
                    ] : null,
                    'server' => $ticket->server ? [
                        'id' => $ticket->server->id,
                        'uuid' => $ticket->server->uuid,
                        'identifier' => $ticket->server->uuidShort,
                        'name' => $ticket->server->name,
                    ] : null,
                ],
            ];

            $headers = ['Accept' => 'application/json'];
            $secret = trim((string) config('services.marionette.webhook_secret', ''));
            if ($secret !== '') {
                $headers['X-Marionette-Secret'] = $secret;
            }

            Http::withHeaders($headers)
                ->timeout(3)
                ->post($webhookUrl, $payload);
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch Marionette ticket.created webhook.', [
                'ticket_id' => $ticket->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
