<?php

namespace Database\Seeders;

use App\Models\Guest;
use App\Models\GuestNote;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Guest CRM: a cross-section of the sort of profiles a boutique hotel
 * accumulates — corporate repeat guests, families, honeymooners — with the
 * preferences and history notes reception actually writes down.
 */
class GuestsSeeder extends Seeder
{
    public function run(): void
    {
        $receptionist = User::query()->where('email', 'receptionist@luxora.test')->first();
        $manager = User::query()->where('email', 'manager@luxora.test')->first();

        $guests = [
            [
                'full_name' => 'Amara Okafor',
                'email' => 'amara.okafor@example.com',
                'phone' => '+234 803 555 0142',
                'id_type' => 'passport',
                'id_number' => 'A08441732',
                'nationality' => 'Nigerian',
                'date_of_birth' => '1988-04-12',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => "Always requests a high floor, away from the elevator. allergic to feather pillows — memory foam only.", 'author' => $receptionist],
                    ['category' => 'special_request', 'content' => 'Late arrival expected around 23:30 for the November stay; hold the room with card on file.', 'author' => $manager],
                ],
            ],
            [
                'full_name' => 'Daniel Whitmore',
                'email' => 'd.whitmore@example.com',
                'phone' => '+44 7700 900312',
                'id_type' => 'passport',
                'id_number' => '428155960',
                'nationality' => 'British',
                'date_of_birth' => '1979-09-30',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => 'Corporate guest (Whitmore & Vance LLP). Company rate agreement on file; invoices to accounts@whitmorevance.example.', 'author' => $manager],
                    ['category' => 'note', 'content' => 'Stays with us roughly 8–10 nights a month. Extends most trips through the weekend.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Sofia Marchetti',
                'email' => 'sofia.marchetti@example.com',
                'phone' => '+39 320 555 0187',
                'id_type' => 'passport',
                'id_number' => 'YA8835124',
                'nationality' => 'Italian',
                'date_of_birth' => '1992-06-21',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => 'Vegetarian; always pre-books breakfast. Prefers rooms facing the courtyard for quiet.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Hiroshi Tanaka',
                'email' => 'h.tanaka@example.com',
                'phone' => '+81 90 5555 0164',
                'id_type' => 'passport',
                'id_number' => 'TK8209431',
                'nationality' => 'Japanese',
                'date_of_birth' => '1975-01-08',
                'notes_rows' => [
                    ['category' => 'complaint', 'content' => 'Complained that housekeeping entered at 09:15 despite DND sign on the April 14 stay. Apology + amenity sent; resolved.', 'author' => $manager],
                    ['category' => 'preference', 'content' => 'Requests DND mornings — schedule service after 14:00 only.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Elena Petrova',
                'email' => 'elena.petrova@example.com',
                'phone' => '+372 5555 0139',
                'id_type' => 'passport',
                'id_number' => 'EB1029384',
                'nationality' => 'Estonian',
                'date_of_birth' => '1990-11-17',
                'notes_rows' => [
                    ['category' => 'special_request', 'content' => 'Celebrating anniversary on the December stay — flowers and a handwritten card arranged by the concierge.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Marcus Nguyen',
                'email' => 'marcus.nguyen@example.com',
                'phone' => '+1 415 555 0198',
                'id_type' => 'passport',
                'id_number' => '578123904',
                'nationality' => 'American',
                'date_of_birth' => '1984-02-25',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => 'Frequent business guest. Always books Deluxe King; upgrade to Executive when available at no charge per manager standing offer.', 'author' => $manager],
                ],
            ],
            [
                'full_name' => 'Priya Sharma',
                'email' => 'priya.sharma@example.com',
                'phone' => '+91 98110 55542',
                'id_type' => 'national_id',
                'id_number' => '8847 2210 9931',
                'nationality' => 'Indian',
                'date_of_birth' => '1994-08-03',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => 'Travels with a small dog (beagle, 9kg) — pet fee waived after third stay per policy.', 'author' => $receptionist],
                    ['category' => 'note', 'content' => 'Books Family Suite for parents’ visits; sensitive to strong cleaning products, eco-liners preferred.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Lucas Moreau',
                'email' => 'lucas.moreau@example.com',
                'phone' => '+33 6 55 55 01 76',
                'id_type' => 'passport',
                'id_number' => '18FR55210',
                'nationality' => 'French',
                'date_of_birth' => '1987-05-19',
                'notes_rows' => [],
            ],
            [
                'full_name' => 'Thandiwe Mokoena',
                'email' => 'thandiwe.m@example.com',
                'phone' => '+27 82 555 0134',
                'id_type' => 'passport',
                'id_number' => 'M99127640',
                'nationality' => 'South African',
                'date_of_birth' => '1982-12-11',
                'notes_rows' => [
                    ['category' => 'preference', 'content' => 'Rooibos tea in room on arrival; no black tea. Known repeat guest from the Cape Town partner office.', 'author' => $receptionist],
                ],
            ],
            [
                'full_name' => 'Isabella Rossi',
                'email' => 'isabella.rossi@example.com',
                'phone' => '+39 345 555 0121',
                'id_type' => 'passport',
                'id_number' => 'ZR4471892',
                'nationality' => 'Italian',
                'date_of_birth' => '1996-03-14',
                'notes_rows' => [],
            ],
            [
                'full_name' => 'James O\'Connell',
                'email' => 'j.oconnell@example.com',
                'phone' => '+353 86 555 0167',
                'id_type' => 'passport',
                'id_number' => 'PX3390207',
                'nationality' => 'Irish',
                'date_of_birth' => '1991-07-07',
                'notes_rows' => [
                    ['category' => 'complaint', 'content' => 'Airport transfer never arrived on the August 22 stay; full fare refunded. Confirmed booking protocol fixed for future stays.', 'author' => $manager],
                ],
            ],
            [
                'full_name' => 'Yasmin Al-Rashid',
                'email' => 'y.alrashid@example.com',
                'phone' => '+971 50 555 0128',
                'id_type' => 'passport',
                'id_number' => 'AY10983455',
                'nationality' => 'Emirati',
                'date_of_birth' => '1989-10-02',
                'notes_rows' => [
                    ['category' => 'special_request', 'content' => 'Books two connecting rooms for family travel — confirm both before finalizing reservations.', 'author' => $receptionist],
                    ['category' => 'preference', 'content' => 'Halal minibar only; alcohol removed from all stays.', 'author' => $receptionist],
                ],
            ],
        ];

        foreach ($guests as $row) {
            $noteRows = $row['notes_rows'];
            unset($row['notes_rows']);

            $guest = Guest::updateOrCreate(
                ['email' => $row['email']],
                array_merge($row, [
                    'dedup_key' => Guest::query()->where('email', $row['email'])->value('dedup_key') ?? (string) Str::ulid(),
                ]),
            );

            if ($noteRows) {
                foreach ($noteRows as $note) {
                    GuestNote::updateOrCreate(
                        [
                            'guest_id' => $guest->id,
                            'category' => $note['category'],
                            'content' => $note['content'],
                        ],
                        ['created_by' => $note['author']?->id],
                    );
                }
            }
        }
    }
}
