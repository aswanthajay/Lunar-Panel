<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Nest;
use Pterodactyl\Services\Nests\NestCreationService;
use Pterodactyl\Services\Eggs\Sharing\EggImporterService;
use Pterodactyl\Services\Eggs\Sharing\EggUpdateImporterService;

class LunarShieldSeeder extends Seeder
{
    public const NEST_NAME = 'Lunar Shield';
    public const NEST_AUTHOR = 'lunarshield@lunarcloud.in';
    public const NEST_DESCRIPTION = 'Auth-gated Singapore -> Mumbai Minecraft Velocity transfer proxy with kernel eBPF/XDP DDoS protection.';

    public function __construct(
        private NestCreationService $nestCreationService,
        private EggImporterService $importerService,
        private EggUpdateImporterService $updateImporterService
    ) {
    }

    /**
     * Run the Lunar Shield nest & egg seeder idempotently.
     */
    public function run(): void
    {
        $nest = Nest::query()->where('name', self::NEST_NAME)->first();

        if (!$nest instanceof Nest) {
            $nest = $this->nestCreationService->handle([
                'name' => self::NEST_NAME,
                'description' => self::NEST_DESCRIPTION,
            ], self::NEST_AUTHOR);
            $this->command?->comment('Created Nest: ' . self::NEST_NAME);
        } else {
            $this->command?->info('Found existing Nest: ' . self::NEST_NAME . ' (id=' . $nest->id . ')');
        }

        $eggDir = database_path('Seeders/eggs/lunar-shield');
        if (!is_dir($eggDir)) {
            $this->command?->warn('Lunar Shield egg directory not found: ' . $eggDir);
            return;
        }

        $files = glob($eggDir . DIRECTORY_SEPARATOR . '*.json') ?: [];
        sort($files);

        foreach ($files as $path) {
            $decoded = json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
            $uploaded = new UploadedFile($path, basename($path), 'application/json', null, true);

            $egg = $nest->eggs()
                ->where('author', $decoded['author'])
                ->where('name', $decoded['name'])
                ->first();

            if ($egg instanceof Egg) {
                $this->updateImporterService->handle($egg, $uploaded);
                $this->command?->info('Updated Egg: ' . $decoded['name']);
            } else {
                $this->importerService->handle($uploaded, $nest->id);
                $this->command?->comment('Created Egg: ' . $decoded['name']);
            }
        }
    }
}
