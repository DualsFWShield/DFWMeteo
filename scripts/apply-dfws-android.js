import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_MAIN = path.join(ROOT, 'android', 'app', 'src', 'main');
const JAVA_DIR = path.join(ANDROID_MAIN, 'java', 'be', 'dualsfwshield', 'dfwmeteo');
const RES_DIR = path.join(ANDROID_MAIN, 'res');
const MANIFEST_PATH = path.join(ANDROID_MAIN, 'AndroidManifest.xml');
const GRADLE_PATH = path.join(ROOT, 'android', 'app', 'build.gradle');

if (!fs.existsSync(ANDROID_MAIN)) {
  console.error('[DFWMeteo] android/app/src/main not found. Run npx cap add android first.');
  process.exit(1);
}

fs.mkdirSync(JAVA_DIR, { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'xml'), { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'drawable'), { recursive: true });
fs.mkdirSync(path.join(RES_DIR, 'layout'), { recursive: true });

// 1. DFWSLauncherPlugin.java
fs.writeFileSync(
  path.join(JAVA_DIR, 'DFWSLauncherPlugin.java'),
  `package be.dualsfwshield.dfwmeteo;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "DFWSLauncher")
public class DFWSLauncherPlugin extends Plugin {

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (url == null) return null;
        String scheme = url.getScheme();
        if (scheme == null) return null;
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = url.getHost();
            if (host != null && !host.equals("localhost") && !host.equals("127.0.0.1")) {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, url);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(i);
                    return true;
                } catch (Throwable ignored) {}
            }
        }
        return null;
    }

    @PluginMethod
    public void isInstalled(PluginCall call) {
        JSArray ids = call.getArray("packageIds");
        String single = call.getString("packageId");
        PackageManager pm = getContext().getPackageManager();
        String found = null;
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String pkg = ids.optString(i, null);
                if (pkg != null && isPkgInstalled(pm, pkg)) {
                    found = pkg;
                    break;
                }
            }
        } else if (single != null && isPkgInstalled(pm, single)) {
            found = single;
        }
        JSObject ret = new JSObject();
        ret.put("installed", found != null);
        ret.put("packageId", found);
        call.resolve(ret);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        JSArray ids = call.getArray("packageIds");
        String scheme = call.getString("scheme", "");
        String syncToken = call.getString("syncToken", "");
        String fallbackUrl = call.getString("url", "");
        PackageManager pm = getContext().getPackageManager();

        String installedPkg = null;
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String pkg = ids.optString(i, null);
                if (pkg != null && isPkgInstalled(pm, pkg)) {
                    installedPkg = pkg;
                    break;
                }
            }
        }

        if (installedPkg != null) {
            if (scheme != null && !scheme.isEmpty() && syncToken != null && !syncToken.isEmpty()) {
                try {
                    Uri deepUri = Uri.parse(scheme + "://open?dfws_sync=" + Uri.encode(syncToken));
                    Intent deepIntent = new Intent(Intent.ACTION_VIEW, deepUri);
                    deepIntent.setPackage(installedPkg);
                    deepIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (deepIntent.resolveActivity(pm) != null) {
                        getContext().startActivity(deepIntent);
                        JSObject ret = new JSObject();
                        ret.put("opened", true);
                        ret.put("mode", "deep-link");
                        ret.put("packageId", installedPkg);
                        call.resolve(ret);
                        return;
                    }
                } catch (Throwable ignored) {}
            }
            Intent launchIntent = pm.getLaunchIntentForPackage(installedPkg);
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launchIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("mode", "native");
                ret.put("packageId", installedPkg);
                call.resolve(ret);
                return;
            }
        }

        if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(browserIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                ret.put("mode", "browser");
                call.resolve(ret);
                return;
            } catch (Throwable err) {
                call.reject("Unable to open URL", err.getMessage());
                return;
            }
        }

        call.reject("App not installed and no fallback URL provided");
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawName = call.getString("filename", "dfws-export.json");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data", "");
        String encoding = call.getString("encoding", "utf8");

        if (data == null) {
            call.reject("Missing file data");
            return;
        }

        String safeName = new File(rawName != null ? rawName : "dfws-export.json").getName()
            .replace('/', '_')
            .replace('\\\\', '_')
            .trim();
        if (safeName.isEmpty()) {
            safeName = "dfws-export.json";
        }

        byte[] bytes;
        try {
            if ("base64".equalsIgnoreCase(encoding)) {
                String cleanB64 = data;
                int commaIdx = cleanB64.indexOf(',');
                if (cleanB64.startsWith("data:") && commaIdx != -1) {
                    cleanB64 = cleanB64.substring(commaIdx + 1);
                }
                bytes = Base64.decode(cleanB64, Base64.DEFAULT);
            } else {
                bytes = data.getBytes(StandardCharsets.UTF_8);
            }
        } catch (Throwable err) {
            call.reject("Failed to encode file data", err.getMessage());
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                ContentResolver resolver = getContext().getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            throw new IOException("Unable to open MediaStore output stream");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(uri, done, null, null);

                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("mode", "downloads");
                    ret.put("filename", safeName);
                    ret.put("uri", uri.toString());
                    call.resolve(ret);
                    return;
                }
            } catch (Throwable ignored) {
                // Fall back to FileProvider share sheet below
            }
        }

        try {
            File outDir = new File(getContext().getCacheDir(), "exports");
            if (!outDir.exists()) {
                outDir.mkdirs();
            }
            File outFile = new File(outDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }
            Uri shareUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                outFile
            );
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, shareUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(shareIntent, safeName);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("mode", "share");
            ret.put("filename", safeName);
            call.resolve(ret);
        } catch (Throwable err) {
            call.reject("Unable to save or share file", err.getMessage());
        }
    }

    private boolean isPkgInstalled(PackageManager pm, String pkg) {
        try {
            pm.getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }
}
`,
  'utf8'
);

