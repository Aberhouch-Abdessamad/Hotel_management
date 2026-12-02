<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Ordered module seeders. Each phase appends its own seeder here.
     */
    public function run(): void
    {
        $this->call([
            RolesAndPermissionsSeeder::class,
            UsersSeeder::class,
            AmenitiesSeeder::class,
            RoomTypesSeeder::class,
            RoomsSeeder::class,
            GuestsSeeder::class,
            CatalogueSeeder::class,
            OperationsSeeder::class,
        ]);
    }
}
