<?php

namespace Pterodactyl\Services\Marionette;

class LogSanitizerService
{
    public const MAX_BYTES = 524288; // 512 KB

    /**
     * Strip ANSI escape codes and redact obvious secrets from text.
     */
    public function redact(string $text): string
    {
        // Strip ANSI escape sequences
        $clean = preg_replace('/\x1b\[[0-9;]*[a-zA-Z]/', '', $text) ?? $text;

        $patterns = [
            // Pterodactyl / Lunar API keys
            '/\b(ptla|ptlc|ptlr)_[A-Za-z0-9]{16,}\b/' => '$1_[REDACTED]',
            // Authorization Bearer headers
            '/(Authorization\s*:\s*Bearer\s+)[^\s\'"]+/i' => '$1[REDACTED]',
            '/\b(Bearer\s+)[A-Za-z0-9\-._~+\/]+=*\b/i' => '$1[REDACTED]',
            // Discord bot tokens (3-part base64 JWT-like format)
            '/\b[MN][A-Za-z\d]{22,28}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{25,}\b/' => '[REDACTED_DISCORD_TOKEN]',
            '/\b(Bot\s+)[A-Za-z0-9._-]{20,}\b/' => '$1[REDACTED]',
            // Discord / Slack webhook URLs
            '#https://(?:canary\.|ptb\.)?discord(?:app)?\.com/api/webhooks/\d+/[^\s\'"]+#i' => '[REDACTED_WEBHOOK_URL]',
            '#https://hooks\.slack\.com/services/[^\s\'"]+#i' => '[REDACTED_WEBHOOK_URL]',
            // Common secret environment variables / key=value pairs
            '/(\b(?:DB_PASSWORD|DATABASE_PASSWORD|MYSQL_PASSWORD|REDIS_PASSWORD|APP_KEY|API_KEY|API_SECRET|SECRET_KEY|BOT_TOKEN|DISCORD_TOKEN|DISCORD_CLIENT_SECRET|MARIONETTE_WEBHOOK_SECRET|MARIONETTE_WEBHOOK_URL|AWS_SECRET_ACCESS_KEY|PRIVATE_KEY|JWT_SECRET|SESSION_SECRET|PASSWORD|PASSWD|TOKEN)\b\s*[:=]\s*)(["\']?)[^\s"\'\r\n]+(\2)/i' => '$1$2[REDACTED]$3',
            // Inline database URLs with credentials (mysql://user:pass@host, postgres://user:pass@host, redis://:pass@host)
            '#((?:mysql|postgres|postgresql|mongodb(?:\+srv)?|redis|rediss)://[^:\s/]*:)[^@\s]+(@)#i' => '$1[REDACTED]$2',
        ];

        return preg_replace(array_keys($patterns), array_values($patterns), $clean) ?? $clean;
    }

    /**
     * Tail to the last $maxLines lines, redact secrets, and enforce the 512 KB cap.
     *
     * @param string|string[] $rawLines
     * @return array{output: string, lines: int, truncated: bool}
     */
    public function formatTail(string|array $rawLines, int $maxLines): array
    {
        if (is_string($rawLines)) {
            $linesArray = preg_split("/\r\n|\n|\r/", rtrim($rawLines, "\r\n")) ?: [];
        } else {
            $linesArray = [];
            foreach ($rawLines as $item) {
                if (is_string($item)) {
                    $split = preg_split("/\r\n|\n|\r/", rtrim($item, "\r\n")) ?: [];
                    array_push($linesArray, ...$split);
                }
            }
        }

        $sliced = array_slice($linesArray, -$maxLines);
        $joined = $this->redact(implode("\n", $sliced));

        $truncated = false;
        if (strlen($joined) > self::MAX_BYTES) {
            $joined = substr($joined, -self::MAX_BYTES);
            // Drop partial first line after byte slicing
            $firstNewline = strpos($joined, "\n");
            if ($firstNewline !== false) {
                $joined = substr($joined, $firstNewline + 1);
            }
            $truncated = true;
        }

        $lineCount = $joined === '' ? 0 : (substr_count($joined, "\n") + 1);

        return [
            'output' => $joined,
            'lines' => $lineCount,
            'truncated' => $truncated,
        ];
    }

    /**
     * Extract up to $limit recent error/exception/crash lines from redacted output.
     *
     * @return string[]
     */
    public function extractRecentErrors(string $redactedOutput, int $limit = 5): array
    {
        if (trim($redactedOutput) === '') {
            return [];
        }

        $lines = preg_split("/\r\n|\n|\r/", $redactedOutput) ?: [];
        $matched = [];
        foreach (array_reverse($lines) as $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }
            if (preg_match('/\b(?:error|exception|fatal|severe|critical|crash|panic|oom|killed|segmentation fault|eaddrinuse|syntaxerror|typeerror|referenceerror|modulenotfounderror|importerror|traceback)\b|^\s*at\s+[\w\W]+:\d+:\d+|caused by:|exit code\s+[1-9]/i', $trimmed)) {
                $matched[] = mb_substr($trimmed, 0, 500);
                if (count($matched) >= $limit) {
                    break;
                }
            }
        }

        return array_reverse($matched);
    }
}