// 2. DFWMeteoWidgetPlugin.java
fs.writeFileSync(
  path.join(JAVA_DIR, 'DFWMeteoWidgetPlugin.java'),
  `package be.dualsfwshield.dfwmeteo;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DFWMeteoWidget")
public class DFWMeteoWidgetPlugin extends Plugin {

    @PluginMethod
    public void updateWidget(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DFWMeteoWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString("city", call.getString("city", "Bruxelles"))
            .putString("lat", call.getString("lat", "50.8503"))
            .putString("lon", call.getString("lon", "4.3517"))
            .putString("temp", call.getString("temp", "--°"))
            .putString("condition", call.getString("condition", "DFWMeteo"))
            .putString("highLow", call.getString("highLow", "Max --° · Min --°"))
            .putString("consensus", call.getString("consensus", "Consensus 12 modèles"))
            .putString("updated", call.getString("updated", "En direct"))
            .putInt("code", call.getInt("code", 0))
            .putBoolean("isDay", call.getBoolean("isDay", true))
            .putString("units", call.getString("units", "metric"))
            .putString("theme", call.getString("theme", "liquid-glass"))
            .putString("feelsLike", call.getString("feelsLike", "--°"))
            .putString("wind", call.getString("wind", "--"))
            .putString("precipProb", call.getString("precipProb", "--%"))
            .apply();

        DFWMeteoWidgetProvider.updateAllWidgets(ctx);
        JSObject ret = new JSObject();
        ret.put("updated", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        Context ctx = getContext();
        boolean supported = false;
        boolean requested = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            if (mgr != null && mgr.isRequestPinAppWidgetSupported()) {
                supported = true;
                ComponentName provider = new ComponentName(ctx, DFWMeteoWidgetProvider.class);
                requested = mgr.requestPinAppWidget(provider, null, null);
            }
        }
        JSObject ret = new JSObject();
        ret.put("supported", supported);
        ret.put("requested", requested);
        call.resolve(ret);
    }
}
`,
  'utf8'
);

