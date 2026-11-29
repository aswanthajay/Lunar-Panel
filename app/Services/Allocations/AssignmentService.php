<?php

namespace Pterodactyl\Services\Allocations;

use IPTools\Network;
use Pterodactyl\Models\Node;
use Illuminate\Database\ConnectionInterface;
use Pterodactyl\Exceptions\DisplayException;
use Pterodactyl\Contracts\Repository\AllocationRepositoryInterface;
use Pterodactyl\Exceptions\Service\Allocation\CidrOutOfRangeException;
use Pterodactyl\Exceptions\Service\Allocation\PortOutOfRangeException;
use Pterodactyl\Exceptions\Service\Allocation\InvalidPortMappingException;
use Pterodactyl\Exceptions\Service\Allocation\TooManyPortsInRangeException;

class AssignmentService
{
    public const CIDR_MAX_BITS = 27;
    public const CIDR_MIN_BITS = 32;
    public const PORT_FLOOR = 1024;
    public const PORT_CEIL = 65535;
    public const PORT_RANGE_LIMIT = 1000;
    public const PORT_RANGE_REGEX = '/^(\d{4,5})-(\d{4,5})$/';

    /**
     * AssignmentService constructor.
     */
    public function __construct(protected AllocationRepositoryInterface $repository, protected ConnectionInterface $connection)
    {
    }

    /**
     * Insert allocations into the database and link them to a specific node.
     *
     * @throws \Pterodactyl\Exceptions\DisplayException
     * @throws \Pterodactyl\Exceptions\Service\Allocation\CidrOutOfRangeException
     * @throws \Pterodactyl\Exceptions\Service\Allocation\InvalidPortMappingException
     * @throws \Pterodactyl\Exceptions\Service\Allocation\PortOutOfRangeException
     * @throws \Pterodactyl\Exceptions\Service\Allocation\TooManyPortsInRangeException
     */
    public function handle(Node $node, array $data): void
    {
        $explode = explode('/', $data['allocation_ip']);
        if (count($explode) !== 1) {
            if (!ctype_digit($explode[1]) || ($explode[1] > self::CIDR_MIN_BITS || $explode[1] < self::CIDR_MAX_BITS)) {
                throw new CidrOutOfRangeException();
            }
        }

        try {
            // TODO: how should we approach supporting IPv6 with this?
            // gethostbyname only supports IPv4, but the alternative (dns_get_record) returns
            // an array of records, which is not ideal for this use case, we need a SINGLE
            // IP to use, not multiple.
            $underlying = gethostbyname($data['allocation_ip']);
            $parsed = Network::parse($underlying);
        } catch (\Exception $exception) {
            /* @noinspection PhpUndefinedVariableInspection */
            throw new DisplayException("Could not parse provided allocation IP address ({$underlying}): {$exception->getMessage()}", $exception);
        }

        $this->connection->beginTransaction();
        foreach ($parsed as $ip) {
            foreach ($data['allocation_ports'] as $port) {
                if (!is_digit($port) && !preg_match(self::PORT_RANGE_REGEX, $port)) {
                    throw new InvalidPortMappingException($port);
                }

                $insertData = [];
                if (preg_match(self::PORT_RANGE_REGEX, $port, $matches)) {
                    $block = range($matches[1], $matches[2]);

                    if (count($block) > self::PORT_RANGE_LIMIT) {
                        throw new TooManyPortsInRangeException();
                    }

                    if ((int) $matches[1] <= self::PORT_FLOOR || (int) $matches[2] > self::PORT_CEIL) {
                        throw new PortOutOfRangeException();
                    }

                    foreach ($block as $unit) {
                        $insertData[] = [
                            'node_id' => $node->id,
                            'ip' => $ip->__toString(),
                            'port' => (int) $unit,
                            'ip_alias' => array_get($data, 'allocation_alias'),
                            'server_id' => null,
                        ];
                    }
                } else {
                    if ((int) $port <= self::PORT_FLOOR || (int) $port > self::PORT_CEIL) {
                        throw new PortOutOfRangeException();
                    }

                    $insertData[] = [
                        'node_id' => $node->id,
                        'ip' => $ip->__toString(),
                        'port' => (int) $port,
                        'ip_alias' => array_get($data, 'allocation_alias'),
                        'server_id' => null,
                    ];
                }

                $this->repository->insertIgnore($insertData);
            }
        }

        $this->connection->commit();
    }

