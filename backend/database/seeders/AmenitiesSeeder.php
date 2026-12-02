<?php

namespace Database\Seeders;

use App\Models\Amenity;
use Illuminate\Database\Seeder;

/**
 * Reference data: room amenities. `icon` is a stable key the frontend maps
 * to its icon set — never a raw component name.
 */
class AmenitiesSeeder extends Seeder
{
    public function run(): void
    {
        $amenities = [
            ['name' => 'Free Wi-Fi', 'icon' => 'wifi'],
            ['name' => 'Smart TV', 'icon' => 'tv'],
            ['name' => 'Air Conditioning', 'icon' => 'wind'],
            ['name' => 'Mini Bar', 'icon' => 'wine'],
            ['name' => 'Espresso Machine', 'icon' => 'coffee'],
            ['name' => 'In-room Safe', 'icon' => 'lock'],
            ['name' => 'Rain Shower', 'icon' => 'shower-head'],
            ['name' => 'Soaking Tub', 'icon' => 'bath'],
            ['name' => 'Bathrobes & Slippers', 'icon' => 'shirt'],
            ['name' => 'Work Desk', 'icon' => 'laptop'],
            ['name' => 'Private Balcony', 'icon' => 'sun'],
            ['name' => 'Panoramic City View', 'icon' => 'building'],
            ['name' => 'Kitchenette', 'icon' => 'chef-hat'],
            ['name' => 'Butler Service', 'icon' => 'bell'],
            ['name' => 'Daily Housekeeping', 'icon' => 'sparkles'],
        ];

        foreach ($amenities as $amenity) {
            Amenity::updateOrCreate(
                ['name' => $amenity['name']],
                ['icon' => $amenity['icon']],
            );
        }
    }
}
