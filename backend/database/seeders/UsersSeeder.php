<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Demo workforce, one account per operational role.
 * Password for every seeded account: luxora2026
 */
class UsersSeeder extends Seeder
{
    public function run(): void
    {
        $accounts = [
            ['name' => 'Amine Rahal', 'email' => 'admin@luxora.test', 'roles' => ['Super Admin']],
            ['name' => 'Valerie Montrose', 'email' => 'manager@luxora.test', 'roles' => ['Hotel Manager']],
            ['name' => 'Dana Whitfield', 'email' => 'receptionist@luxora.test', 'roles' => ['Receptionist']],
            ['name' => 'Priya Anand', 'email' => 'accountant@luxora.test', 'roles' => ['Accountant']],
            ['name' => 'Rosa Camacho', 'email' => 'housekeeping@luxora.test', 'roles' => ['Housekeeping Staff']],
            ['name' => 'Tomás Ferreira', 'email' => 'maintenance@luxora.test', 'roles' => ['Maintenance Staff']],
        ];

        foreach ($accounts as $account) {
            $user = User::updateOrCreate(
                ['email' => $account['email']],
                [
                    'name' => $account['name'],
                    'password' => 'luxora2026',
                    'is_active' => true,
                    'phone' => '55-5'.$this->counter(),
                ]
            );

            $user->syncRoles($account['roles']);
        }
    }

    private int $i = 1;

    private function counter(): string
    {
        return str_pad((string) ($this->i++), 3, '0', STR_PAD_LEFT);
    }
}