    /**
     * Determine the most likely IP address for creating new allocations on a node.
     */
    public function resolveDefaultIp(Node $node): ?string
    {
        $existingIp = $node->allocations()->orderByDesc('id')->value('ip');
        if ($existingIp) {
            return $existingIp;
        }

        if (!empty($node->fqdn)) {
            $resolved = @gethostbyname($node->fqdn);
            if ($resolved && filter_var($resolved, FILTER_VALIDATE_IP)) {
                return $resolved;
            }
        }

        return null;
    }

    /**
     * Suggest the next available port on a node (optionally scoped to an IP).
     */
    public function suggestNextFreePort(Node $node, ?string $ip = null, int $preferredStart = 25565): int
    {
        $query = $node->allocations();
        if ($ip) {
            $query->where('ip', $ip);
        }

        $usedPorts = $query->pluck('port')->map(fn ($p) => (int) $p)->flip()->all();
        $candidate = max(self::PORT_FLOOR + 1, min(self::PORT_CEIL, $preferredStart));

        while (isset($usedPorts[$candidate]) && $candidate < self::PORT_CEIL) {
            ++$candidate;
        }

        if (isset($usedPorts[$candidate])) {
            $candidate = self::PORT_FLOOR + 1;
            while (isset($usedPorts[$candidate]) && $candidate < self::PORT_CEIL) {
                ++$candidate;
            }
        }

        return $candidate;
    }

    /**
     * Create one or more ports from admin inline UI ("25565", "25565,25566", "25570-25575", or "auto")
     * and return metadata about newly available unassigned allocations on the node.
     *
     * @throws \Pterodactyl\Exceptions\DisplayException
     */
    public function createFromInput(Node $node, ?string $ip, string $portsInput, ?string $alias = null): array
    {
        $targetIp = trim((string) $ip) !== '' ? trim((string) $ip) : $this->resolveDefaultIp($node);
        if (!$targetIp) {
            throw new DisplayException('Could not determine a valid node IP address. Please enter the node IP manually.');
        }

        $trimmed = trim($portsInput);
        if (strtolower($trimmed) === 'auto' || $trimmed === '') {
            $ports = [(string) $this->suggestNextFreePort($node, $targetIp)];
        } else {
            $ports = array_values(array_filter(array_map('trim', explode(',', $trimmed)), fn ($v) => $v !== ''));
            if (empty($ports)) {
                throw new DisplayException('Please provide at least one valid port (1025-65535) or port range.');
            }
        }

        $beforeIds = $node->allocations()->pluck('id')->all();

        $this->handle($node, [
            'allocation_ip' => $targetIp,
            'allocation_alias' => $alias ? trim($alias) : null,
            'allocation_ports' => $ports,
        ]);

        $unassigned = $node->allocations()
            ->whereNull('server_id')
            ->orderBy('ip')
            ->orderBy('port')
            ->get(['id', 'ip', 'ip_alias', 'port']);

        $created = $unassigned->whereNotIn('id', $beforeIds)->values();

        return [
            'ip' => $targetIp,
            'created' => $created->map(fn ($a) => [
                'id' => $a->id,
                'ip' => $a->ip,
                'port' => $a->port,
                'text' => sprintf('%s:%s', $a->ip_alias ?: $a->ip, $a->port),
            ])->all(),
            'allocations' => $unassigned->map(fn ($a) => [
                'id' => $a->id,
                'ip' => $a->ip,
                'port' => $a->port,
                'text' => sprintf('%s:%s', $a->ip, $a->port),
            ])->all(),
            'ips' => $node->allocations()->select('ip')->distinct()->pluck('ip')->values()->all(),
            'next_port' => $this->suggestNextFreePort($node, $targetIp),
        ];
    }
}
