<?php

use Illuminate\Support\Facades\Schema;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'discord_id')) {
                $table->string('discord_id', 32)->nullable()->unique()->after('external_id');
            }
            if (!Schema::hasColumn('users', 'discord_username')) {
                $table->string('discord_username', 64)->nullable()->after('discord_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'discord_username')) {
                $table->dropColumn('discord_username');
            }
            if (Schema::hasColumn('users', 'discord_id')) {
                $table->dropUnique(['discord_id']);
                $table->dropColumn('discord_id');
            }
        });
    }
};
