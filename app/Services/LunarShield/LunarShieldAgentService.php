<?php

namespace Pterodactyl\Services\LunarShield;

use Illuminate\Support\Facades\Http;

class LunarShieldAgentService
{
    public function isConfigured(): bool
    {
        return !empty(config('services.lunar_shield.agent_url'))
            && !empty(config('services.lunar_shield.agent_secret'));
    }

    /**
     * Query the Mumbai in-agent /v1/health endpoint with HMAC-SHA256 auth.
     */
    public function health(): array
    {
        if (!$this->isConfigured()) {
            return [
                'configured' => false,
                'reachable' => false,
                'error' => 'LUNAR_SHIELD_AGENT_URL or LUNAR_SHIELD_AGENT_SECRET is not set in .env.',
                'data' => null,
            ];
        }

        return $this->signedRequest('GET', '/v1/health');
    }

    /**
     * Toggle fail-open mode on the Mumbai in-agent.
     */
    public function setFailOpen(bool $enabled): array
    {
        if (!$this->isConfigured()) {
            return [
                'configured' => false,
                'reachable' => false,
                'error' => 'LUNAR_SHIELD_AGENT_URL or LUNAR_SHIELD_AGENT_SECRET is not set in .env.',
                'data' => null,
            ];
        }

        return $this->signedRequest('POST', '/v1/failopen', ['enabled' => $enabled]);
    }

