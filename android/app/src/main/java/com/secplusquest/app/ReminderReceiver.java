package com.secplusquest.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Receives our own reminder alarms (not exported). */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && Reminders.ACTION.equals(intent.getAction())) {
            Reminders.fire(context, intent.getStringExtra("kind"));
        }
    }
}
