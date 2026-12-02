<?php

namespace Database\Seeders;

use App\Models\Amenity;
use App\Models\RoomType;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * The property's six room categories, priced for a boutique luxury hotel.
 * Amenities are synced by name so re-running the seeder cannot duplicate
 * pivot rows.
 */
class RoomTypesSeeder extends Seeder
{
    public function run(): void
    {
        $types = [
            [
                'name' => 'Standard Queen',
                'description' => 'A calm, efficiently designed room with a queen bed, rainfall shower and garden views — the honest baseline of the house.',
                'base_occupancy' => 2,
                'max_occupancy' => 2,
                'base_price' => 145,
                'size_sqm' => 24,
                'bed_configuration' => '1 Queen Bed',
                'color_hex' => '#7f8fa6',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Rain Shower', 'In-room Safe', 'Daily Housekeeping'],
            ],
            [
                'name' => 'Twin Deluxe',
                'description' => 'Two plush single beds in a generous layout — built for friends travelling together or colleagues who value their space.',
                'base_occupancy' => 2,
                'max_occupancy' => 2,
                'base_price' => 175,
                'size_sqm' => 28,
                'bed_configuration' => '2 Single Beds',
                'color_hex' => '#7c9473',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Rain Shower', 'In-room Safe', 'Espresso Machine', 'Daily Housekeeping'],
            ],
            [
                'name' => 'Deluxe King',
                'description' => 'Our signature room: a king bed dressed in Egyptian cotton, a marble rain shower and skyline views through floor-to-ceiling glass.',
                'base_occupancy' => 2,
                'max_occupancy' => 3,
                'base_price' => 215,
                'size_sqm' => 34,
                'bed_configuration' => '1 King Bed + Sofa Bed',
                'color_hex' => '#c8a24b',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Mini Bar', 'Espresso Machine', 'In-room Safe', 'Rain Shower', 'Bathrobes & Slippers', 'Work Desk', 'Daily Housekeeping'],
            ],
            [
                'name' => 'Executive Suite',
                'description' => 'A separate lounge, a private balcony over the city and a soaking tub — designed for guests who work and entertain in equal measure.',
                'base_occupancy' => 2,
                'max_occupancy' => 4,
                'base_price' => 340,
                'size_sqm' => 52,
                'bed_configuration' => '1 King Bed + Sofa Bed',
                'color_hex' => '#a2798f',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Mini Bar', 'Espresso Machine', 'In-room Safe', 'Soaking Tub', 'Bathrobes & Slippers', 'Work Desk', 'Private Balcony', 'Panoramic City View', 'Daily Housekeeping'],
            ],
            [
                'name' => 'Family Suite',
                'description' => 'Two connecting bedrooms, a kitchenette and a dining nook — a proper home for families staying longer than a weekend.',
                'base_occupancy' => 4,
                'max_occupancy' => 6,
                'base_price' => 425,
                'size_sqm' => 65,
                'bed_configuration' => '1 King Bed + 2 Single Beds',
                'color_hex' => '#d08c60',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Kitchenette', 'In-room Safe', 'Soaking Tub', 'Bathrobes & Slippers', 'Daily Housekeeping'],
            ],
            [
                'name' => 'Penthouse Suite',
                'description' => 'The top of the house: 120 sqm of terrace, butler service on call, and the best sunset view in the city.',
                'base_occupancy' => 2,
                'max_occupancy' => 4,
                'base_price' => 780,
                'size_sqm' => 120,
                'bed_configuration' => '1 Emperor Bed + Sofa Bed',
                'color_hex' => '#9b5e5e',
                'amenities' => ['Free Wi-Fi', 'Smart TV', 'Air Conditioning', 'Mini Bar', 'Espresso Machine', 'In-room Safe', 'Soaking Tub', 'Bathrobes & Slippers', 'Private Balcony', 'Panoramic City View', 'Butler Service', 'Daily Housekeeping'],
            ],
        ];

        foreach ($types as $type) {
            $roomType = RoomType::updateOrCreate(
                ['slug' => Str::slug($type['name'])],
                [
                    'name' => $type['name'],
                    'description' => $type['description'],
                    'base_occupancy' => $type['base_occupancy'],
                    'max_occupancy' => $type['max_occupancy'],
                    'base_price' => $type['base_price'],
                    'size_sqm' => $type['size_sqm'],
                    'bed_configuration' => $type['bed_configuration'],
                    'color_hex' => $type['color_hex'],
                    'is_active' => true,
                ],
            );

            $roomType->amenities()->sync(
                Amenity::whereIn('name', $type['amenities'])->pluck('id')->all()
            );
        }
    }
}
