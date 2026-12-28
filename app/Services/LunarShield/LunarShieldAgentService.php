<?php

namespace Pterodactyl\Services\LunarShield;

use Illuminate\Support\Str;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Contracts\Repository\SettingsRepositoryInterface;

class LunarShieldAgentService
{
    public const SETTINGS_PROFILES_KEY = 'lunar_shield::profiles';
    public const SETTINGS_ACTIVE_KEY = 'lunar_shield::active_profile_id';

    public function __construct(private SettingsRepositoryInterface $settings)
    {
    }

    /**
     * Return all saved Lunar Shield config profiles (auto-initializing a default
     * profile from config/services.php if none exist yet).
     */
    public function getProfiles(): array
    {
        $raw = $this->settings->get(self::SETTINGS_PROFILES_KEY);
        $profiles = [];

        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                $profiles = array_values(array_filter($decoded, fn ($p) => is_array($p) && !empty($p['id'])));
            }
        }

        if (empty($profiles)) {
            $profiles = [$this->defaultProfileFromConfig()];
            $this->saveProfiles($profiles, $profiles[0]['id']);
        }

        return $profiles;
    }

    public function getActiveProfileId(): string
    {
        $profiles = $this->getProfiles();
        $activeId = (string) $this->settings->get(self::SETTINGS_ACTIVE_KEY, '');

        foreach ($profiles as $profile) {
            if ($profile['id'] === $activeId) {
                return $activeId;
            }
        }

        return $profiles[0]['id'];
    }

    public function getProfile(?string $profileId = null): array
    {
        $profiles = $this->getProfiles();
        $targetId = $profileId ?: $this->getActiveProfileId();

        foreach ($profiles as $profile) {
            if ($profile['id'] === $targetId) {
                return $profile;
            }
        }

        return $profiles[0];
    }

    /**
     * Return profiles safe for browser rendering (never expose agent_secret).
     */
    public function getPublicProfiles(): array
    {
        return array_map(function (array $p) {
            $hasSecret = !empty($p['agent_secret']);
            unset($p['agent_secret']);
            $p['has_secret'] = $hasSecret;
            return $p;
        }, $this->getProfiles());
    }

    public function upsertProfile(array $input, bool $setActive = true): array
    {
        $profiles = $this->getProfiles();
        $id = trim((string) ($input['id'] ?? ''));
        if ($id === '') {
            $id = Str::slug((string) ($input['name'] ?? 'profile')) ?: 'profile';
            $existingIds = array_column($profiles, 'id');
            if (in_array($id, $existingIds, true)) {
                $id .= '-' . Str::lower(Str::random(4));
            }
        }

        $existing = null;
        foreach ($profiles as $p) {
            if ($p['id'] === $id) {
                $existing = $p;
                break;
            }
        }

        $secret = trim((string) ($input['agent_secret'] ?? ''));
        if ($secret === '' && $existing !== null) {
            $secret = (string) ($existing['agent_secret'] ?? '');
        }

        $profile = [
            'id' => $id,
            'name' => trim((string) ($input['name'] ?? 'Lunar Shield Cluster')),
            'agent_url' => rtrim(trim((string) ($input['agent_url'] ?? '')), '/'),
            'agent_secret' => $secret,
            'sg_node_id' => !empty($input['sg_node_id']) ? (int) $input['sg_node_id'] : null,
            'mumbai_node_id' => !empty($input['mumbai_node_id']) ? (int) $input['mumbai_node_id'] : null,
            'sg_public_ip' => trim((string) ($input['sg_public_ip'] ?? '')),
            'mumbai_public_ip' => trim((string) ($input['mumbai_public_ip'] ?? '')),
            'panel_ip' => trim((string) ($input['panel_ip'] ?? '')),
            'interface' => preg_replace('/[^a-zA-Z0-9._-]/', '', (string) ($input['interface'] ?? 'eth0')) ?: 'eth0',
            'game_port' => max(1, min(65535, (int) ($input['game_port'] ?? 25565))),
            'pterodactyl_bridge_ip' => trim((string) ($input['pterodactyl_bridge_ip'] ?? '172.18.0.1')),
            'attach_mode' => in_array(($input['attach_mode'] ?? 'auto'), ['auto', 'drv', 'skb'], true) ? $input['attach_mode'] : 'auto',
            'max_syn_pps' => max(1, (int) ($input['max_syn_pps'] ?? 40)),
            'max_pkt_pps' => max(10, (int) ($input['max_pkt_pps'] ?? 2500)),
            'global_syn_pps' => max(10, (int) ($input['global_syn_pps'] ?? 2000)),
            'default_join_ttl_sec' => max(5, (int) ($input['default_join_ttl_sec'] ?? 45)),
            'max_ttl_sec' => max(30, (int) ($input['max_ttl_sec'] ?? 300)),
            'attack_drop_pps_alert' => max(100, (int) ($input['attack_drop_pps_alert'] ?? 5000)),
            'drop_ip_frags' => (bool) ($input['drop_ip_frags'] ?? true),
            'drop_udp_game' => (bool) ($input['drop_udp_game'] ?? false),
        ];

        $replaced = false;
        foreach ($profiles as $idx => $p) {
            if ($p['id'] === $id) {
                $profiles[$idx] = $profile;
                $replaced = true;
                break;
            }
        }
        if (!$replaced) {
            $profiles[] = $profile;
        }

        $activeId = $setActive ? $id : $this->getActiveProfileId();
        $this->saveProfiles($profiles, $activeId);

        return $profile;
    }

    public function setActiveProfile(string $profileId): bool
    {
        foreach ($this->getProfiles() as $p) {
            if ($p['id'] === $profileId) {
                $this->settings->set(self::SETTINGS_ACTIVE_KEY, $profileId);
                return true;
            }
        }
        return false;
    }

    public function deleteProfile(string $profileId): bool
    {
        $profiles = $this->getProfiles();
        if (count($profiles) <= 1) {
            return false;
        }

        $remaining = array_values(array_filter($profiles, fn ($p) => $p['id'] !== $profileId));
        if (count($remaining) === count($profiles)) {
            return false;
        }

        $activeId = $this->getActiveProfileId();
        if ($activeId === $profileId) {
            $activeId = $remaining[0]['id'];
        }

        $this->saveProfiles($remaining, $activeId);
        return true;
    }

    public function isConfigured(?string $profileId = null): bool
    {
        $profile = $this->getProfile($profileId);
        return !empty($profile['agent_url']) && !empty($profile['agent_secret']);
    }

    /**
     * Query the XDP in-agent /v1/health endpoint with HMAC-SHA256 auth.
     */
    public function health(?string $profileId = null): array
    {
        $profile = $this->getProfile($profileId);
        if (empty($profile['agent_url']) || empty($profile['agent_secret'])) {
            return [
                'configured' => false,
                'reachable' => false,
                'profile_id' => $profile['id'],
                'profile_name' => $profile['name'],
                'error' => 'Agent URL or Shared Secret is not set for profile "' . $profile['name'] . '". Configure it in the Config Profiles tab.',
                'data' => null,
            ];
        }

        return $this->signedRequest($profile, 'GET', '/v1/health');
    }

    /**
     * Toggle fail-open mode on the XDP in-agent.
     */
    public function setFailOpen(bool $enabled, ?string $profileId = null): array
    {
        $profile = $this->getProfile($profileId);
        if (empty($profile['agent_url']) || empty($profile['agent_secret'])) {
            return [
                'configured' => false,
                'reachable' => false,
                'profile_id' => $profile['id'],
                'profile_name' => $profile['name'],
                'error' => 'Agent URL or Shared Secret is not set for profile "' . $profile['name'] . '".',
                'data' => null,
            ];
        }

        return $this->signedRequest($profile, 'POST', '/v1/failopen', ['enabled' => $enabled]);
    }

    /**
     * Generate architecture-compliant API-only deployment configs and install commands
     * from dynamic profile / form parameters.
     */
    public function generateDeploymentBundle(array $params): array
    {
        $profile = $this->getProfile($params['profile_id'] ?? null);

        $interface = preg_replace('/[^a-zA-Z0-9._-]/', '', (string) ($params['interface'] ?? $profile['interface'] ?? 'eth0')) ?: 'eth0';
        $gamePort = max(1, min(65535, (int) ($params['game_port'] ?? $profile['game_port'] ?? 25565)));
        $mumbaiPublicIp = trim((string) ($params['mumbai_public_ip'] ?? $profile['mumbai_public_ip'] ?? ''));
        $sgPublicIp = trim((string) ($params['sg_public_ip'] ?? $profile['sg_public_ip'] ?? ''));
        $panelIp = trim((string) ($params['panel_ip'] ?? $profile['panel_ip'] ?? ''));
        $bridgeIp = trim((string) ($params['pterodactyl_bridge_ip'] ?? $profile['pterodactyl_bridge_ip'] ?? '172.18.0.1'));
        $attachMode = in_array(($params['attach_mode'] ?? $profile['attach_mode'] ?? 'auto'), ['auto', 'drv', 'skb'], true)
            ? ($params['attach_mode'] ?? $profile['attach_mode'])
            : 'auto';

        $sharedSecret = !empty($params['generate_secret'])
            ? bin2hex(random_bytes(32))
            : (!empty($profile['agent_secret']) ? $profile['agent_secret'] : '<GENERATE_WITH_openssl_rand_-hex_32>');

        $agentConfig = json_encode([
            'interface' => $interface,
            'xdp_object' => '/opt/lunar-shield/xdp_shield.o',
            'attach_mode' => $attachMode,
            'game_port' => $gamePort,
            'drop_udp_game' => (bool) ($params['drop_udp_game'] ?? $profile['drop_udp_game'] ?? false),
            'drop_ip_frags' => (bool) ($params['drop_ip_frags'] ?? $profile['drop_ip_frags'] ?? true),
            'max_syn_pps' => (int) ($params['max_syn_pps'] ?? $profile['max_syn_pps'] ?? 40),
            'max_pkt_pps' => (int) ($params['max_pkt_pps'] ?? $profile['max_pkt_pps'] ?? 2500),
            'global_syn_pps' => (int) ($params['global_syn_pps'] ?? $profile['global_syn_pps'] ?? 2000),
            'control_listen_addr' => '0.0.0.0:9443',
            'local_listen_addr' => "{$bridgeIp}:9444",
            'shared_secret' => $sharedSecret,
            'default_join_ttl_sec' => (int) ($params['default_join_ttl_sec'] ?? $profile['default_join_ttl_sec'] ?? 45),
            'max_ttl_sec' => (int) ($params['max_ttl_sec'] ?? $profile['max_ttl_sec'] ?? 300),
            'attack_drop_pps_alert' => (int) ($params['attack_drop_pps_alert'] ?? $profile['attack_drop_pps_alert'] ?? 5000),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

        $mumbaiInstall = implode("\n", [
            "# Run on Protected XDP Node ({$mumbaiPublicIp}) as root",
            "curl -fsSL https://terminal.lunarcloud.in/lunar-shield/lunar-shield-mumbai-xdp.tar.gz -o /tmp/lunar-shield-mumbai-xdp.tar.gz",
            "mkdir -p /opt/lunar-shield && tar -xzf /tmp/lunar-shield-mumbai-xdp.tar.gz -C /opt/lunar-shield",
            "cd /opt/lunar-shield && sudo bash deploy/install-in-vm.sh {$interface}",
            "",
            "# Restrict local_listen_addr (9444) to pterodactyl0 and HMAC API (9443) strictly to Edge + Panel",
            "sudo iptables -I INPUT -i pterodactyl0 -p tcp --dport 9444 -j ACCEPT",
            "sudo iptables -A INPUT ! -i pterodactyl0 -p tcp --dport 9444 -j DROP",
            "sudo iptables -I INPUT -s {$sgPublicIp} -p tcp --dport 9443 -j ACCEPT",
            "sudo iptables -I INPUT -s {$panelIp} -p tcp --dport 9443 -j ACCEPT",
            "sudo iptables -A INPUT -p tcp --dport 9443 -j DROP",
            "",
            "# Verify XDP driver mode + agent health",
            "journalctl -u lunar-shield-agent -n 30 --no-pager",
            "curl -s http://{$bridgeIp}:9444/v1/health | jq .",
        ]);

        $eggSgEnv = implode("\n", [
            "# Egg: Lunar Shield SG Edge (Velocity 3.4) - Startup Variables",
            "IN_CONTROL_URL=http://{$mumbaiPublicIp}:9443",
            "IN_TRANSFER_HOST={$mumbaiPublicIp}",
            "IN_TRANSFER_PORT={$gamePort}",
            "SHARED_SECRET={$sharedSecret}",
            "JOIN_TTL_SECONDS=" . (int) ($params['default_join_ttl_sec'] ?? $profile['default_join_ttl_sec'] ?? 45),
            "TRIGGER_MODE=PLUGIN_MESSAGE",
            "AUTH_LOBBY_SERVERS=auth",
            "TRANSFER_TARGET_SERVERS=survival,lobby",
            "BLOCK_CMDS_BEFORE_LOGIN=true",
        ]);

        $eggMumbaiEnv = implode("\n", [
            "# Egg: Lunar Shield Mumbai Proxy (Velocity 3.4) - Startup Variables",
            "LOCAL_AGENT_URL=http://{$bridgeIp}:9444",
            "PUBLIC_TRANSFER_HOST={$mumbaiPublicIp}",
            "PUBLIC_TRANSFER_PORT={$gamePort}",
            "SHARED_SECRET={$sharedSecret}",
            "KEEPALIVE_INTERVAL_SECONDS=15",
            "SESSION_TTL_SECONDS=60",
        ]);

        $panelEnv = implode("\n", [
            "# Optional fallback in /var/www/pterodactyl/.env (Admin Config Profiles take priority)",
            "LUNAR_SHIELD_AGENT_URL=http://{$mumbaiPublicIp}:9443",
            "LUNAR_SHIELD_AGENT_SECRET={$sharedSecret}",
            "LUNAR_SHIELD_MUMBAI_IP={$mumbaiPublicIp}",
            "LUNAR_SHIELD_SG_IP={$sgPublicIp}",
            "LUNAR_SHIELD_PANEL_IP={$panelIp}",
        ]);

        return [
            'agent_config_json' => $agentConfig,
            'mumbai_install_sh' => $mumbaiInstall,
            'egg_sg_env' => $eggSgEnv,
            'egg_mumbai_env' => $eggMumbaiEnv,
            'panel_env' => $panelEnv,
        ];
    }

    /**
     * Create a single-use, 15-minute bootstrap token for one-click Mumbai/XDP host setup.
     */
    public function createInstallerToken(?string $profileId = null): array
    {
        $profile = $this->getProfile($profileId);

        if (empty($profile['agent_secret'])) {
            $profile['agent_secret'] = bin2hex(random_bytes(32));
            $profile = $this->upsertProfile($profile, false);
        }

        $token = bin2hex(random_bytes(32));
        Cache::put('lunar_shield_install:' . $token, [
            'profile_id' => $profile['id'],
        ], now()->addMinutes(15));

        return [
            'token' => $token,
            'profile_id' => $profile['id'],
            'profile_name' => $profile['name'],
            'expires_in' => 900,
        ];
    }

    /**
     * Consume a one-time installer token and render the complete bash setup script.
     */
    public function consumeInstallerScript(string $token): ?string
    {
        if (!ctype_xdigit($token) || strlen($token) !== 64) {
            return null;
        }

        $payload = Cache::pull('lunar_shield_install:' . $token);
        if (!is_array($payload) || empty($payload['profile_id'])) {
            return null;
        }

        $profile = $this->getProfile((string) $payload['profile_id']);
        $interface = preg_replace('/[^a-zA-Z0-9._-]/', '', (string) ($profile['interface'] ?? 'eth0')) ?: 'eth0';
        $bridgeIp = trim((string) ($profile['pterodactyl_bridge_ip'] ?? '172.18.0.1'));
        $sgIp = trim((string) ($profile['sg_public_ip'] ?? ''));
        $panelIp = trim((string) ($profile['panel_ip'] ?? ''));

        $configJson = json_encode([
            'interface' => $interface,
            'xdp_object' => '/opt/lunar-shield/xdp_shield.o',
            'attach_mode' => $profile['attach_mode'] ?? 'auto',
            'game_port' => (int) ($profile['game_port'] ?? 25565),
            'drop_udp_game' => (bool) ($profile['drop_udp_game'] ?? false),
            'drop_ip_frags' => (bool) ($profile['drop_ip_frags'] ?? true),
            'max_syn_pps' => (int) ($profile['max_syn_pps'] ?? 40),
            'max_pkt_pps' => (int) ($profile['max_pkt_pps'] ?? 2500),
            'global_syn_pps' => (int) ($profile['global_syn_pps'] ?? 2000),
            'control_listen_addr' => '0.0.0.0:9443',
            'local_listen_addr' => "{$bridgeIp}:9444",
            'shared_secret' => (string) ($profile['agent_secret'] ?? ''),
            'default_join_ttl_sec' => (int) ($profile['default_join_ttl_sec'] ?? 45),
            'max_ttl_sec' => (int) ($profile['max_ttl_sec'] ?? 300),
            'attack_drop_pps_alert' => (int) ($profile['attack_drop_pps_alert'] ?? 5000),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

        $panelUrl = rtrim((string) config('app.url', 'https://terminal.lunarcloud.in'), '/');

        $iptablesLines = [
            "iptables -C INPUT -i pterodactyl0 -p tcp --dport 9444 -j ACCEPT 2>/dev/null || iptables -I INPUT -i pterodactyl0 -p tcp --dport 9444 -j ACCEPT",
            "iptables -C INPUT ! -i pterodactyl0 -p tcp --dport 9444 -j DROP 2>/dev/null || iptables -A INPUT ! -i pterodactyl0 -p tcp --dport 9444 -j DROP",
        ];
        if (filter_var($sgIp, FILTER_VALIDATE_IP)) {
            $iptablesLines[] = "iptables -C INPUT -s {$sgIp} -p tcp --dport 9443 -j ACCEPT 2>/dev/null || iptables -I INPUT -s {$sgIp} -p tcp --dport 9443 -j ACCEPT";
        }
        if (filter_var($panelIp, FILTER_VALIDATE_IP)) {
            $iptablesLines[] = "iptables -C INPUT -s {$panelIp} -p tcp --dport 9443 -j ACCEPT 2>/dev/null || iptables -I INPUT -s {$panelIp} -p tcp --dport 9443 -j ACCEPT";
        }
        $iptablesLines[] = "iptables -C INPUT -p tcp --dport 9443 -j DROP 2>/dev/null || iptables -A INPUT -p tcp --dport 9443 -j DROP";

        $iptablesBlock = implode("\n", $iptablesLines);

        return <<<BASH
#!/usr/bin/env bash
set -euo pipefail

if [ "\$(id -u)" -ne 0 ]; then
  echo "ERROR: Please run as root (sudo bash)." >&2
  exit 1
fi

echo "[Lunar Shield] Installing XDP + in-agent for profile: {$profile['name']} (iface={$interface})"
curl -fsSL "{$panelUrl}/lunar-shield/lunar-shield-mumbai-xdp.tar.gz" -o /tmp/lunar-shield-mumbai-xdp.tar.gz
mkdir -p /opt/lunar-shield /etc/lunar-shield
tar -xzf /tmp/lunar-shield-mumbai-xdp.tar.gz -C /opt/lunar-shield
rm -f /tmp/lunar-shield-mumbai-xdp.tar.gz

cd /opt/lunar-shield
bash deploy/install-in-vm.sh "{$interface}"

cat > /etc/lunar-shield/config.json <<'LUNAR_CFG'
{$configJson}
LUNAR_CFG
chmod 600 /etc/lunar-shield/config.json

{$iptablesBlock}

systemctl restart lunar-shield-agent
sleep 2
echo "[Lunar Shield] Service status:"
journalctl -u lunar-shield-agent -n 15 --no-pager || true
echo "[Lunar Shield] Local health:"
curl -fsS "http://{$bridgeIp}:9444/v1/health" || true
echo ""
echo "[Lunar Shield] Done! XDP protection is active."
BASH;
    }

    protected function defaultProfileFromConfig(): array
    {
        return [
            'id' => 'default',
            'name' => 'Default Lunar Shield Cluster',
            'agent_url' => rtrim((string) config('services.lunar_shield.agent_url', ''), '/'),
            'agent_secret' => (string) config('services.lunar_shield.agent_secret', ''),
            'sg_node_id' => null,
            'mumbai_node_id' => null,
            'sg_public_ip' => (string) config('services.lunar_shield.sg_ip', ''),
            'mumbai_public_ip' => (string) config('services.lunar_shield.mumbai_ip', ''),
            'panel_ip' => (string) config('services.lunar_shield.panel_ip', ''),
            'interface' => 'eth0',
            'game_port' => (int) config('services.lunar_shield.game_port', 25565),
            'pterodactyl_bridge_ip' => '172.18.0.1',
            'attach_mode' => 'auto',
            'max_syn_pps' => 40,
            'max_pkt_pps' => 2500,
            'global_syn_pps' => 2000,
            'default_join_ttl_sec' => 45,
            'max_ttl_sec' => 300,
            'attack_drop_pps_alert' => 5000,
            'drop_ip_frags' => true,
            'drop_udp_game' => false,
        ];
    }

    protected function saveProfiles(array $profiles, string $activeId): void
    {
        $this->settings->set(self::SETTINGS_PROFILES_KEY, json_encode(array_values($profiles), JSON_UNESCAPED_SLASHES));
        $this->settings->set(self::SETTINGS_ACTIVE_KEY, $activeId);
    }

    /**
     * Send an HMAC-SHA256 signed request matching in-agent/security.go.
     */
    protected function signedRequest(array $profile, string $method, string $path, ?array $payload = null): array
    {
        $baseUrl = rtrim((string) ($profile['agent_url'] ?? ''), '/');
        $secret = (string) ($profile['agent_secret'] ?? '');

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
                    'profile_id' => $profile['id'],
                    'profile_name' => $profile['name'],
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
                'profile_id' => $profile['id'],
                'profile_name' => $profile['name'],
                'error' => null,
                'status_code' => $response->status(),
                'data' => $decoded,
            ];
        } catch (\Throwable $e) {
            return [
                'configured' => true,
                'reachable' => false,
                'profile_id' => $profile['id'],
                'profile_name' => $profile['name'],
                'error' => $e->getMessage(),
                'data' => null,
            ];
        }
    }
}
