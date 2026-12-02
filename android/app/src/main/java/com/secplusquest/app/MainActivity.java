package com.secplusquest.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Hosts the Sec+ Quest web app (bundled in assets) full screen and bridges it to Android features. */
public class MainActivity extends Activity {

    public static final String EXTRA_REVIEW = "open_review";
    private static final String APP_URL = "file:///android_asset/index.html";
    private static final String PERM_NOTIF = "android.permission.POST_NOTIFICATIONS";
    private static final int REQ_NOTIF = 7;
    private WebView web;
    private boolean firstResume = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.setStatusBarColor(Color.WHITE);
        w.setNavigationBarColor(Color.WHITE);
        w.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        Reminders.ensureChannel(this);
        Reminders.schedule(this);

        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // keeps progress (localStorage) between launches
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        setContentView(web);

        web.loadUrl(wantsReview(getIntent()) ? APP_URL + "#review" : APP_URL);
    }

    private static boolean wantsReview(Intent i) {
        return i != null && i.getBooleanExtra(EXTRA_REVIEW, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (wantsReview(intent) && web != null) {
            web.evaluateJavascript("window.__openReview && window.__openReview()", null);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Re-check streak, hearts, quests and league when coming back to the app
        if (!firstResume && web != null) web.evaluateJavascript("window.__resume && window.__resume()", null);
        firstResume = false;
    }

    @Override
    protected void onPause() {
        super.onPause();
        StatsWidget.updateAll(getApplicationContext());
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("(window.__back && window.__back()) ? 'y' : 'n'", value -> {
            if (value == null || !value.contains("y")) finish();
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIF) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) Reminders.schedule(this);
            notifyJs(granted);
        }
    }

    private boolean notificationsAllowed() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(PERM_NOTIF) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager nm = getSystemService(NotificationManager.class);
        return nm == null || nm.areNotificationsEnabled();
    }

    private void notifyJs(boolean ok) {
        if (web != null) web.evaluateJavascript("window.__notifResult && window.__notifResult(" + ok + ")", null);
    }

    /** Methods the web app can call as window.AndroidBridge.*. They run on a background thread. */
    class Bridge {
        @JavascriptInterface
        public void saveState(String json) {
            getSharedPreferences(StatsWidget.PREFS, Context.MODE_PRIVATE)
                    .edit().putString(StatsWidget.KEY, json).apply();
            StatsWidget.updateAll(getApplicationContext());
        }

        @JavascriptInterface
        public void haptic(String kind) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                VibrationEffect e;
                if ("success".equals(kind)) e = VibrationEffect.createWaveform(new long[]{0, 18, 70, 30}, -1);
                else if ("error".equals(kind)) e = VibrationEffect.createWaveform(new long[]{0, 45, 60, 45}, -1);
                else e = VibrationEffect.createOneShot(12, VibrationEffect.DEFAULT_AMPLITUDE);
                v.vibrate(e);
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public boolean copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Sec+ Quest backup", text));
            });
            return true;
        }

        @JavascriptInterface
        public void setReminder(boolean on, String at) {
            getSharedPreferences(StatsWidget.PREFS, Context.MODE_PRIVATE).edit()
                    .putBoolean(Reminders.KEY_ON, on)
                    .putString(Reminders.KEY_AT, at == null ? "19:00" : at)
                    .apply();
            Reminders.schedule(getApplicationContext());
        }

        @JavascriptInterface
        public boolean notificationsAllowed() {
            return MainActivity.this.notificationsAllowed();
        }

        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(PERM_NOTIF) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{PERM_NOTIF}, REQ_NOTIF);
                } else {
                    notifyJs(MainActivity.this.notificationsAllowed());
                }
            });
        }
    }
}