// 3. DFWMeteoWidgetProvider.java
fs.writeFileSync(
  path.join(JAVA_DIR, 'DFWMeteoWidgetProvider.java'),
  `package be.dualsfwshield.dfwmeteo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class DFWMeteoWidgetProvider extends AppWidgetProvider {

    public static final String PREFS_NAME = "dfwmeteo_widget";
    public static final String ACTION_REFRESH_WEATHER = "be.dualsfwshield.dfwmeteo.ACTION_REFRESH_WEATHER";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            renderWidget(context, appWidgetManager, widgetId);
        }
        refreshFromOpenMeteoAsync(context.getApplicationContext());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_REFRESH_WEATHER.equals(intent.getAction())) {
            refreshFromOpenMeteoAsync(context.getApplicationContext());
        }
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        if (mgr == null) return;
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DFWMeteoWidgetProvider.class));
        if (ids == null) return;
        for (int widgetId : ids) {
            renderWidget(context, mgr, widgetId);
        }
    }

    private static void renderWidget(Context context, AppWidgetManager mgr, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String city = prefs.getString("city", "Bruxelles");
        String lat = prefs.getString("lat", "50.8503");
        String lon = prefs.getString("lon", "4.3517");
        String temp = prefs.getString("temp", "--°");
        String condition = prefs.getString("condition", "DFWMeteo");
        String highLow = prefs.getString("highLow", "Max --° · Min --°");
        String consensus = prefs.getString("consensus", "12 modèles");
        String updated = prefs.getString("updated", "Toucher ↻");
        int code = prefs.getInt("code", 0);
        boolean isDay = prefs.getBoolean("isDay", true);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmeteo);
        views.setTextViewText(R.id.widget_city, city);
        views.setTextViewText(R.id.widget_consensus, consensus);
        views.setTextViewText(R.id.widget_glyph, weatherEmoji(code, isDay));
        views.setTextViewText(R.id.widget_temp, temp);
        views.setTextViewText(R.id.widget_condition, condition);
        views.setTextViewText(R.id.widget_highlow, highLow);
        views.setTextViewText(R.id.widget_updated, updated + " · DFWMeteo");

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launchIntent.putExtra("widget_city", city);
        launchIntent.putExtra("widget_lat", lat);
        launchIntent.putExtra("widget_lon", lon);
        PendingIntent launchPi = PendingIntent.getActivity(
            context,
            widgetId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPi);

        Intent refreshIntent = new Intent(context, DFWMeteoWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH_WEATHER);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
            context,
            widgetId + 5000,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_refresh_btn, refreshPi);

        mgr.updateAppWidget(widgetId, views);
    }

    private static void refreshFromOpenMeteoAsync(Context ctx) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String lat = prefs.getString("lat", "50.8503");
                String lon = prefs.getString("lon", "4.3517");
                String units = prefs.getString("units", "metric");
                String tempUnit = "imperial".equals(units) ? "fahrenheit" : "celsius";

                String apiUrl = "https://api.open-meteo.com/v1/forecast?latitude=" + lat
                    + "&longitude=" + lon
                    + "&current=temperature_2m,weather_code,is_day"
                    + "&daily=temperature_2m_max,temperature_2m_min"
                    + "&temperature_unit=" + tempUnit
                    + "&timezone=auto&forecast_days=1";

                conn = (HttpURLConnection) new URL(apiUrl).openConnection();
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }

                JSONObject json = new JSONObject(sb.toString());
                JSONObject current = json.optJSONObject("current");
                JSONObject daily = json.optJSONObject("daily");
                if (current == null) return;

                long tempRound = Math.round(current.optDouble("temperature_2m", 0));
                int code = current.optInt("weather_code", 0);
                boolean isDay = current.optInt("is_day", 1) == 1;

                String highLow = prefs.getString("highLow", "Max --° · Min --°");
                if (daily != null) {
                    JSONArray maxArr = daily.optJSONArray("temperature_2m_max");
                    JSONArray minArr = daily.optJSONArray("temperature_2m_min");
                    if (maxArr != null && minArr != null && maxArr.length() > 0 && minArr.length() > 0) {
                        long maxR = Math.round(maxArr.optDouble(0, tempRound));
                        long minR = Math.round(minArr.optDouble(0, tempRound));
                        highLow = "Max " + maxR + "° · Min " + minR + "°";
                    }
                }

                String nowStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
                prefs.edit()
                    .putString("temp", tempRound + "°")
                    .putString("condition", weatherLabelFr(code))
                    .putString("highLow", highLow)
                    .putInt("code", code)
                    .putBoolean("isDay", isDay)
                    .putString("updated", nowStr)
                    .apply();

                updateAllWidgets(ctx);
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private static String weatherEmoji(int code, boolean isDay) {
        if (code == 0) return isDay ? "☀️" : "🌙";
        if (code <= 2) return isDay ? "⛅" : "☁️";
        if (code == 3) return "☁️";
        if (code == 45 || code == 48) return "🌫️";
        if (code >= 51 && code <= 57) return "🌦️";
        if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "🌧️";
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "❄️";
        if (code >= 95) return "⛈️";
        return "🌤️";
    }

    private static String weatherLabelFr(int code) {
        if (code == 0) return "Ciel dégagé";
        if (code <= 2) return "Partiellement nuageux";
        if (code == 3) return "Couvert";
        if (code == 45 || code == 48) return "Brouillard";
        if (code >= 51 && code <= 57) return "Bruine";
        if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "Pluie";
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "Neige";
        if (code >= 95) return "Orage";
        return "Variable";
    }
}
`,
  'utf8'
);

