<?php

namespace App\Support;

use App\Models\HotelSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * Typed accessor for property configuration. Values are cached and the
 * cache is flushed on every write, so business rules (tax, deposits,
 * payment terms) are never hardcoded in services.
 */
final class HotelSettings
{
    private const CACHE_KEY = 'luxora.hotel_settings';

    /** Defaults applied when a key has never been configured. */
    public const DEFAULTS = [
        'hotel_name' => ['LUXORA Grand', 'string'],
        'currency' => ['USD', 'string'],
        'tax_rate' => [10.0, 'float'],               // % applied to all charges
        'deposit_percent' => [30.0, 'float'],        // % of booking total requested as deposit
        'invoice_due_days' => [14, 'int'],           // payment terms on settle-later invoices
        'check_in_time' => ['15:00', 'string'],
        'check_out_time' => ['11:00', 'string'],
        'require_inspection' => [true, 'bool'],      // housekeeping inspection before Available
        'no_show_grace_days' => [1, 'int'],          // nights after arrival before auto no-show
    ];

    public static function all(): array
    {
        return Cache::rememberForever(self::CACHE_KEY, function () {
            $stored = Schema::hasTable('hotel_settings')
                ? HotelSetting::query()->pluck('value', 'key')->all()
                : [];

            $out = [];
            foreach (self::DEFAULTS as $key => [$default, $type]) {
                $out[$key] = array_key_exists($key, $stored)
                    ? self::cast($stored[$key], $type)
                    : $default;
            }

            return $out;
        });
    }

    public static function get(string $key): mixed
    {
        return self::all()[$key] ?? (self::DEFAULTS[$key][0] ?? null);
    }

    public static function taxRate(): float
    {
        return (float) self::get('tax_rate');
    }

    public static function set(array $values): array
    {
        foreach ($values as $key => $value) {
            if (! array_key_exists($key, self::DEFAULTS)) {
                continue;
            }
            $type = self::DEFAULTS[$key][1];
            HotelSetting::updateOrCreate(
                ['key' => $key],
                ['value' => $type === 'bool' ? ($value ? '1' : '0') : (string) $value, 'type' => $type],
            );
        }

        Cache::forget(self::CACHE_KEY);

        return self::all();
    }

    private static function cast(mixed $value, string $type): mixed
    {
        return match ($type) {
            'float' => (float) $value,
            'int' => (int) $value,
            'bool' => filter_var($value, FILTER_VALIDATE_BOOLEAN),
            default => (string) $value,
        };
    }
}
