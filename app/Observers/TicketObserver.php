<?php

namespace Pterodactyl\Observers;

use Pterodactyl\Models\Ticket;
use Pterodactyl\Services\Marionette\MarionetteWebhookService;

class TicketObserver
{
    public function __construct(private MarionetteWebhookService $webhook)
    {
    }

    public function created(Ticket $ticket): void
    {
        $this->webhook->sendTicketEvent('ticket.created', $ticket);
    }

    public function updated(Ticket $ticket): void
    {
        if ($ticket->wasChanged('status') && $ticket->status === 'closed') {
            $this->webhook->sendTicketEvent('ticket.closed', $ticket);
        }
    }
}
