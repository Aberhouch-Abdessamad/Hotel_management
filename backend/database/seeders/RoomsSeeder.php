<?php

namespace Database\Seeders;

use App\Models\Room;
use App\Models\RoomType;
use App\Support\RoomStatus;
use Illuminate\Database\Seeder;

/**
 * Physical inventory: 39 rooms over five floors with an honest starting
 * state — most rooms ready to sell, a few mid-turnover or down for repair.
 * Occupied states are never seeded here; they belong to real reservations.
 */
class RoomsSeeder extends Seeder
{
    public function run(): void
    {
        $byName = RoomType::query()->pluck('id', 'name');

        $layout = [
            // floor => [number => type]
            1 => ['101' => 'Standard Queen', '102' => 'Standard Queen', '103' => 'Standard Queen', '104' => 'Standard Queen', '105' => 'Standard Queen', '106' => 'Standard Queen', '107' => 'Standard Queen', '108' => 'Standard Queen', '109' => 'Twin Deluxe', '110' => 'Twin Deluxe'],
            2 => ['201' => 'Deluxe King', '202' => 'Deluxe King', '203' => 'Deluxe King', '204' => 'Deluxe King', '205' => 'Deluxe King', '206' => 'Deluxe King', '207' => 'Deluxe King', '208' => 'Deluxe King', '209' => 'Twin Deluxe', '210' => 'Twin Deluxe'],
            3 => ['301' => 'Deluxe King', '302' => 'Deluxe King', '303' => 'Deluxe King', '304' => 'Deluxe King', '305' => 'Deluxe King', '306' => 'Deluxe King', '307' => 'Executive Suite', '308' => 'Executive Suite', '309' => 'Executive Suite', '310' => 'Executive Suite'],
            4 => ['401' => 'Executive Suite', '402' => 'Executive Suite', '403' => 'Executive Suite', '404' => 'Executive Suite', '405' => 'Family Suite', '406' => 'Family Suite', '407' => 'Family Suite', '408' => 'Family Suite'],
            5 => ['501' => 'Penthouse Suite'],
        ];

        // A handful of rooms start outside "available" so the board looks
        // like a hotel mid-morning, not an empty shell.
        $initialStatuses = [
            '103' => ['status' => RoomStatus::CLEANING, 'note' => 'Post check-out turnover'],
            '207' => ['status' => RoomStatus::NEEDS_CLEANING, 'note' => 'Departed late last night'],
            '309' => ['status' => RoomStatus::MAINTENANCE, 'note' => 'AC compressor replacement — estimate 2 days'],
            '406' => ['status' => RoomStatus::CLEANING, 'note' => 'Deep clean before weekend arrivals'],
            '110' => ['status' => RoomStatus::MAINTENANCE, 'note' => 'Bathroom regrouting'],
        ];

        foreach ($layout as $floor => $rooms) {
            foreach ($rooms as $number => $typeName) {
                $status = $initialStatuses[$number]['status'] ?? RoomStatus::AVAILABLE;
                $note = $initialStatuses[$number]['note'] ?? null;

                Room::updateOrCreate(
                    ['number' => $number],
                    [
                        'room_type_id' => $byName[$typeName],
                        'floor' => $floor,
                        'status' => $status,
                        'status_note' => $note,
                        'is_active' => true,
                        'status_changed_at' => $status === RoomStatus::AVAILABLE ? null : now(),
                        'last_cleaned_at' => in_array($status, [RoomStatus::AVAILABLE, RoomStatus::CLEANING]) ? now()->subHours(rand(4, 30)) : null,
                    ],
                );
            }
        }
    }
}
