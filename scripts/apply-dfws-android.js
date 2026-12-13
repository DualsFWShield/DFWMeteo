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
            .commit();

        DFWMeteoWidgetProvider.updateAllWidgets(ctx);
        DFWMeteoGlyphWidgetProvider.updateAllWidgets(ctx);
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
                    + "&current=temperature_2m,weather_code,is_day,wind_speed_10m,precipitation"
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
                long windRound = Math.round(current.optDouble("wind_speed_10m", 0));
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
                    .putString("wind", windRound + " km/h")
                    .putString("updated", nowStr)
                    .commit();

                updateAllWidgets(ctx);
                DFWMeteoGlyphWidgetProvider.updateAllWidgets(ctx);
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
        registerPlugin(GlyphMatrixPlugin.class);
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


// 8. Nothing Glyph Matrix SDK + Toy + 2x2 Glyph Widget
const AAR_SRC = path.join(ROOT, 'libs', 'GlyphMatrixSDK.aar');
const AAR_DST_DIR = path.join(ROOT, 'android', 'app', 'libs');
if (fs.existsSync(AAR_SRC)) {
  fs.mkdirSync(AAR_DST_DIR, { recursive: true });
  fs.copyFileSync(AAR_SRC, path.join(AAR_DST_DIR, 'GlyphMatrixSDK.aar'));
}
fs.writeFileSync(path.join(JAVA_DIR, 'GlyphMatrixPlugin.java'), "package be.dualsfwshield.dfwmeteo;\n\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.pm.PackageManager;\nimport android.os.Build;\nimport android.os.Handler;\nimport android.os.Looper;\nimport android.util.Log;\nimport com.getcapacitor.JSArray;\nimport com.getcapacitor.JSObject;\nimport com.getcapacitor.Plugin;\nimport com.getcapacitor.PluginCall;\nimport com.getcapacitor.PluginMethod;\nimport com.getcapacitor.annotation.CapacitorPlugin;\nimport java.lang.reflect.Field;\nimport java.lang.reflect.Method;\nimport java.lang.reflect.Proxy;\nimport java.util.Locale;\nimport java.util.concurrent.atomic.AtomicBoolean;\n\n@CapacitorPlugin(name = \"GlyphMatrix\")\npublic class GlyphMatrixPlugin extends Plugin {\n\n    private static final String TAG = \"GlyphMatrixPlugin\";\n    private static final String CLASS_MANAGER = \"com.nothing.ketchum.GlyphMatrixManager\";\n    private static final String CLASS_CALLBACK = \"com.nothing.ketchum.GlyphMatrixManager$Callback\";\n    private static final String CLASS_GLYPH = \"com.nothing.ketchum.Glyph\";\n    private static final String CLASS_COMMON = \"com.nothing.ketchum.Common\";\n    private static final int DEFAULT_MATRIX_SIZE = 25;\n    private static final int MAX_HARDWARE_BRIGHTNESS = 4095;\n    private static final long INIT_TIMEOUT_MS = 2500L;\n\n    private Object managerInstance = null;\n    private Object callbackProxy = null;\n    private volatile boolean serviceConnected = false;\n    private volatile int matrixSize = DEFAULT_MATRIX_SIZE;\n\n    private static int toHardwareBrightness(int val) {\n        int clamped = Math.max(0, Math.min(255, val));\n        return (clamped * MAX_HARDWARE_BRIGHTNESS) / 255;\n    }\n\n    private boolean isSdkPresent() {\n        try {\n            Class.forName(CLASS_MANAGER);\n            return true;\n        } catch (Throwable t) {\n            return false;\n        }\n    }\n\n    private boolean isNothingHardwareDevice() {\n        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase(Locale.ROOT) : \"\";\n        String brand = Build.BRAND != null ? Build.BRAND.toLowerCase(Locale.ROOT) : \"\";\n        return manufacturer.contains(\"nothing\") || brand.contains(\"nothing\");\n    }\n\n    private boolean checkHardwareSupport() {\n        if (Build.VERSION.SDK_INT < 33 || !isSdkPresent() || !isNothingHardwareDevice()) {\n            return false;\n        }\n        int detectedLen = readCommonMatrixLength();\n        matrixSize = (detectedLen >= 5 && detectedLen <= 64) ? detectedLen : DEFAULT_MATRIX_SIZE;\n        String modelUpper = Build.MODEL != null ? Build.MODEL.toUpperCase(Locale.ROOT) : \"\";\n        return modelUpper.contains(\"A024\")\n            || modelUpper.contains(\"A069P\")\n            || invokeCommonBoolean(\"is23112\")\n            || invokeCommonBoolean(\"is25111p\")\n            || detectedLen > 0\n            || hasNothingPackage(\"com.nothing.thirdparty\")\n            || hasNothingPackage(\"com.nothing.glyph\");\n    }\n\n    private int readCommonMatrixLength() {\n        try {\n            Class<?> commonCls = Class.forName(CLASS_COMMON);\n            Method m = commonCls.getMethod(\"getDeviceMatrixLength\");\n            Object res = m.invoke(null);\n            if (res instanceof Number) return ((Number) res).intValue();\n        } catch (Throwable ignored) {}\n        return -1;\n    }\n\n    private boolean invokeCommonBoolean(String methodName) {\n        try {\n            Class<?> commonCls = Class.forName(CLASS_COMMON);\n            Method m = commonCls.getMethod(methodName);\n            return Boolean.TRUE.equals(m.invoke(null));\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private boolean hasNothingPackage(String packageName) {\n        try {\n            Context ctx = getContext();\n            if (ctx == null) return false;\n            ctx.getPackageManager().getPackageInfo(packageName, 0);\n            return true;\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private String resolveDeviceTarget() {\n        boolean is25111p = invokeCommonBoolean(\"is25111p\");\n        String fieldName = is25111p ? \"DEVICE_25111p\" : \"DEVICE_23112\";\n        String fallback = is25111p ? \"A069P\" : \"A024\";\n        try {\n            Class<?> glyphCls = Class.forName(CLASS_GLYPH);\n            Field f = glyphCls.getField(fieldName);\n            Object val = f.get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    @PluginMethod\n    public void isSupported(PluginCall call) {\n        boolean supported = checkHardwareSupport();\n        JSObject ret = new JSObject();\n        ret.put(\"supported\", supported);\n        ret.put(\"matrixSize\", matrixSize);\n        ret.put(\"sdkPresent\", isSdkPresent());\n        ret.put(\"isNothingDevice\", isNothingHardwareDevice());\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void init(PluginCall call) {\n        if (!checkHardwareSupport()) {\n            JSObject ret = new JSObject();\n            ret.put(\"initialized\", false);\n            ret.put(\"supported\", false);\n            ret.put(\"matrixSize\", matrixSize);\n            call.resolve(ret);\n            return;\n        }\n        if (serviceConnected && managerInstance != null) {\n            JSObject ret = new JSObject();\n            ret.put(\"initialized\", true);\n            ret.put(\"supported\", true);\n            ret.put(\"matrixSize\", matrixSize);\n            call.resolve(ret);\n            return;\n        }\n        final AtomicBoolean resolved = new AtomicBoolean(false);\n        final Handler mainHandler = new Handler(Looper.getMainLooper());\n        try {\n            Context appContext = getContext().getApplicationContext();\n            Class<?> managerCls = Class.forName(CLASS_MANAGER);\n            Class<?> callbackCls = Class.forName(CLASS_CALLBACK);\n            Method getInstanceMethod = managerCls.getMethod(\"getInstance\", Context.class);\n            managerInstance = getInstanceMethod.invoke(null, appContext);\n            if (managerInstance == null) {\n                JSObject ret = new JSObject();\n                ret.put(\"initialized\", false);\n                ret.put(\"supported\", true);\n                call.resolve(ret);\n                return;\n            }\n            callbackProxy = Proxy.newProxyInstance(\n                callbackCls.getClassLoader(),\n                new Class<?>[]{callbackCls},\n                (proxy, method, args) -> {\n                    String name = method.getName();\n                    if (\"onServiceConnected\".equals(name)) {\n                        serviceConnected = true;\n                        try {\n                            Method registerMethod = managerCls.getMethod(\"register\", String.class);\n                            registerMethod.invoke(managerInstance, resolveDeviceTarget());\n                        } catch (Throwable t) {\n                            Log.e(TAG, \"register failed\", t);\n                        }\n                        if (resolved.compareAndSet(false, true)) {\n                            JSObject ret = new JSObject();\n                            ret.put(\"initialized\", true);\n                            ret.put(\"supported\", true);\n                            ret.put(\"matrixSize\", matrixSize);\n                            call.resolve(ret);\n                        }\n                        return null;\n                    } else if (\"onServiceDisconnected\".equals(name)) {\n                        serviceConnected = false;\n                        return null;\n                    } else if (\"equals\".equals(name)) {\n                        return args != null && args.length > 0 && proxy == args[0];\n                    } else if (\"hashCode\".equals(name)) {\n                        return System.identityHashCode(proxy);\n                    } else if (\"toString\".equals(name)) {\n                        return \"GlyphMatrixCallbackProxy\";\n                    }\n                    return null;\n                }\n            );\n            mainHandler.postDelayed(() -> {\n                if (resolved.compareAndSet(false, true)) {\n                    JSObject ret = new JSObject();\n                    ret.put(\"initialized\", serviceConnected);\n                    ret.put(\"supported\", true);\n                    ret.put(\"matrixSize\", matrixSize);\n                    call.resolve(ret);\n                }\n            }, INIT_TIMEOUT_MS);\n            Method initMethod = managerCls.getMethod(\"init\", callbackCls);\n            initMethod.invoke(managerInstance, callbackProxy);\n        } catch (Throwable t) {\n            if (resolved.compareAndSet(false, true)) {\n                JSObject ret = new JSObject();\n                ret.put(\"initialized\", false);\n                ret.put(\"supported\", true);\n                call.resolve(ret);\n            }\n        }\n    }\n\n    @PluginMethod\n    public void setFrame(PluginCall call) {\n        JSArray pixels = call.getArray(\"pixels\");\n        if (pixels == null || !serviceConnected || managerInstance == null) {\n            JSObject ret = new JSObject();\n            ret.put(\"rendered\", false);\n            call.resolve(ret);\n            return;\n        }\n        int total = matrixSize * matrixSize;\n        int[] frame = new int[total];\n        int len = Math.min(pixels.length(), total);\n        for (int i = 0; i < len; i++) {\n            try {\n                frame[i] = toHardwareBrightness(pixels.getInt(i));\n            } catch (Throwable ignored) {\n                frame[i] = 0;\n            }\n        }\n        boolean rendered = invokeSetFrame(frame);\n        JSObject ret = new JSObject();\n        ret.put(\"rendered\", rendered);\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void clear(PluginCall call) {\n        if (serviceConnected && managerInstance != null) {\n            try {\n                managerInstance.getClass().getMethod(\"turnOff\").invoke(managerInstance);\n            } catch (Throwable ignored) {\n                invokeSetFrame(new int[matrixSize * matrixSize]);\n            }\n        }\n        JSObject ret = new JSObject();\n        ret.put(\"cleared\", true);\n        call.resolve(ret);\n    }\n\n    @PluginMethod\n    public void openToysManager(PluginCall call) {\n        boolean opened = false;\n        try {\n            Context ctx = getContext();\n            if (ctx != null) {\n                Intent intent = new Intent();\n                intent.setComponent(new ComponentName(\n                    \"com.nothing.thirdparty\",\n                    \"com.nothing.thirdparty.matrix.toys.manager.ToysManagerActivity\"\n                ));\n                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);\n                ctx.startActivity(intent);\n                opened = true;\n            }\n        } catch (Throwable ignored) {\n            opened = false;\n        }\n        JSObject ret = new JSObject();\n        ret.put(\"opened\", opened);\n        call.resolve(ret);\n    }\n\n    private boolean invokeSetFrame(int[] frame) {\n        if (!serviceConnected || managerInstance == null) return false;\n        try {\n            Class<?> managerCls = managerInstance.getClass();\n            try {\n                managerCls.getMethod(\"setAppMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n                return true;\n            } catch (NoSuchMethodException ignored) {\n                managerCls.getMethod(\"setMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n                return true;\n            }\n        } catch (Throwable t) {\n            return false;\n        }\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWMeteoGlyphToyService.java'), "package be.dualsfwshield.dfwmeteo;\n\nimport android.app.Service;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.SharedPreferences;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.os.Handler;\nimport android.os.IBinder;\nimport android.os.Looper;\nimport android.os.Message;\nimport android.os.Messenger;\nimport android.os.VibrationEffect;\nimport android.os.Vibrator;\nimport android.os.VibratorManager;\nimport android.util.Log;\nimport java.lang.reflect.Field;\nimport java.lang.reflect.Method;\nimport java.lang.reflect.Proxy;\nimport java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.List;\nimport java.util.Locale;\nimport org.json.JSONArray;\nimport org.json.JSONObject;\n\npublic class DFWMeteoGlyphToyService extends Service {\n\n    private static final String TAG = \"DFWMeteoGlyphToyService\";\n    private static final String PREFS_NAME = \"dfwmeteo_widget\";\n    private static final String CLASS_MANAGER = \"com.nothing.ketchum.GlyphMatrixManager\";\n    private static final String CLASS_CALLBACK = \"com.nothing.ketchum.GlyphMatrixManager$Callback\";\n    private static final String CLASS_GLYPH = \"com.nothing.ketchum.Glyph\";\n    private static final String CLASS_COMMON = \"com.nothing.ketchum.Common\";\n    private static final String CLASS_TOY = \"com.nothing.ketchum.GlyphToy\";\n    private static final int MAX_HARDWARE_BRIGHTNESS = 4095;\n    private static final List<String> DEFAULT_MODES = Arrays.asList(\"temp\", \"range\", \"rain\", \"wind\");\n\n    private Object managerInstance = null;\n    private Object callbackProxy = null;\n    private volatile boolean serviceConnected = false;\n    private volatile int matrixSize = 25;\n    private int currentModeIndex = 0;\n\n    private final int msgGlyphToy = readToyInt(\"MSG_GLYPH_TOY\", 1);\n    private final String keyToyData = readToyString(\"MSG_GLYPH_TOY_DATA\", \"data\");\n    private final String eventChange = readToyString(\"EVENT_CHANGE\", \"change\");\n    private final String eventAod = readToyString(\"EVENT_AOD\", \"aod\");\n    private final String eventActionDown = readToyString(\"EVENT_ACTION_DOWN\", \"action_down\");\n\n    private final Handler serviceHandler = new Handler(Looper.getMainLooper()) {\n        @Override\n        public void handleMessage(Message msg) {\n            if (msg.what == msgGlyphToy) {\n                Bundle bundle = msg.getData();\n                String event = bundle != null ? bundle.getString(keyToyData, \"\") : \"\";\n                if (eventChange.equals(event)) {\n                    triggerHaptic(VibrationEffect.EFFECT_HEAVY_CLICK, 35L);\n                    SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);\n                    List<String> modes = parseGlyphModes(readJson(prefs));\n                    currentModeIndex = (currentModeIndex + 1) % modes.size();\n                    renderCurrentMode();\n                } else if (eventActionDown.equals(event)) {\n                    triggerHaptic(VibrationEffect.EFFECT_TICK, 15L);\n                } else if (eventAod.equals(event)) {\n                    renderCurrentMode();\n                }\n            } else {\n                super.handleMessage(msg);\n            }\n        }\n    };\n\n    private final Messenger serviceMessenger = new Messenger(serviceHandler);\n\n    @Override\n    public IBinder onBind(Intent intent) {\n        initGlyphManager();\n        return serviceMessenger.getBinder();\n    }\n\n    @Override\n    public boolean onUnbind(Intent intent) {\n        shutdownGlyphManager();\n        return false;\n    }\n\n    @Override\n    public void onDestroy() {\n        shutdownGlyphManager();\n        super.onDestroy();\n    }\n\n    private void initGlyphManager() {\n        if (Build.VERSION.SDK_INT < 33) return;\n        try {\n            int detected = readCommonMatrixLength();\n            if (detected >= 5 && detected <= 64) matrixSize = detected;\n            Class<?> managerCls = Class.forName(CLASS_MANAGER);\n            Class<?> callbackCls = Class.forName(CLASS_CALLBACK);\n            managerInstance = managerCls.getMethod(\"getInstance\", Context.class).invoke(null, getApplicationContext());\n            if (managerInstance == null) return;\n            callbackProxy = Proxy.newProxyInstance(\n                callbackCls.getClassLoader(),\n                new Class<?>[]{callbackCls},\n                (proxy, method, args) -> {\n                    String name = method.getName();\n                    if (\"onServiceConnected\".equals(name)) {\n                        serviceConnected = true;\n                        try {\n                            managerCls.getMethod(\"register\", String.class).invoke(managerInstance, resolveDeviceTarget());\n                        } catch (Throwable t) {\n                            Log.e(TAG, \"register failed\", t);\n                        }\n                        renderCurrentMode();\n                        triggerHaptic(VibrationEffect.EFFECT_TICK, 12L);\n                        return null;\n                    } else if (\"onServiceDisconnected\".equals(name)) {\n                        serviceConnected = false;\n                        return null;\n                    } else if (\"equals\".equals(name)) {\n                        return args != null && args.length > 0 && proxy == args[0];\n                    } else if (\"hashCode\".equals(name)) {\n                        return System.identityHashCode(proxy);\n                    } else if (\"toString\".equals(name)) {\n                        return TAG + \"Callback\";\n                    }\n                    return null;\n                }\n            );\n            managerCls.getMethod(\"init\", callbackCls).invoke(managerInstance, callbackProxy);\n        } catch (Throwable t) {\n            Log.e(TAG, \"initGlyphManager failed\", t);\n        }\n    }\n\n    private void shutdownGlyphManager() {\n        if (managerInstance != null) {\n            try { managerInstance.getClass().getMethod(\"turnOff\").invoke(managerInstance); } catch (Throwable ignored) {}\n            try { managerInstance.getClass().getMethod(\"unInit\").invoke(managerInstance); } catch (Throwable ignored) {}\n        }\n        serviceConnected = false;\n        managerInstance = null;\n        callbackProxy = null;\n    }\n\n    private void triggerHaptic(int predefinedEffect, long fallbackMs) {\n        try {\n            Vibrator vibrator = null;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {\n                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);\n                if (vm != null) vibrator = vm.getDefaultVibrator();\n            } else {\n                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);\n            }\n            if (vibrator == null || !vibrator.hasVibrator()) return;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {\n                vibrator.vibrate(VibrationEffect.createPredefined(predefinedEffect));\n            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {\n                vibrator.vibrate(VibrationEffect.createOneShot(fallbackMs, VibrationEffect.DEFAULT_AMPLITUDE));\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private JSONObject readJson(SharedPreferences prefs) {\n        String jsonStr = prefs.getString(\"widget_data_json\", \"\");\n        if (jsonStr == null || jsonStr.isEmpty()) return null;\n        try { return new JSONObject(jsonStr); } catch (Throwable ignored) { return null; }\n    }\n\n    private List<String> parseGlyphModes(JSONObject json) {\n        if (json == null) return DEFAULT_MODES;\n        JSONArray arr = json.optJSONArray(\"glyph_modes\");\n        if (arr == null || arr.length() == 0) return DEFAULT_MODES;\n        List<String> modes = new ArrayList<>();\n        for (int i = 0; i < arr.length(); i++) {\n            String m = arr.optString(i, \"\");\n            if ((\"temp\".equals(m) || \"range\".equals(m) || \"rain\".equals(m) || \"wind\".equals(m)) && !modes.contains(m)) modes.add(m);\n        }\n        return modes.isEmpty() ? DEFAULT_MODES : modes;\n    }\n\n    private void renderCurrentMode() {\n        if (!serviceConnected || managerInstance == null) return;\n        int size = matrixSize;\n        int[] frame = new int[size * size];\n        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);\n        JSONObject json = readJson(prefs);\n        List<String> modes = parseGlyphModes(json);\n        int safeIdx = ((currentModeIndex % modes.size()) + modes.size()) % modes.size();\n        currentModeIndex = safeIdx;\n        String activeMode = modes.get(safeIdx);\n\n        renderModeFrame(frame, size, activeMode, json, prefs);\n        applyCircularMask(frame, size);\n        pushFrame(frame);\n    }\n\n    \n    private void renderModeFrame(int[] frame, int size, String mode, JSONObject json, SharedPreferences prefs) {\n        String temp = prefs.getString(\"temp\", \"--\");\n        String highLow = prefs.getString(\"highLow\", \"0/0\");\n        String precip = prefs.getString(\"precipProb\", \"0%\");\n        String wind = prefs.getString(\"wind\", \"0\");\n        int code = prefs.getInt(\"code\", 0);\n\n        if (\"range\".equals(mode)) {\n            drawTextCentered(frame, size, \"HI/LO\", 3, 180);\n            String clean = highLow.replaceAll(\"[^0-9./-]\", \"\");\n            if (clean.isEmpty()) clean = \"--\";\n            if (clean.length() > 6) clean = clean.substring(0, 6);\n            drawTextCentered(frame, size, clean, 10, 255);\n            drawBar(frame, size, 17, 0.65);\n        } else if (\"rain\".equals(mode)) {\n            drawTextCentered(frame, size, \"RAIN\", 3, 180);\n            String clean = precip.replaceAll(\"[^0-9%]\", \"\");\n            if (clean.isEmpty()) clean = \"0%\";\n            drawTextCentered(frame, size, clean, 10, 255);\n            int pct = 0;\n            try { pct = Integer.parseInt(clean.replace(\"%\", \"\")); } catch (Throwable ignored) {}\n            drawBar(frame, size, 17, pct / 100.0);\n        } else if (\"wind\".equals(mode)) {\n            drawTextCentered(frame, size, \"WIND\", 3, 180);\n            String clean = wind.replaceAll(\"[^0-9.]\", \"\");\n            if (clean.isEmpty()) clean = \"0\";\n            if (clean.length() > 5) clean = clean.substring(0, 5);\n            drawTextCentered(frame, size, clean, 10, 255);\n            drawTextCentered(frame, size, \"KMH\", 17, 160);\n        } else {\n            // Pixel sun/cloud/rain icon at top\n            int mid = size / 2;\n            if (code == 0) {\n                for (int dy = -2; dy <= 2; dy++) {\n                    for (int dx = -2; dx <= 2; dx++) {\n                        if (dx * dx + dy * dy <= 5) setPixel(frame, size, mid + dx, 5 + dy, 255);\n                    }\n                }\n            } else {\n                for (int dx = -3; dx <= 3; dx++) setPixel(frame, size, mid + dx, 6, 220);\n                for (int dx = -2; dx <= 2; dx++) setPixel(frame, size, mid + dx, 5, 220);\n                if (code >= 51) {\n                    setPixel(frame, size, mid - 2, 8, 170);\n                    setPixel(frame, size, mid, 8, 170);\n                    setPixel(frame, size, mid + 2, 8, 170);\n                }\n            }\n            String cleanTemp = temp.replaceAll(\"[^0-9-]\", \"\");\n            if (cleanTemp.isEmpty()) cleanTemp = \"--\";\n            drawTextCentered(frame, size, cleanTemp + \"C\", 12, 255);\n        }\n    }\n\n    private void drawBar(int[] frame, int size, int y, double ratio) {\n        int x0 = 5;\n        int x1 = size - 6;\n        int w = x1 - x0 + 1;\n        int filled = (int) Math.round(Math.max(0.0, Math.min(1.0, ratio)) * w);\n        for (int i = 0; i < w; i++) {\n            int br = i < filled ? 255 : 48;\n            setPixel(frame, size, x0 + i, y, br);\n            setPixel(frame, size, x0 + i, y + 1, br);\n        }\n    }\n\n    private void drawTextCentered(int[] frame, int size, String rawText, int startY, int brightness) {\n        if (rawText == null) return;\n        String text = rawText.toUpperCase(Locale.US);\n        int totalW = 0;\n        for (int i = 0; i < text.length(); i++) {\n            totalW += getGlyphWidth(text.charAt(i)) + (i < text.length() - 1 ? 1 : 0);\n        }\n        int curX = (size - totalW) / 2;\n        for (int i = 0; i < text.length(); i++) {\n            char c = text.charAt(i);\n            int[] glyph = getGlyph3x5(c);\n            int gw = getGlyphWidth(c);\n            for (int row = 0; row < 5; row++) {\n                int bits = glyph[row];\n                for (int col = 0; col < gw; col++) {\n                    if (((bits >> (gw - 1 - col)) & 1) == 1) {\n                        setPixel(frame, size, curX + col, startY + row, brightness);\n                    }\n                }\n            }\n            curX += gw + 1;\n        }\n    }\n\n    private int getGlyphWidth(char c) {\n        return (c == '.' || c == ':' || c == '!' || c == 'I') ? 1 : (c == ' ' ? 2 : 3);\n    }\n\n    private int[] getGlyph3x5(char c) {\n        switch (c) {\n            case '0': return new int[]{7, 5, 5, 5, 7};\n            case '1': return new int[]{2, 6, 2, 2, 7};\n            case '2': return new int[]{7, 1, 7, 4, 7};\n            case '3': return new int[]{7, 1, 7, 1, 7};\n            case '4': return new int[]{5, 5, 7, 1, 1};\n            case '5': return new int[]{7, 4, 7, 1, 7};\n            case '6': return new int[]{7, 4, 7, 5, 7};\n            case '7': return new int[]{7, 1, 1, 2, 2};\n            case '8': return new int[]{7, 5, 7, 5, 7};\n            case '9': return new int[]{7, 5, 7, 1, 7};\n            case 'A': return new int[]{2, 5, 7, 5, 5};\n            case 'B': return new int[]{6, 5, 6, 5, 6};\n            case 'C': return new int[]{7, 4, 4, 4, 7};\n            case 'D': return new int[]{6, 5, 5, 5, 6};\n            case 'E': return new int[]{7, 4, 6, 4, 7};\n            case 'F': return new int[]{7, 4, 6, 4, 4};\n            case 'G': return new int[]{7, 4, 5, 5, 7};\n            case 'H': return new int[]{5, 5, 7, 5, 5};\n            case 'I': return new int[]{1, 1, 1, 1, 1};\n            case 'J': return new int[]{1, 1, 1, 5, 7};\n            case 'K': return new int[]{5, 5, 6, 5, 5};\n            case 'L': return new int[]{4, 4, 4, 4, 7};\n            case 'M': return new int[]{5, 7, 7, 5, 5};\n            case 'N': return new int[]{5, 7, 7, 7, 5};\n            case 'O': return new int[]{7, 5, 5, 5, 7};\n            case 'P': return new int[]{7, 5, 7, 4, 4};\n            case 'Q': return new int[]{7, 5, 5, 7, 1};\n            case 'R': return new int[]{7, 5, 6, 5, 5};\n            case 'S': return new int[]{7, 4, 7, 1, 7};\n            case 'T': return new int[]{7, 2, 2, 2, 2};\n            case 'U': return new int[]{5, 5, 5, 5, 7};\n            case 'V': return new int[]{5, 5, 5, 2, 2};\n            case 'W': return new int[]{5, 5, 7, 7, 5};\n            case 'X': return new int[]{5, 5, 2, 5, 5};\n            case 'Y': return new int[]{5, 5, 2, 2, 2};\n            case 'Z': return new int[]{7, 1, 2, 4, 7};\n            case '.': return new int[]{0, 0, 0, 0, 1};\n            case ':': return new int[]{0, 1, 0, 1, 0};\n            case '+': return new int[]{0, 2, 7, 2, 0};\n            case '-': return new int[]{0, 0, 7, 0, 0};\n            case '%': return new int[]{5, 1, 2, 4, 5};\n            case '/': return new int[]{1, 1, 2, 4, 4};\n            case '!': return new int[]{1, 1, 1, 0, 1};\n            case '?': return new int[]{7, 1, 2, 0, 2};\n            default:  return new int[]{0, 0, 0, 0, 0};\n        }\n    }\n\n    private void setPixel(int[] frame, int size, int x, int y, int brightness) {\n        if (x >= 0 && x < size && y >= 0 && y < size) {\n            int clamped = Math.max(0, Math.min(255, brightness));\n            frame[y * size + x] = (clamped * MAX_HARDWARE_BRIGHTNESS) / 255;\n        }\n    }\n\n    private void applyCircularMask(int[] frame, int size) {\n        double center = (size - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < size; y++) {\n            for (int x = 0; x < size; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) frame[y * size + x] = 0;\n            }\n        }\n    }\n\n    private void pushFrame(int[] frame) {\n        if (!serviceConnected || managerInstance == null) return;\n        try {\n            Class<?> cls = managerInstance.getClass();\n            try {\n                cls.getMethod(\"setMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n            } catch (NoSuchMethodException ignored) {\n                cls.getMethod(\"setAppMatrixFrame\", int[].class).invoke(managerInstance, new Object[]{frame});\n            }\n        } catch (Throwable t) {\n            Log.e(TAG, \"pushFrame failed\", t);\n        }\n    }\n\n    private String resolveDeviceTarget() {\n        boolean is25111p = invokeCommonBoolean(\"is25111p\");\n        String fieldName = is25111p ? \"DEVICE_25111p\" : \"DEVICE_23112\";\n        String fallback = is25111p ? \"A069P\" : \"A024\";\n        try {\n            Object val = Class.forName(CLASS_GLYPH).getField(fieldName).get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    private int readCommonMatrixLength() {\n        try {\n            Object res = Class.forName(CLASS_COMMON).getMethod(\"getDeviceMatrixLength\").invoke(null);\n            if (res instanceof Number) return ((Number) res).intValue();\n        } catch (Throwable ignored) {}\n        return -1;\n    }\n\n    private boolean invokeCommonBoolean(String methodName) {\n        try {\n            return Boolean.TRUE.equals(Class.forName(CLASS_COMMON).getMethod(methodName).invoke(null));\n        } catch (Throwable ignored) {\n            return false;\n        }\n    }\n\n    private static int readToyInt(String fieldName, int fallback) {\n        try {\n            Object val = Class.forName(CLASS_TOY).getField(fieldName).get(null);\n            if (val instanceof Number) return ((Number) val).intValue();\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n\n    private static String readToyString(String fieldName, String fallback) {\n        try {\n            Object val = Class.forName(CLASS_TOY).getField(fieldName).get(null);\n            if (val instanceof String && !((String) val).isEmpty()) return (String) val;\n        } catch (Throwable ignored) {}\n        return fallback;\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(JAVA_DIR, 'DFWMeteoGlyphWidgetProvider.java'), "package be.dualsfwshield.dfwmeteo;\n\nimport android.app.PendingIntent;\nimport android.appwidget.AppWidgetManager;\nimport android.appwidget.AppWidgetProvider;\nimport android.content.ComponentName;\nimport android.content.Context;\nimport android.content.Intent;\nimport android.content.SharedPreferences;\nimport android.graphics.Bitmap;\nimport android.graphics.Canvas;\nimport android.graphics.Color;\nimport android.graphics.Paint;\nimport android.graphics.RadialGradient;\nimport android.graphics.Shader;\nimport android.graphics.drawable.Icon;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.os.VibrationEffect;\nimport android.os.Vibrator;\nimport android.os.VibratorManager;\nimport android.widget.RemoteViews;\nimport java.io.ByteArrayOutputStream;\nimport java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.List;\nimport java.util.Locale;\nimport org.json.JSONArray;\nimport org.json.JSONObject;\n\npublic class DFWMeteoGlyphWidgetProvider extends AppWidgetProvider {\n\n    private static final String PREFS_NAME = \"dfwmeteo_widget\";\n    private static final String PREF_MODE_PREFIX = \"glyph_widget_mode_\";\n    private static final String ACTION_GLYPH_CYCLE = \"be.dualsfwshield.dfwmeteo.ACTION_GLYPH_CYCLE\";\n    private static final int MATRIX_SIZE = 25;\n    private static final List<String> DEFAULT_MODES = Arrays.asList(\"temp\", \"range\", \"rain\", \"wind\");\n\n    public static void updateAllWidgets(Context context) {\n        AppWidgetManager mgr = AppWidgetManager.getInstance(context);\n        if (mgr == null) return;\n        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, DFWMeteoGlyphWidgetProvider.class));\n        if (ids != null && ids.length > 0) {\n            new DFWMeteoGlyphWidgetProvider().onUpdate(context, mgr, ids);\n        }\n    }\n\n    @Override\n    public void onReceive(Context context, Intent intent) {\n        super.onReceive(context, intent);\n        if (intent != null && ACTION_GLYPH_CYCLE.equals(intent.getAction())) {\n            int appWidgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);\n            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {\n                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);\n                List<String> modes = parseGlyphModes(readJson(prefs));\n                int cur = prefs.getInt(PREF_MODE_PREFIX + appWidgetId, 0);\n                int next = ((cur + 1) % modes.size() + modes.size()) % modes.size();\n                prefs.edit().putInt(PREF_MODE_PREFIX + appWidgetId, next).apply();\n                triggerTapHaptic(context);\n                updateWidget(context, AppWidgetManager.getInstance(context), appWidgetId, null);\n            }\n        }\n    }\n\n    @Override\n    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {\n        for (int appWidgetId : appWidgetIds) {\n            updateWidget(context, appWidgetManager, appWidgetId, null);\n        }\n    }\n\n    @Override\n    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {\n        updateWidget(context, appWidgetManager, appWidgetId, newOptions);\n    }\n\n    @Override\n    public void onDeleted(Context context, int[] appWidgetIds) {\n        SharedPreferences.Editor ed = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit();\n        for (int id : appWidgetIds) ed.remove(PREF_MODE_PREFIX + id);\n        ed.apply();\n    }\n\n    private void updateWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle optionsOverride) {\n        try {\n            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);\n            Bundle options = optionsOverride != null ? optionsOverride : appWidgetManager.getAppWidgetOptions(appWidgetId);\n            float density = context.getResources().getDisplayMetrics().density;\n            int minW = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 180));\n            int minH = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180));\n            int maxW = Math.max(minW, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW));\n            int maxH = Math.max(minH, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH));\n            int dialDp = Math.max(Math.min(minW, maxH), Math.min(maxW, minH));\n            int sizePx = Math.max(560, Math.min(840, Math.round(dialDp * density)));\n\n            JSONObject json = readJson(prefs);\n            List<String> modes = parseGlyphModes(json);\n            int rawIdx = prefs.getInt(PREF_MODE_PREFIX + appWidgetId, 0);\n            int modeIdx = ((rawIdx % modes.size()) + modes.size()) % modes.size();\n            String activeMode = modes.get(modeIdx);\n\n            int[] pixels = new int[MATRIX_SIZE * MATRIX_SIZE];\n            boolean[] accentMask = new boolean[MATRIX_SIZE * MATRIX_SIZE];\n            renderModeFrame(pixels, MATRIX_SIZE, activeMode, json, prefs);\n            applyCircularMask(pixels, accentMask, MATRIX_SIZE);\n\n            Bitmap dialBitmap = renderDialBitmap(pixels, accentMask, modeIdx, modes.size(), sizePx);\n            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmeteo_glyph);\n            setHighResBitmap(views, R.id.glyph_widget_canvas, dialBitmap);\n\n            Intent cycleIntent = new Intent(context, DFWMeteoGlyphWidgetProvider.class);\n            cycleIntent.setAction(ACTION_GLYPH_CYCLE);\n            cycleIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);\n            PendingIntent cyclePi = PendingIntent.getBroadcast(\n                context,\n                4400 + (appWidgetId & 0x0FFF),\n                cycleIntent,\n                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE\n            );\n            views.setOnClickPendingIntent(R.id.glyph_widget_canvas, cyclePi);\n\n            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());\n            if (launchIntent != null) {\n                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);\n                PendingIntent openPi = PendingIntent.getActivity(\n                    context,\n                    4302,\n                    launchIntent,\n                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE\n                );\n                views.setOnClickPendingIntent(R.id.glyph_widget_open_btn, openPi);\n            }\n\n            try {\n                appWidgetManager.updateAppWidget(appWidgetId, views);\n            } catch (Throwable t) {\n                RemoteViews fallback = new RemoteViews(context.getPackageName(), R.layout.widget_dfwmeteo_glyph);\n                fallback.setImageViewResource(R.id.glyph_widget_canvas, R.drawable.ic_glyph_toy_dfwmeteo);\n                fallback.setOnClickPendingIntent(R.id.glyph_widget_canvas, cyclePi);\n                appWidgetManager.updateAppWidget(appWidgetId, fallback);\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private Bitmap renderDialBitmap(int[] pixels, boolean[] accentMask, int modeIndex, int modeCount, int sizePx) {\n        Bitmap bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888);\n        Canvas canvas = new Canvas(bmp);\n        float s = sizePx / 420f;\n        float cx = sizePx / 2f;\n        float cy = sizePx / 2f;\n        float outerR = sizePx / 2f - 4f * s;\n\n        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        bgPaint.setShader(new RadialGradient(\n            cx, cy - outerR * 0.12f, outerR,\n            new int[]{Color.parseColor(\"#1D2129\"), Color.parseColor(\"#0D0F13\")},\n            new float[]{0f, 1f},\n            Shader.TileMode.CLAMP\n        ));\n        canvas.drawCircle(cx, cy, outerR, bgPaint);\n\n        Paint rimPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        rimPaint.setStyle(Paint.Style.STROKE);\n        rimPaint.setStrokeWidth(2.2f * s);\n        rimPaint.setColor(Color.argb(64, 255, 255, 255));\n        canvas.drawCircle(cx, cy, outerR - 1.5f * s, rimPaint);\n\n        float gridSpan = sizePx * 0.78f;\n        float cell = gridSpan / MATRIX_SIZE;\n        float startX = (sizePx - gridSpan) / 2f;\n        float startY = (sizePx - gridSpan) / 2f;\n        float dotR = cell * 0.36f;\n\n        Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n        int accentColor = Color.parseColor(\"#D71920\");\n\n        double center = (MATRIX_SIZE - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < MATRIX_SIZE; y++) {\n            for (int x = 0; x < MATRIX_SIZE; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) continue;\n                int br = Math.max(0, Math.min(255, pixels[y * MATRIX_SIZE + x]));\n                float px = startX + (x + 0.5f) * cell;\n                float py = startY + (y + 0.5f) * cell;\n                if (br > 18) {\n                    dotPaint.setColor(accentMask[y * MATRIX_SIZE + x] ? accentColor : Color.argb(br, 245, 248, 255));\n                } else {\n                    dotPaint.setColor(Color.argb(26, 255, 255, 255));\n                }\n                canvas.drawCircle(px, py, dotR, dotPaint);\n            }\n        }\n\n        if (modeCount > 1) {\n            Paint indPaint = new Paint(Paint.ANTI_ALIAS_FLAG);\n            float halfSpan = (modeCount - 1) / 2f;\n            for (int m = 0; m < modeCount; m++) {\n                float mx = cx + (m - halfSpan) * (12f * s);\n                float my = sizePx - (18f * s);\n                boolean active = (m == modeIndex);\n                indPaint.setColor(active ? Color.parseColor(\"#FF3030\") : Color.argb(75, 255, 255, 255));\n                canvas.drawCircle(mx, my, active ? 3.2f * s : 1.8f * s, indPaint);\n            }\n        }\n        return bmp;\n    }\n\n    private void setHighResBitmap(RemoteViews views, int viewId, Bitmap bitmap) {\n        try {\n            ByteArrayOutputStream png = new ByteArrayOutputStream();\n            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png);\n            byte[] bytes = png.toByteArray();\n            if (bytes.length > 160_000) {\n                ByteArrayOutputStream webp = new ByteArrayOutputStream();\n                Bitmap.CompressFormat fmt = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R\n                    ? Bitmap.CompressFormat.WEBP_LOSSY\n                    : Bitmap.CompressFormat.WEBP;\n                bitmap.compress(fmt, 88, webp);\n                bytes = webp.toByteArray();\n            }\n            views.setImageViewIcon(viewId, Icon.createWithData(bytes, 0, bytes.length));\n        } finally {\n            bitmap.recycle();\n        }\n    }\n\n    private void triggerTapHaptic(Context context) {\n        try {\n            Vibrator vibrator = null;\n            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {\n                VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);\n                if (vm != null) vibrator = vm.getDefaultVibrator();\n            } else {\n                vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);\n            }\n            if (vibrator != null && vibrator.hasVibrator() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {\n                vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK));\n            }\n        } catch (Throwable ignored) {}\n    }\n\n    private JSONObject readJson(SharedPreferences prefs) {\n        String jsonStr = prefs.getString(\"widget_data_json\", \"\");\n        if (jsonStr == null || jsonStr.isEmpty()) return null;\n        try { return new JSONObject(jsonStr); } catch (Throwable ignored) { return null; }\n    }\n\n    private List<String> parseGlyphModes(JSONObject json) {\n        if (json == null) return DEFAULT_MODES;\n        JSONArray arr = json.optJSONArray(\"glyph_modes\");\n        if (arr == null || arr.length() == 0) return DEFAULT_MODES;\n        List<String> modes = new ArrayList<>();\n        for (int i = 0; i < arr.length(); i++) {\n            String m = arr.optString(i, \"\");\n            if ((\"temp\".equals(m) || \"range\".equals(m) || \"rain\".equals(m) || \"wind\".equals(m)) && !modes.contains(m)) modes.add(m);\n        }\n        return modes.isEmpty() ? DEFAULT_MODES : modes;\n    }\n\n    \n    private void renderModeFrame(int[] frame, int size, String mode, JSONObject json, SharedPreferences prefs) {\n        String temp = prefs.getString(\"temp\", \"--\");\n        String highLow = prefs.getString(\"highLow\", \"0/0\");\n        String precip = prefs.getString(\"precipProb\", \"0%\");\n        String wind = prefs.getString(\"wind\", \"0\");\n        int code = prefs.getInt(\"code\", 0);\n\n        if (\"range\".equals(mode)) {\n            drawTextCentered(frame, size, \"HI/LO\", 3, 180);\n            String clean = highLow.replaceAll(\"[^0-9./-]\", \"\");\n            if (clean.isEmpty()) clean = \"--\";\n            if (clean.length() > 6) clean = clean.substring(0, 6);\n            drawTextCentered(frame, size, clean, 10, 255);\n            drawBar(frame, size, 17, 0.65);\n        } else if (\"rain\".equals(mode)) {\n            drawTextCentered(frame, size, \"RAIN\", 3, 180);\n            String clean = precip.replaceAll(\"[^0-9%]\", \"\");\n            if (clean.isEmpty()) clean = \"0%\";\n            drawTextCentered(frame, size, clean, 10, 255);\n            int pct = 0;\n            try { pct = Integer.parseInt(clean.replace(\"%\", \"\")); } catch (Throwable ignored) {}\n            drawBar(frame, size, 17, pct / 100.0);\n        } else if (\"wind\".equals(mode)) {\n            drawTextCentered(frame, size, \"WIND\", 3, 180);\n            String clean = wind.replaceAll(\"[^0-9.]\", \"\");\n            if (clean.isEmpty()) clean = \"0\";\n            if (clean.length() > 5) clean = clean.substring(0, 5);\n            drawTextCentered(frame, size, clean, 10, 255);\n            drawTextCentered(frame, size, \"KMH\", 17, 160);\n        } else {\n            // Pixel sun/cloud/rain icon at top\n            int mid = size / 2;\n            if (code == 0) {\n                for (int dy = -2; dy <= 2; dy++) {\n                    for (int dx = -2; dx <= 2; dx++) {\n                        if (dx * dx + dy * dy <= 5) setPixel(frame, size, mid + dx, 5 + dy, 255);\n                    }\n                }\n            } else {\n                for (int dx = -3; dx <= 3; dx++) setPixel(frame, size, mid + dx, 6, 220);\n                for (int dx = -2; dx <= 2; dx++) setPixel(frame, size, mid + dx, 5, 220);\n                if (code >= 51) {\n                    setPixel(frame, size, mid - 2, 8, 170);\n                    setPixel(frame, size, mid, 8, 170);\n                    setPixel(frame, size, mid + 2, 8, 170);\n                }\n            }\n            String cleanTemp = temp.replaceAll(\"[^0-9-]\", \"\");\n            if (cleanTemp.isEmpty()) cleanTemp = \"--\";\n            drawTextCentered(frame, size, cleanTemp + \"C\", 12, 255);\n        }\n    }\n\n    private void drawBar(int[] frame, int size, int y, double ratio) {\n        int x0 = 5;\n        int x1 = size - 6;\n        int w = x1 - x0 + 1;\n        int filled = (int) Math.round(Math.max(0.0, Math.min(1.0, ratio)) * w);\n        for (int i = 0; i < w; i++) {\n            int br = i < filled ? 255 : 48;\n            setPixel(frame, size, x0 + i, y, br);\n            setPixel(frame, size, x0 + i, y + 1, br);\n        }\n    }\n\n    private void drawTextCentered(int[] frame, int size, String rawText, int startY, int brightness) {\n        if (rawText == null) return;\n        String text = rawText.toUpperCase(Locale.US);\n        int totalW = 0;\n        for (int i = 0; i < text.length(); i++) {\n            totalW += getGlyphWidth(text.charAt(i)) + (i < text.length() - 1 ? 1 : 0);\n        }\n        int curX = (size - totalW) / 2;\n        for (int i = 0; i < text.length(); i++) {\n            char c = text.charAt(i);\n            int[] glyph = getGlyph3x5(c);\n            int gw = getGlyphWidth(c);\n            for (int row = 0; row < 5; row++) {\n                int bits = glyph[row];\n                for (int col = 0; col < gw; col++) {\n                    if (((bits >> (gw - 1 - col)) & 1) == 1) {\n                        setPixel(frame, size, curX + col, startY + row, brightness);\n                    }\n                }\n            }\n            curX += gw + 1;\n        }\n    }\n\n    private int getGlyphWidth(char c) {\n        return (c == '.' || c == ':' || c == '!' || c == 'I') ? 1 : (c == ' ' ? 2 : 3);\n    }\n\n    private int[] getGlyph3x5(char c) {\n        switch (c) {\n            case '0': return new int[]{7, 5, 5, 5, 7};\n            case '1': return new int[]{2, 6, 2, 2, 7};\n            case '2': return new int[]{7, 1, 7, 4, 7};\n            case '3': return new int[]{7, 1, 7, 1, 7};\n            case '4': return new int[]{5, 5, 7, 1, 1};\n            case '5': return new int[]{7, 4, 7, 1, 7};\n            case '6': return new int[]{7, 4, 7, 5, 7};\n            case '7': return new int[]{7, 1, 1, 2, 2};\n            case '8': return new int[]{7, 5, 7, 5, 7};\n            case '9': return new int[]{7, 5, 7, 1, 7};\n            case 'A': return new int[]{2, 5, 7, 5, 5};\n            case 'B': return new int[]{6, 5, 6, 5, 6};\n            case 'C': return new int[]{7, 4, 4, 4, 7};\n            case 'D': return new int[]{6, 5, 5, 5, 6};\n            case 'E': return new int[]{7, 4, 6, 4, 7};\n            case 'F': return new int[]{7, 4, 6, 4, 4};\n            case 'G': return new int[]{7, 4, 5, 5, 7};\n            case 'H': return new int[]{5, 5, 7, 5, 5};\n            case 'I': return new int[]{1, 1, 1, 1, 1};\n            case 'J': return new int[]{1, 1, 1, 5, 7};\n            case 'K': return new int[]{5, 5, 6, 5, 5};\n            case 'L': return new int[]{4, 4, 4, 4, 7};\n            case 'M': return new int[]{5, 7, 7, 5, 5};\n            case 'N': return new int[]{5, 7, 7, 7, 5};\n            case 'O': return new int[]{7, 5, 5, 5, 7};\n            case 'P': return new int[]{7, 5, 7, 4, 4};\n            case 'Q': return new int[]{7, 5, 5, 7, 1};\n            case 'R': return new int[]{7, 5, 6, 5, 5};\n            case 'S': return new int[]{7, 4, 7, 1, 7};\n            case 'T': return new int[]{7, 2, 2, 2, 2};\n            case 'U': return new int[]{5, 5, 5, 5, 7};\n            case 'V': return new int[]{5, 5, 5, 2, 2};\n            case 'W': return new int[]{5, 5, 7, 7, 5};\n            case 'X': return new int[]{5, 5, 2, 5, 5};\n            case 'Y': return new int[]{5, 5, 2, 2, 2};\n            case 'Z': return new int[]{7, 1, 2, 4, 7};\n            case '.': return new int[]{0, 0, 0, 0, 1};\n            case ':': return new int[]{0, 1, 0, 1, 0};\n            case '+': return new int[]{0, 2, 7, 2, 0};\n            case '-': return new int[]{0, 0, 7, 0, 0};\n            case '%': return new int[]{5, 1, 2, 4, 5};\n            case '/': return new int[]{1, 1, 2, 4, 4};\n            case '!': return new int[]{1, 1, 1, 0, 1};\n            case '?': return new int[]{7, 1, 2, 0, 2};\n            default:  return new int[]{0, 0, 0, 0, 0};\n        }\n    }\n\n    private void setPixel(int[] frame, int size, int x, int y, int brightness) {\n        if (x >= 0 && x < size && y >= 0 && y < size) {\n            frame[y * size + x] = Math.max(0, Math.min(255, brightness));\n        }\n    }\n\n    private void applyCircularMask(int[] frame, boolean[] accentMask, int size) {\n        double center = (size - 1) / 2.0;\n        double maxR = center + 0.5;\n        for (int y = 0; y < size; y++) {\n            for (int x = 0; x < size; x++) {\n                double dx = x - center;\n                double dy = y - center;\n                if (Math.sqrt(dx * dx + dy * dy) > maxR) {\n                    frame[y * size + x] = 0;\n                    accentMask[y * size + x] = false;\n                }\n            }\n        }\n    }\n}\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'layout', 'widget_dfwmeteo_glyph.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<FrameLayout xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:layout_width=\"match_parent\"\n    android:layout_height=\"match_parent\">\n\n    <ImageView\n        android:id=\"@+id/glyph_widget_canvas\"\n        android:layout_width=\"match_parent\"\n        android:layout_height=\"match_parent\"\n        android:scaleType=\"fitCenter\"\n        android:contentDescription=\"@string/glyph_toy_name\" />\n\n    <TextView\n        android:id=\"@+id/glyph_widget_open_btn\"\n        android:layout_width=\"42dp\"\n        android:layout_height=\"42dp\"\n        android:layout_gravity=\"top|end\"\n        android:background=\"@android:color/transparent\"\n        android:text=\"\" />\n</FrameLayout>\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'xml', 'dfwmeteo_glyph_widget_info.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<appwidget-provider xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:minWidth=\"110dp\"\n    android:minHeight=\"110dp\"\n    android:targetCellWidth=\"2\"\n    android:targetCellHeight=\"2\"\n    android:resizeMode=\"horizontal|vertical\"\n    android:updatePeriodMillis=\"1800000\"\n    android:initialLayout=\"@layout/widget_dfwmeteo_glyph\"\n    android:widgetCategory=\"home_screen\" />\n", 'utf8');
fs.writeFileSync(path.join(RES_DIR, 'drawable', 'ic_glyph_toy_dfwmeteo.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<vector xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:width=\"48dp\"\n    android:height=\"48dp\"\n    android:viewportWidth=\"24\"\n    android:viewportHeight=\"24\">\n    <path\n        android:fillColor=\"#FFFFFF\"\n        android:pathData=\"M12,2A10,10 0 1,0 22,12A10,10 0 0,0 12,2ZM12,20A8,8 0 1,1 20,12A8,8 0 0,1 12,20Z\" />\n    <path\n        android:fillColor=\"#FF3030\"\n        android:pathData=\"M12,7.5A4.5,4.5 0 1,0 16.5,12A4.5,4.5 0 0,0 12,7.5Z\" />\n</vector>\n", 'utf8');
fs.mkdirSync(path.join(RES_DIR, 'values'), { recursive: true });
fs.writeFileSync(path.join(RES_DIR, 'values', 'dfw_widget_strings.xml'), "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <string name=\"glyph_toy_name\">DFWMeteo Glyph</string>\n    <string name=\"glyph_toy_summary\">Temperature, rain and wind telemetry</string>\n</resources>\n", 'utf8');

if (fs.existsSync(MANIFEST_PATH)) {
  let m = fs.readFileSync(MANIFEST_PATH, 'utf8');
  if (!m.includes('xmlns:tools=')) {
    m = m.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  }
  if (!m.includes('tools:overrideLibrary="com.nothing.thirdparty"')) {
    m = m.replace('<application', '<uses-sdk tools:overrideLibrary="com.nothing.thirdparty" />\n    <uses-permission android:name="com.nothing.ketchum.permission.ENABLE" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n    <application');
  }
  if (!m.includes('<package android:name="com.nothing.thirdparty"')) {
    m = m.replace('<queries>', '<queries>\n        <package android:name="com.nothing.thirdparty" />');
  }
  if (!m.includes('NothingKey')) {
    m = m.replace('</application>', '        <meta-data android:name="NothingKey" android:value="test" />\n    </application>');
  }
  if (!m.includes('DFWMeteoGlyphToyService')) {
    m = m.replace('</application>', `        <service
            android:name=".DFWMeteoGlyphToyService"
            android:exported="true">
            <intent-filter>
                <action android:name="com.nothing.glyph.TOY" />
            </intent-filter>
            <meta-data android:name="com.nothing.glyph.toy.name" android:resource="@string/glyph_toy_name" />
            <meta-data android:name="com.nothing.glyph.toy.image" android:resource="@drawable/ic_glyph_toy_dfwmeteo" />
            <meta-data android:name="com.nothing.glyph.toy.summary" android:resource="@string/glyph_toy_summary" />
            <meta-data android:name="com.nothing.glyph.toy.aod_support" android:value="1" />
        </service>
        <receiver
            android:name=".DFWMeteoGlyphWidgetProvider"
            android:exported="true"
            android:label="DFWMeteo Glyph">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="be.dualsfwshield.dfwmeteo.ACTION_GLYPH_CYCLE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/dfwmeteo_glyph_widget_info" />
        </receiver>
    </application>`);
  }
  fs.writeFileSync(MANIFEST_PATH, m, 'utf8');
}

if (fs.existsSync(GRADLE_PATH)) {
  let g = fs.readFileSync(GRADLE_PATH, 'utf8');
  if (!g.includes('GlyphMatrixSDK.aar')) {
    g = g.replace(/dependencies\s*\{/, "dependencies {\n    implementation files('libs/GlyphMatrixSDK.aar')");
    fs.writeFileSync(GRADLE_PATH, g, 'utf8');
  }
}
const PROGUARD_PATH = path.join(ROOT, 'android', 'app', 'proguard-rules.pro');
const pgRules = "\n-keep class com.nothing.ketchum.** { *; }\n-dontwarn com.nothing.ketchum.**\n-keep class com.nothing.thirdparty.** { *; }\n-dontwarn com.nothing.thirdparty.**\n-keepclassmembers class * extends com.getcapacitor.Plugin {\n    @com.getcapacitor.PluginMethod <methods>;\n}\n";
if (fs.existsSync(PROGUARD_PATH)) {
  let pg = fs.readFileSync(PROGUARD_PATH, 'utf8');
  if (!pg.includes('com.nothing.ketchum')) fs.writeFileSync(PROGUARD_PATH, pg + pgRules, 'utf8');
} else {
  fs.writeFileSync(PROGUARD_PATH, pgRules, 'utf8');
}
const ROOT_GRADLE = path.join(ROOT, 'android', 'build.gradle');
if (fs.existsSync(ROOT_GRADLE)) {
  let rg = fs.readFileSync(ROOT_GRADLE, 'utf8');
  if (!rg.includes('maven-central.storage-download.googleapis.com')) {
    rg = rg.replace(/mavenCentral\(\)/g, "maven { url 'https://maven-central.storage-download.googleapis.com/maven2' }\n        mavenCentral()");
    fs.writeFileSync(ROOT_GRADLE, rg, 'utf8');
  }
}
