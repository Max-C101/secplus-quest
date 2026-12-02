package com.secplusquest.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/** Home-screen widget: streak (with at-risk warning), gems, today's XP, review cards due, league rank. */
public class StatsWidget extends AppWidgetProvider {

    static final String PREFS = "secplus_widget";
    static final String KEY = "state";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        RemoteViews rv = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, rv);
    }

    static void updateAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, StatsWidget.class));
        if (ids.length == 0) return;
        RemoteViews rv = build(ctx);
        for (int id : ids) mgr.updateAppWidget(id, rv);
    }

    private static String dayKey(Calendar c) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.getTime());
    }

    private static RemoteViews build(Context ctx) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_stats);

        int streak = 0, todayXP = 0, goal = 30, due = 0, gems = 0, rank = 0, done = 0, total = 31;
        String tier = "";
        boolean hasData = false, atRisk = false;
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);

        String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null);
        if (raw != null) {
            try {
                JSONObject o = new JSONObject(raw);
                hasData = true;
                long now = System.currentTimeMillis();
                Calendar cal = Calendar.getInstance();
                String today = dayKey(cal);
                cal.add(Calendar.DAY_OF_MONTH, -1);
                String yday = dayKey(cal);

                String last = o.optString("lastGoalDay", "");
                if (last.equals(today) || last.equals(yday)) streak = o.optInt("streak", 0);
                if (today.equals(o.optString("todayKey", ""))) todayXP = o.optInt("todayXP", 0);
                goal = Math.max(1, o.optInt("goal", 30));
                atRisk = streak > 0 && last.equals(yday) && todayXP < goal;

                JSONArray dues = o.optJSONArray("dues");
                if (dues != null) for (int i = 0; i < dues.length(); i++) if (dues.optLong(i, Long.MAX_VALUE) <= now) due++;
                gems = o.optInt("gems", 0);
                rank = o.optInt("leagueRank", 0);
                tier = o.optString("leagueTier", "");
                done = o.optInt("lessonsDone", 0);
                total = o.optInt("lessons", 31);
            } catch (Exception ignored) { }
        }

        rv.setTextViewText(R.id.w_streak, (atRisk && hour >= 17 ? "⏳ " : "🔥 ") + streak);
        rv.setTextColor(R.id.w_streak, atRisk && hour >= 17 ? 0xFFEA2B2B : 0xFFFF9600);
        rv.setTextViewText(R.id.w_gems, "💎 " + gems);
        rv.setTextViewText(R.id.w_xp, Math.min(todayXP, goal) + " / " + goal + " XP today");
        rv.setProgressBar(R.id.w_progress, goal, Math.min(todayXP, goal), false);
        rv.setTextViewText(R.id.w_due, due == 1 ? "🧠 1 card due" : "🧠 " + due + " cards due");
        rv.setTextViewText(R.id.w_league, rank > 0 && tier.length() > 0
                ? "🏆 #" + rank + " " + tier + " League" : done + "/" + total + " lessons");

        String msg;
        int msgColor = 0xFF3C3C3C;
        if (!hasData) msg = "Tap to start your first lesson";
        else if (todayXP >= goal) msg = "Daily goal done! 🏆";
        else if (atRisk && hour >= 17) { msg = "⚠️ Your streak ends at midnight!"; msgColor = 0xFFEA2B2B; }
        else if (atRisk) msg = "Keep your " + streak + "-day streak going";
        else if (due > 0) msg = "Your review cards are ready";
        else msg = "Start a lesson to begin a streak";
        rv.setTextViewText(R.id.w_msg, msg);
        rv.setTextColor(R.id.w_msg, msgColor);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(ctx, MainActivity.class);
        rv.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 1, open, flags));
        Intent review = new Intent(ctx, MainActivity.class).putExtra(MainActivity.EXTRA_REVIEW, true);
        rv.setOnClickPendingIntent(R.id.w_practice, PendingIntent.getActivity(ctx, 2, review, flags));
        return rv;
    }
}