// 4. MainActivity.java
fs.writeFileSync(
  path.join(JAVA_DIR, 'MainActivity.java'),
  `package be.dualsfwshield.dfwmeteo;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DFWMeteoWidgetPlugin.class);
        registerPlugin(DFWSLauncherPlugin.class);
        super.onCreate(savedInstanceState);
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;

        String widgetCity = intent.getStringExtra("widget_city");
        String widgetLat = intent.getStringExtra("widget_lat");
        String widgetLon = intent.getStringExtra("widget_lon");
        if (widgetCity != null && widgetLat != null && widgetLon != null && getBridge() != null && getBridge().getWebView() != null) {
            try {
                JSONObject placeObj = new JSONObject();
                placeObj.put("name", widgetCity);
                placeObj.put("latitude", Double.parseDouble(widgetLat));
                placeObj.put("longitude", Double.parseDouble(widgetLon));
                String jsPlace = placeObj.toString();
                getBridge().getWebView().post(() ->
                    getBridge().eval(
                        "window.__dfwmeteo_pending_place=" + jsPlace + ";if(window.__dfwmeteo_change_place){window.__dfwmeteo_change_place(" + jsPlace + ");}",
                        null
                    )
                );
            } catch (Throwable ignored) {}
        }

        Uri data = intent.getData();
        if (data == null) return;
        String token = data.getQueryParameter("dfws_sync");
        if (token != null && !token.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
            String quoted = JSONObject.quote(token);
            getBridge().getWebView().post(() ->
                getBridge().eval("window.DFWSEngine && window.DFWSEngine.applySyncToken && window.DFWSEngine.applySyncToken(" + quoted + ");", null)
            );
        }
    }
}
`,
  'utf8'
);

