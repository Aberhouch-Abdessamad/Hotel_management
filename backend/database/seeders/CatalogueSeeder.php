<?php

namespace Database\Seeders;

use App\Models\Discount;
use App\Models\PricingRule;
use App\Models\RoomType;
use App\Models\Service;
use App\Support\HotelSettings;
use Illuminate\Database\Seeder;

/**
 * Commercial configuration: property settings, the services menu,
 * pricing rules and discount codes. Idempotent.
 */
class CatalogueSeeder extends Seeder
{
    public function run(): void
    {
        HotelSettings::set([
            'hotel_name' => 'LUXORA Grand',
            'currency' => 'USD',
            'tax_rate' => 10,
            'deposit_percent' => 30,
            'invoice_due_days' => 14,
            'check_in_time' => '15:00',
            'check_out_time' => '11:00',
            'require_inspection' => true,
            'no_show_grace_days' => 1,
        ]);

        $services = [
            ['Breakfast buffet', 'restaurant', 28, 'guest', 'Full buffet in the Atrium, 06:30–10:30.'],
            ['Chef\'s tasting dinner', 'restaurant', 95, 'guest', 'Seven-course seasonal menu at Ember.'],
            ['Bar tab', 'restaurant', 1, 'unit', 'Charged at the posted amount.'],
            ['In-room breakfast', 'room_service', 34, 'tray', 'Continental or à la carte, delivered 06:30–11:00.'],
            ['Club sandwich & fries', 'room_service', 22, 'item', null],
            ['Champagne on ice', 'room_service', 120, 'bottle', 'Moët & Chandon Impérial, 75cl.'],
            ['Late-night snack platter', 'room_service', 26, 'item', null],
            ['Press & fold (per item)', 'laundry', 6, 'item', 'Returned the same evening when collected by 10:00.'],
            ['Dry cleaning (suit)', 'laundry', 24, 'item', null],
            ['Express laundry bag', 'laundry', 38, 'bag', 'Up to 5 kg, returned within 4 hours.'],
            ['Signature massage (60 min)', 'spa', 140, 'session', null],
            ['Facial treatment (45 min)', 'spa', 110, 'session', null],
            ['Thermal suite day pass', 'spa', 45, 'guest', null],
            ['Airport transfer (sedan)', 'transportation', 85, 'trip', 'Meet & greet at arrivals hall.'],
            ['City chauffeur (hourly)', 'transportation', 70, 'hour', null],
            ['Late check-out (until 15:00)', 'other', 60, 'stay', 'Subject to availability.'],
            ['Extra bed', 'other', 45, 'night', null],
            ['Pet stay fee', 'other', 35, 'night', null],
        ];
        foreach ($services as [$name, $category, $price, $unit, $description]) {
            Service::updateOrCreate(['name' => $name, 'category' => $category], [
                'price' => $price, 'unit' => $unit, 'description' => $description, 'is_active' => true,
            ]);
        }

        $year = (int) now()->format('Y');
        $penthouse = RoomType::query()->where('name', 'Penthouse Suite')->value('id');
        $rules = [
            ['name' => 'Weekend demand (Fri–Sat)', 'type' => 'weekend', 'days_of_week' => [5, 6], 'adjustment_type' => 'percent', 'adjustment_value' => 15, 'priority' => 20],
            ['name' => 'Festive season', 'type' => 'seasonal', 'start_date' => "{$year}-12-18", 'end_date' => ($year + 1).'-01-04', 'adjustment_type' => 'percent', 'adjustment_value' => 25, 'priority' => 10],
            ['name' => 'Summer high season', 'type' => 'seasonal', 'start_date' => "{$year}-07-01", 'end_date' => "{$year}-08-31", 'adjustment_type' => 'percent', 'adjustment_value' => 18, 'priority' => 10],
            ['name' => 'Winter low season', 'type' => 'seasonal', 'start_date' => ($year + 1).'-01-08', 'end_date' => ($year + 1).'-02-28', 'adjustment_type' => 'percent', 'adjustment_value' => -12, 'priority' => 10],
            ['name' => 'Autumn shoulder', 'type' => 'seasonal', 'start_date' => "{$year}-10-01", 'end_date' => "{$year}-11-30", 'adjustment_type' => 'percent', 'adjustment_value' => -5, 'priority' => 10],
            ['name' => 'New Year\'s Eve', 'type' => 'special_date', 'start_date' => "{$year}-12-31", 'end_date' => "{$year}-12-31", 'adjustment_type' => 'percent', 'adjustment_value' => 40, 'priority' => 30],
            ['name' => 'NYE penthouse package', 'type' => 'special_date', 'room_type_id' => $penthouse, 'start_date' => "{$year}-12-31", 'end_date' => "{$year}-12-31", 'adjustment_type' => 'fixed', 'adjustment_value' => 250, 'priority' => 40],
            ['name' => 'High occupancy (≥ 80%)', 'type' => 'occupancy', 'min_occupancy' => 80, 'adjustment_type' => 'percent', 'adjustment_value' => 10, 'priority' => 50],
            ['name' => 'Compression (≥ 92%)', 'type' => 'occupancy', 'min_occupancy' => 92, 'adjustment_type' => 'percent', 'adjustment_value' => 8, 'priority' => 60],
        ];
        foreach ($rules as $rule) {
            PricingRule::updateOrCreate(['name' => $rule['name']], $rule + [
                'room_type_id' => null, 'start_date' => null, 'end_date' => null,
                'days_of_week' => null, 'min_occupancy' => null, 'is_active' => true,
            ]);
        }

        $discounts = [
            ['code' => 'WELCOME10', 'name' => 'Direct booking welcome', 'type' => 'percent', 'value' => 10, 'min_nights' => 1],
            ['code' => 'LONGSTAY15', 'name' => 'Long stay (5+ nights)', 'type' => 'percent', 'value' => 15, 'min_nights' => 5],
            ['code' => 'CORPWV', 'name' => 'Whitmore & Vance corporate rate', 'type' => 'percent', 'value' => 12, 'min_nights' => 1],
            ['code' => 'SPRING50', 'name' => 'Spring flash sale', 'type' => 'fixed', 'value' => 50, 'min_nights' => 2, 'valid_from' => "{$year}-03-01", 'valid_to' => "{$year}-04-30"],
        ];
        foreach ($discounts as $d) {
            Discount::updateOrCreate(['code' => $d['code']], $d + ['is_active' => true, 'valid_from' => null, 'valid_to' => null]);
        }
    }
}
