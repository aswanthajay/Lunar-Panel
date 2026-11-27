<?php

namespace Pterodactyl\Http\Controllers\Api\Client;

use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Setting;
use Pterodactyl\Models\ServerRenewalPayment;
use Pterodactyl\Services\Servers\SuspensionService;

class AdminBillingController extends ClientApiController
{
    public function __construct(private SuspensionService $suspensionService)
    {
        parent::__construct();
    }

    /**
     * Enforce admin privilege for all operations in this controller.
     */
    protected function ensureAdmin(Request $request): void
    {
        if (!$request->user() || !$request->user()->root_admin) {
            abort(403, 'Unauthorized. Root admin access required for billing operations.');
        }
    }

    /**
     * Get UPI gateway configuration.
     */
    public function getConfig(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        $upiId = Setting::where('key', 'billing:upi_id')->value('value') ?: 'votion@upi';
        $payeeName = Setting::where('key', 'billing:payee_name')->value('value') ?: 'Votion Game Infrastructure';

        return response()->json([
            'success' => true,
            'data' => [
                'upi_id' => $upiId,
                'payee_name' => $payeeName,
            ],
        ]);
    }

    /**
     * Update UPI gateway configuration.
     */
    public function updateConfig(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        $request->validate([
            'upi_id' => 'required|string|regex:/^[\w\.\-]+@[\w\-]+$/|max:100',
            'payee_name' => 'required|string|min:2|max:100',
        ]);

        Setting::updateOrCreate(['key' => 'billing:upi_id'], ['value' => trim($request->input('upi_id'))]);
        Setting::updateOrCreate(['key' => 'billing:payee_name'], ['value' => trim($request->input('payee_name'))]);

        return response()->json([
            'success' => true,
            'message' => 'UPI Gateway settings updated successfully.',
            'data' => [
                'upi_id' => trim($request->input('upi_id')),
                'payee_name' => trim($request->input('payee_name')),
            ],
        ]);
    }

    /**
     * List all renewal verification submissions.
     */
    public function payments(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        $query = ServerRenewalPayment::query()
            ->with([
                'user:id,username,email',
                'server:id,uuid,uuidShort,name,expires_at,status,grace_period_expires_at,billing_amount',
                'reviewer:id,username,email',
            ])
            ->orderBy('created_at', 'desc');

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        if ($request->input('suspicious') === 'true') {
            $query->where('is_suspicious', true);
        }

        $limit = min(500, max(1, (int) $request->input('limit', 250)));
        $payments = $query->limit($limit)->get();

        return response()->json([
            'success' => true,
            'data' => $payments,
        ]);
    }

    /**
     * Approve payment: extend server expiry by specified duration (1, 3, 6, 12 months) or custom date,
     * clear grace period, reset warning alerts, and ensure instance is unsuspended.
     */
    public function approve(Request $request, int $id): JsonResponse
    {
        $this->ensureAdmin($request);

        $payment = ServerRenewalPayment::with('server')->findOrFail($id);

        if ($payment->status === ServerRenewalPayment::STATUS_APPROVED) {
            return response()->json([
                'success' => false,
                'message' => 'This payment has already been approved.',
            ], 400);
        }

        $server = $payment->server;
        $now = Carbon::now();

        // Calculate base date: from current expiry if future, else from now
        $baseDate = ($server->expires_at && $server->expires_at->isFuture())
            ? $server->expires_at
            : $now;

        // Support flexible duration: custom date, or months (from request or payment record)
        if ($request->filled('new_expires_at')) {
            $newExpiry = Carbon::parse($request->input('new_expires_at'))->endOfDay();
        } else {
            $months = (int) ($request->input('months') ?: $payment->billing_cycle_months ?: 1);
            if ($months < 1) $months = 1;
            $newExpiry = (clone $baseDate)->addMonthsNoOverflow($months)->endOfDay();
        }

        // Update server attributes
        $server->expires_at = $newExpiry;
        $server->grace_period_expires_at = null;
        $server->expiry_warning_level = 0; // Reset notification level for fresh cycle
        $server->status = null;
        $server->save();

        // Try to unsuspend via Wings daemon if needed
        try {
            $this->suspensionService->toggle($server, SuspensionService::ACTION_UNSUSPEND);
        } catch (\Throwable) {
            $server->update(['status' => null]);
        }

        // Update payment record
        $payment->status = ServerRenewalPayment::STATUS_APPROVED;
        $payment->reviewed_by = $request->user()->id;
        $payment->reviewed_at = $now;
        if ($request->filled('admin_notes')) {
            $payment->admin_notes = $request->input('admin_notes');
        }
        $payment->save();

        return response()->json([
            'success' => true,
            'message' => "Payment approved! Server '{$server->name}' subscription extended to {$newExpiry->toDateString()}.",
            'data' => $payment->load(['server', 'reviewer']),
        ]);
    }

