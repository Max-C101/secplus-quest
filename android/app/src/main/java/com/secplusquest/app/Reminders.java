package com.secplusquest.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/**
 * Streak reminders: a daily nudge at the user's chosen time, plus a 9:30 PM
 * "streak ends at midnight" warning. Nothing is shown if today's goal is already met.
 * Alarms are inexact (battery friendly) and re-armed after each one fires and after reboot.
 */
final class Reminders {

    static final String CHANNEL = "streak_reminders";
    static final String KEY_ON = "remind_on";
    static final String KEY_AT = "remind_at";
    static final String ACTION = "com.secplusquest.app.REMIND";
    private static final int ID_MAIN = 101, ID_SAVER = 102, NOTIF_ID = 42;

    private Reminders() { }

    static void ensureChannel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Streak reminders", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Daily reminders to keep your Security+ streak alive");
        nm.createNotificationChannel(ch);
    }

    static void schedule(Context c) {
        SharedPreferences p = c.getSharedPreferences(StatsWidget.PREFS, Context.MODE_PRIVATE);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent main = alarm(c, ID_MAIN, "main"), saver = alarm(c, ID_SAVER, "saver");
        am.cancel(main);
        am.cancel(saver);
        if (!p.getBoolean(KEY_ON, true)) return;
        int[] hm = parse(p.getString(KEY_AT, "19:00"));
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt(hm[0], hm[1]), main);
        if (hm[0] * 60 + hm[1] < 21 * 60) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt(21, 30), saver);
    }

    static void fire(Context c, String kind) {
        try {
            maybeNotify(c, kind == null ? "main" : kind);
        } catch (Exception ignored) {
        } finally {
            schedule(c);
        }
    }

    private static PendingIntent alarm(Context c, int code, String kind) {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(ACTION).putExtra("kind", kind);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static int[] parse(String at) {
        try {
            String[] s = at.split(":");
            return new int[]{clamp(Integer.parseInt(s[0].trim()), 0, 23), clamp(Integer.parseInt(s[1].trim()), 0, 59)};
        } catch (Exception e) {
            return new int[]{19, 0};
        }
    }

    private static int clamp(int v, int a, int b) { return Math.max(a, Math.min(b, v)); }

    private static long nextAt(int h, int m) {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, h);
        cal.set(Calendar.MINUTE, m);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 60_000L) cal.add(Calendar.DAY_OF_MONTH, 1);
        return cal.getTimeInMillis();
    }

    private static String key(Calendar c) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.getTime());
    }

    private static void maybeNotify(Context c, String kind) throws Exception {
        SharedPreferences p = c.getSharedPreferences(StatsWidget.PREFS, Context.MODE_PRIVATE);
        if (!p.getBoolean(KEY_ON, true)) return;
        String raw = p.getString(StatsWidget.KEY, null);
        if (raw == null) {
            if ("main".equals(kind)) post(c, "Your Security+ quest awaits 🛡️", "Your first lesson takes about 3 minutes. Sentry is ready when you are!");
            return;
        }
        JSONObject o = new JSONObject(raw);
        Calendar cal = Calendar.getInstance();
        String today = key(cal);
        cal.add(Calendar.DAY_OF_MONTH, -1);
        String yday = key(cal);

        int goal = Math.max(1, o.optInt("goal", 30));
        int todayXP = today.equals(o.optString("todayKey", "")) ? o.optInt("todayXP", 0) : 0;
        if (todayXP >= goal) return; // already done today: no nagging

        String last = o.optString("lastGoalDay", "");
        int streak = (last.equals(today) || last.equals(yday)) ? o.optInt("streak", 0) : 0;
        int due = 0;
        long now = System.currentTimeMillis();
        JSONArray d = o.optJSONArray("dues");
        if (d != null) for (int i = 0; i < d.length(); i++) if (d.optLong(i, Long.MAX_VALUE) <= now) due++;
        int rank = o.optInt("leagueRank", 0);
        String tier = o.optString("leagueTier", "");
        int freezes = o.optInt("freezes", 0);
        int v = Calendar.getInstance().get(Calendar.DAY_OF_YEAR);
        String leagueLine = rank > 0 && tier.length() > 0
                ? "You're #" + rank + " in the " + tier + " League. Don't let your rivals pass you!" : null;

        if ("saver".equals(kind)) {
            if (streak <= 0) return;
            String[] bodies = {
                    "One quick lesson saves it. Sentry believes in you! 🔒",
                    "Don't let " + streak + " days of work disappear. 3 minutes is all it takes.",
                    freezes > 0 ? "You have a streak freeze, but why risk it? Quick lesson?" : "No streak freezes left. Practice now to keep it!"
            };
            post(c, "⚠️ Your " + streak + "-day streak ends at midnight", bodies[v % bodies.length]);
            return;
        }

        String title, body;
        if (streak > 0) {
            title = "🔥 Keep your " + streak + "-day streak going";
            String[] bodies = {
                    "A quick lesson keeps it alive. Sentry's counting on you! 🔒",
                    leagueLine != null ? leagueLine : "3 minutes today = one step closer to Security+.",
                    due > 0 ? due + " review cards are waiting. Perfect for a quick session." : "3 minutes today = one step closer to Security+."
            };
            body = bodies[v % bodies.length];
        } else if (due > 0) {
            title = "🧠 " + due + " review cards are ready";
            body = "Quick practice now helps them stick before exam day.";
        } else {
            String[] titles = {"Time for Security+ 🛡️", "Sentry misses you 🔒", "Your Security+ quest awaits"};
            title = titles[v % titles.length];
            body = leagueLine != null ? leagueLine : "A 3-minute lesson starts a new streak.";
        }
        post(c, title, body);
    }

    private static void post(Context c, String title, String body) {
        if (Build.VERSION.SDK_INT >= 33
                && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || !nm.areNotificationsEnabled()) return;
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 3, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setColor(0xFF58CC02)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        nm.notify(NOTIF_ID, n);
    }
}