// 5. Widget XML & Drawables & Layout
fs.writeFileSync(
  path.join(RES_DIR, 'xml', 'dfwmeteo_widget_info.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_dfwmeteo"
    android:widgetCategory="home_screen" />
`,
  'utf8'
);

fs.writeFileSync(
  path.join(RES_DIR, 'drawable', 'widget_glass_bg.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="135"
        android:startColor="#D90C1C38"
        android:centerColor="#DE0A1830"
        android:endColor="#E6081226" />
    <corners android:radius="26dp" />
    <stroke
        android:width="1dp"
        android:color="#4DFFFFFF" />
</shape>
`,
  'utf8'
);

fs.writeFileSync(
  path.join(RES_DIR, 'drawable', 'widget_pill_bg.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#26FFFFFF" />
    <corners android:radius="999dp" />
    <stroke
        android:width="1dp"
        android:color="#38FFFFFF" />
</shape>
`,
  'utf8'
);

fs.writeFileSync(
  path.join(RES_DIR, 'drawable', 'widget_refresh_bg.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#24FFFFFF" />
    <corners android:radius="999dp" />
    <stroke
        android:width="1dp"
        android:color="#40FFFFFF" />
</shape>
`,
  'utf8'
);

fs.writeFileSync(
  path.join(RES_DIR, 'layout', 'widget_dfwmeteo.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="14dp"
    android:background="@drawable/widget_glass_bg">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical">

        <TextView
            android:id="@+id/widget_city"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:text="Bruxelles"
            android:textColor="#F4F8FF"
            android:textSize="15sp"
            android:textStyle="bold"
            android:maxLines="1"
            android:ellipsize="end" />

        <TextView
            android:id="@+id/widget_consensus"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:paddingStart="8dp"
            android:paddingEnd="8dp"
            android:paddingTop="3dp"
            android:paddingBottom="3dp"
            android:layout_marginEnd="6dp"
            android:background="@drawable/widget_pill_bg"
            android:text="12 modèles"
            android:textColor="#BFE9DB"
            android:textSize="10sp"
            android:maxLines="1" />

        <TextView
            android:id="@+id/widget_refresh_btn"
            android:layout_width="28dp"
            android:layout_height="28dp"
            android:gravity="center"
            android:background="@drawable/widget_refresh_bg"
            android:text="↻"
            android:textColor="#F4F8FF"
            android:textSize="14sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:paddingTop="4dp"
        android:paddingBottom="4dp">

        <TextView
            android:id="@+id/widget_glyph"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="☀️"
            android:textSize="32sp"
            android:layout_marginEnd="10dp" />

        <TextView
            android:id="@+id/widget_temp"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="--°"
            android:textColor="#FFFFFF"
            android:textSize="34sp"
            android:textStyle="bold"
            android:layout_marginEnd="12dp" />

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="vertical">

            <TextView
                android:id="@+id/widget_condition"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="DFWMeteo"
                android:textColor="#E2ECFF"
                android:textSize="13sp"
                android:textStyle="bold"
                android:maxLines="1"
                android:ellipsize="end" />

            <TextView
                android:id="@+id/widget_highlow"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="Max --° · Min --°"
                android:textColor="#9BB0CF"
                android:textSize="11sp"
                android:maxLines="1" />
        </LinearLayout>
    </LinearLayout>

    <TextView
        android:id="@+id/widget_updated"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="En direct · DFWMeteo"
        android:textColor="#7D93B8"
        android:textSize="10sp"
        android:maxLines="1" />
</LinearLayout>
`,
  'utf8'
);

// 6. Patch AndroidManifest.xml
if (fs.existsSync(MANIFEST_PATH)) {
  let manifest = fs.readFileSync(MANIFEST_PATH, 'utf8');

  const perms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />'
  ];
  for (const p of perms) {
    const nameMatch = p.match(/android:name="([^"]+)"/)[1];
    if (!manifest.includes(nameMatch)) {
      manifest = manifest.replace('<application', `${p}\n    <application`);
    }
  }

  if (!manifest.includes('DFWMeteoWidgetProvider')) {
    const receiverBlock = `
        <receiver
            android:name=".DFWMeteoWidgetProvider"
            android:exported="true"
            android:label="DFWMeteo — Météo en direct">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="be.dualsfwshield.dfwmeteo.ACTION_REFRESH_WEATHER" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/dfwmeteo_widget_info" />
        </receiver>
    </application>`;
    manifest = manifest.replace('</application>', receiverBlock);
  }

  if (!manifest.includes('android:scheme="dfws-dfwmeteo"')) {
    const deepFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="dfws-dfwmeteo" android:host="open" />
            </intent-filter>`;
    manifest = manifest.replace('</activity>', `${deepFilter}\n        </activity>`);
  }

  if (!manifest.includes('<queries>')) {
    const pkgs = [
      'be.dualsfwshield.dfwstore', 'be.beerdex.app.online', 'be.beerdex.app.offline', 'co.median.android.yeenpjz',
      'com.dualsfwshield.dfwatch', 'org.dfwol.app', 'be.dualsfwshield.dfwshare', 'be.dualsfwshield.dfwmaps',
      'be.dualsfwshield.dfwvoid', 'be.dualsfwshield.dfwupdown', 'be.dualsfwshield.dfwcode', 'be.dualsfwshield.dfwblur',
      'be.dualsfwshield.dfwchess', 'be.dualsfwshield.dfwspotify', 'be.dualsfwshield.dfwprofiler', 'be.dualsfwshield.dfwpersona',
      'be.dualsfwshield.dfwmeteo'
    ].map((id) => `        <package android:name="${id}" />`).join('\n');
    const queries = `
    <queries>
${pkgs}
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" />
        </intent>
    </queries>`;
    manifest = manifest.replace('</manifest>', `${queries}\n</manifest>`);
  }

  fs.writeFileSync(MANIFEST_PATH, manifest, 'utf8');
}

// 7. Patch android/app/build.gradle versionCode & versionName
if (fs.existsSync(GRADLE_PATH)) {
  let gradle = fs.readFileSync(GRADLE_PATH, 'utf8');
  const runNum = Number(process.env.RUN_NUM || process.env.GITHUB_RUN_NUMBER || '1');
  const versionCode = 100 + runNum;
  const versionName = `1.0.${runNum}`;
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
  fs.writeFileSync(GRADLE_PATH, gradle, 'utf8');
}

console.log('[DFWMeteo] Android Capacitor + Weather Widget + DFWSLauncher configured.');
