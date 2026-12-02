<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * The single LUXORA notification shape: {type, title, message, level,
 * subject, action_url}. Stored in the database (bell history) and pushed
 * over Reverb on the user's private channel. The broadcast leg is queued
 * by Laravel, so a stopped Reverb server never breaks a business request.
 */
class OperationalAlert extends Notification
{
    use Queueable;

    public function __construct(
        public string $type,
        public string $title,
        public ?string $message = null,
        public string $level = 'info',
        public array $subject = [],
        public ?string $actionUrl = null,
    ) {
    }

    public function via(object $notifiable): array
    {
        return config('broadcasting.default') && config('broadcasting.default') !== 'null'
            ? ['database', 'broadcast']
            : ['database'];
    }

    public function toArray(object $notifiable): array
    {
        return [
            'type' => $this->type,
            'title' => $this->title,
            'message' => $this->message,
            'level' => $this->level,
            'subject' => $this->subject ?: null,
            'action_url' => $this->actionUrl,
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage(array_merge(['id' => $this->id], $this->toArray($notifiable)));
    }
}