    /**
     * Generate architecture-compliant deployment configs and install commands
     * for Mumbai (XDP + in-agent + Velocity IN) and Singapore (Velocity SG + Auth Lobby).
     */
    public function generateDeploymentBundle(array $params): array
    {
        $interface = preg_replace('/[^a-zA-Z0-9._-]/', '', (string) ($params['interface'] ?? 'eth0')) ?: 'eth0';
        $gamePort = max(1, min(65535, (int) ($params['game_port'] ?? config('services.lunar_shield.game_port', 25565))));
        $mumbaiPublicIp = trim((string) ($params['mumbai_public_ip'] ?? config('services.lunar_shield.mumbai_ip', '148.113.5.98')));
        $sgPublicIp = trim((string) ($params['sg_public_ip'] ?? config('services.lunar_shield.sg_ip', '15.235.169.62')));
        $wgMumbaiIp = trim((string) ($params['wg_mumbai_ip'] ?? config('services.lunar_shield.wg_mumbai_ip', '10.88.0.2')));
        $wgSgIp = trim((string) ($params['wg_sg_ip'] ?? config('services.lunar_shield.wg_sg_ip', '10.88.0.1')));
        $bridgeIp = trim((string) ($params['pterodactyl_bridge_ip'] ?? '172.18.0.1'));
        $attachMode = in_array(($params['attach_mode'] ?? 'auto'), ['auto', 'drv', 'skb'], true)
            ? $params['attach_mode']
            : 'auto';

        $sharedSecret = !empty($params['generate_secret'])
            ? bin2hex(random_bytes(32))
            : '<GENERATE_WITH_openssl_rand_-hex_32>';

        $agentConfig = json_encode([
            'interface' => $interface,
            'xdp_object' => '/opt/lunar-shield/xdp_shield.o',
            'attach_mode' => $attachMode,
            'game_port' => $gamePort,
            'drop_udp_game' => false,
            'drop_ip_frags' => true,
            'max_syn_pps' => 40,
            'max_pkt_pps' => 2500,
            'global_syn_pps' => 2000,
            'control_listen_addr' => "{$wgMumbaiIp}:9443",
            'local_listen_addr' => "{$bridgeIp}:9444",
            'shared_secret' => $sharedSecret,
            'default_join_ttl_sec' => 45,
            'max_ttl_sec' => 300,
            'attack_drop_pps_alert' => 5000,
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

        $mumbaiInstall = implode("\n", [
            "# Run on Mumbai Proxmox VM ({$mumbaiPublicIp}) as root",
            "curl -fsSL https://terminal.lunarcloud.in/lunar-shield/lunar-shield-mumbai-xdp.tar.gz -o /tmp/lunar-shield-mumbai-xdp.tar.gz",
            "mkdir -p /opt/lunar-shield && tar -xzf /tmp/lunar-shield-mumbai-xdp.tar.gz -C /opt/lunar-shield",
            "cd /opt/lunar-shield && sudo bash deploy/install-in-vm.sh {$interface}",
            "",
            "# Restrict Docker bridge local_listen_addr strictly to pterodactyl0 + WireGuard wg0",
            "sudo iptables -I INPUT -i pterodactyl0 -p tcp --dport 9444 -j ACCEPT",
            "sudo iptables -A INPUT ! -i pterodactyl0 -p tcp --dport 9444 -j DROP",
            "sudo iptables -I INPUT -i wg0 -p tcp --dport 9443 -j ACCEPT",
            "sudo iptables -A INPUT ! -i wg0 -p tcp --dport 9443 -j DROP",
            "",
            "# Verify XDP driver mode + agent health",
            "journalctl -u lunar-shield-agent -n 30 --no-pager",
            "curl -s http://{$bridgeIp}:9444/v1/health | jq .",
        ]);

        $wgMumbai = implode("\n", [
            "# /etc/wireguard/wg0.conf on Mumbai ({$mumbaiPublicIp})",
            "[Interface]",
            "Address = {$wgMumbaiIp}/24",
            "ListenPort = 51820",
            "PrivateKey = <MUMBAI_WG_PRIVATE_KEY>",
            "",
            "[Peer]",
            "# Singapore Edge ({$sgPublicIp})",
            "PublicKey = <SG_WG_PUBLIC_KEY>",
            "AllowedIPs = {$wgSgIp}/32",
            "Endpoint = {$sgPublicIp}:51820",
            "PersistentKeepalive = 25",
        ]);

        $wgSg = implode("\n", [
            "# /etc/wireguard/wg0.conf on Singapore ({$sgPublicIp})",
            "[Interface]",
            "Address = {$wgSgIp}/24",
            "ListenPort = 51820",
            "PrivateKey = <SG_WG_PRIVATE_KEY>",
            "",
            "[Peer]",
            "# Mumbai XDP Node ({$mumbaiPublicIp})",
            "PublicKey = <MUMBAI_WG_PUBLIC_KEY>",
            "AllowedIPs = {$wgMumbaiIp}/32",
            "Endpoint = {$mumbaiPublicIp}:51820",
            "PersistentKeepalive = 25",
        ]);

        $eggSgEnv = implode("\n", [
            "# Egg 75: Lunar Shield SG Edge (Velocity 3.4) - Startup Variables",
            "IN_CONTROL_URL=http://{$wgMumbaiIp}:9443",
            "IN_TRANSFER_HOST={$mumbaiPublicIp}",
            "IN_TRANSFER_PORT={$gamePort}",
            "SHARED_SECRET={$sharedSecret}",
            "JOIN_TTL_SECONDS=45",
            "TRIGGER_MODE=PLUGIN_MESSAGE",
            "AUTH_LOBBY_SERVERS=auth",
            "TRANSFER_TARGET_SERVERS=survival,lobby",
            "BLOCK_CMDS_BEFORE_LOGIN=true",
        ]);

        $eggMumbaiEnv = implode("\n", [
            "# Egg 77: Lunar Shield Mumbai Proxy (Velocity 3.4) - Startup Variables",
            "LOCAL_AGENT_URL=http://{$bridgeIp}:9444",
            "PUBLIC_TRANSFER_HOST={$mumbaiPublicIp}",
            "PUBLIC_TRANSFER_PORT={$gamePort}",
            "SHARED_SECRET={$sharedSecret}",
            "KEEPALIVE_INTERVAL_SECONDS=15",
            "SESSION_TTL_SECONDS=60",
        ]);

        $panelEnv = implode("\n", [
            "# /var/www/pterodactyl/.env (Lunar-Panel XDP Telemetry)",
            "LUNAR_SHIELD_AGENT_URL=http://{$wgMumbaiIp}:9443",
            "LUNAR_SHIELD_AGENT_SECRET={$sharedSecret}",
            "LUNAR_SHIELD_MUMBAI_IP={$mumbaiPublicIp}",
            "LUNAR_SHIELD_SG_IP={$sgPublicIp}",
        ]);

        return [
            'agent_config_json' => $agentConfig,
            'mumbai_install_sh' => $mumbaiInstall,
            'wg_mumbai_conf' => $wgMumbai,
            'wg_sg_conf' => $wgSg,
            'egg_sg_env' => $eggSgEnv,
            'egg_mumbai_env' => $eggMumbaiEnv,
            'panel_env' => $panelEnv,
        ];
    }

    /**
     * Send an HMAC-SHA256 signed request matching in-agent/security.go.
     */
    protected function signedRequest(string $method, string $path, ?array $payload = null): array
    {
        $baseUrl = rtrim((string) config('services.lunar_shield.agent_url'), '/');
        $secret = (string) config('services.lunar_shield.agent_secret');

        $body = $payload !== null ? json_encode($payload, JSON_UNESCAPED_SLASHES) : '';
        $timestamp = (string) time();
        $nonce = bin2hex(random_bytes(16));
        $bodyHash = hash('sha256', $body);

        $canonical = implode("\n", [
            strtoupper($method),
            $path,
            $timestamp,
            $nonce,
            $bodyHash,
        ]);

        $signature = hash_hmac('sha256', $canonical, $secret);

        try {
            $request = Http::timeout(4)
                ->withHeaders([
                    'X-Lunar-Timestamp' => $timestamp,
                    'X-Lunar-Nonce' => $nonce,
                    'X-Lunar-Signature' => $signature,
                    'Accept' => 'application/json',
                ]);

            $response = strtoupper($method) === 'POST'
                ? $request->withBody($body, 'application/json')->post($baseUrl . $path)
                : $request->get($baseUrl . $path);

            $decoded = $response->json();

            if (!$response->successful()) {
                return [
                    'configured' => true,
                    'reachable' => true,
                    'error' => is_array($decoded) && isset($decoded['error'])
                        ? (string) $decoded['error']
                        : 'Agent returned HTTP ' . $response->status(),
                    'status_code' => $response->status(),
                    'data' => $decoded,
                ];
            }

            return [
                'configured' => true,
                'reachable' => true,
                'error' => null,
                'status_code' => $response->status(),
                'data' => $decoded,
            ];
        } catch (\Throwable $e) {
            return [
                'configured' => true,
                'reachable' => false,
                'error' => $e->getMessage(),
                'data' => null,
            ];
        }
    }
}
