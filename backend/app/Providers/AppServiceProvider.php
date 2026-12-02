<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureRateLimiting();

        // Super Administrators are never restricted by granular permissions.
        Gate::before(function (User $user) {
            return $user->hasRole('Super Admin') ? true : null;
        });

        Gate::policy(\App\Models\HousekeepingTask::class, \App\Policies\HousekeepingTaskPolicy::class);
        Gate::policy(\App\Models\MaintenanceRequest::class, \App\Policies\MaintenanceRequestPolicy::class);
    }

    protected function configureRateLimiting(): void
    {
        RateLimiter::for('api', function (Request $request) {
            $key = optional($request->user())->id ?: sha1($request->ip());

            return Limit::perMinute(120)->by($key);
        });

        // Brute-force protection concentrated on authentication.
        RateLimiter::for('auth', function (Request $request) {
            return [
                Limit::perMinute(10)->by('auth:'.$request->ip()),
                Limit::perHour(60)->by('auth-hour:'.$request->ip()),
            ];
        });
    }
}