    /**
     * Reject payment: mark rejected, clear grace period, immediately suspend if server is expired.
     */
    public function reject(Request $request, int $id): JsonResponse
    {
        $this->ensureAdmin($request);

        $payment = ServerRenewalPayment::with('server')->findOrFail($id);

        $rejectionReason = $request->input('reason', 'Payment verification failed or receipt was invalid.');

        $payment->status = ServerRenewalPayment::STATUS_REJECTED;
        $payment->rejection_reason = $rejectionReason;
        $payment->reviewed_by = $request->user()->id;
        $payment->reviewed_at = Carbon::now();
        $payment->save();

        $server = $payment->server;
        if ($server) {
            $server->grace_period_expires_at = null;

            // If server is past its expiration, immediately suspend it
            if ($server->expires_at && $server->expires_at->isPast()) {
                $server->status = Server::STATUS_SUSPENDED;
                $server->save();

                try {
                    $this->suspensionService->toggle($server, SuspensionService::ACTION_SUSPEND);
                } catch (\Throwable) {
                    $server->update(['status' => Server::STATUS_SUSPENDED]);
                }
            } else {
                $server->save();
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'Payment rejected. Server grace period revoked.',
            'data' => $payment->load(['server', 'reviewer']),
        ]);
    }

    /**
     * Format node model into clean billing payload.
     */
    protected function formatNodeData(Node $n): array
    {
        $costVal = Setting::where('key', "billing:node_cost:{$n->id}")->value('value');
        $typeVal = Setting::where('key', "billing:node_cost_type:{$n->id}")->value('value');
        $activeVal = Setting::where('key', "billing:node_active:{$n->id}")->value('value');

        $allocatedMemory = $n->servers->sum('memory');
        $allocatedDisk = $n->servers->sum('disk');

        return [
            'id' => $n->id,
            'uuid' => $n->uuid,
            'name' => $n->name,
            'description' => $n->description,
            'location' => $n->location ? $n->location->short : 'Default',
            'location_long' => $n->location ? ($n->location->long ?: $n->location->short) : 'Default Location',
            'fqdn' => $n->fqdn,
            'scheme' => $n->scheme,
            'memory_mb' => (int) $n->memory,
            'memory_gb' => round($n->memory / 1024, 1),
            'allocated_memory_mb' => (int) $allocatedMemory,
            'allocated_memory_gb' => round($allocatedMemory / 1024, 1),
            'disk_mb' => (int) $n->disk,
            'disk_gb' => round($n->disk / 1024, 1),
            'allocated_disk_mb' => (int) $allocatedDisk,
            'allocated_disk_gb' => round($allocatedDisk / 1024, 1),
            'server_count' => $n->servers->count(),
            'allocation_count' => $n->allocations->count(),
            'maintenance_mode' => (bool) $n->maintenance_mode,
            'monthly_cost_inr' => $costVal !== null ? (int) $costVal : 3500,
            'cost_type' => $typeVal ?: 'hardware',
            'is_active' => $activeVal === null ? true : (bool) (int) $activeVal,
        ];
    }

    /**
     * Get all Pterodactyl daemon nodes with live hardware stats & configured monthly costs.
     */
    public function getNodes(Request $request): JsonResponse
    {
        $this->ensureAdmin($request);

        $nodes = Node::with(['location', 'servers', 'allocations'])->get();
        $data = $nodes->map(fn (Node $node) => $this->formatNodeData($node))->values();

        return response()->json([
            'success' => true,
            'data' => $data,
        ]);
    }

    /**
     * Update monthly cost configuration for a Pterodactyl node.
     */
    public function updateNodeCost(Request $request, int $id): JsonResponse
    {
        $this->ensureAdmin($request);

        $node = Node::with(['location', 'servers', 'allocations'])->findOrFail($id);

        $request->validate([
            'monthly_cost_inr' => 'required|numeric|min:0',
            'cost_type' => 'nullable|string|max:50',
            'is_active' => 'nullable|boolean',
        ]);

        $cost = (int) $request->input('monthly_cost_inr');
        Setting::updateOrCreate(['key' => "billing:node_cost:{$node->id}"], ['value' => (string) $cost]);

        if ($request->has('cost_type')) {
            Setting::updateOrCreate(['key' => "billing:node_cost_type:{$node->id}"], ['value' => (string) $request->input('cost_type')]);
        }

        if ($request->has('is_active')) {
            Setting::updateOrCreate(['key' => "billing:node_active:{$node->id}"], ['value' => $request->boolean('is_active') ? '1' : '0']);
        }

        return response()->json([
            'success' => true,
            'message' => "Cost configuration for node '{$node->name}' updated successfully.",
            'data' => $this->formatNodeData($node),
        ]);
    }
}
