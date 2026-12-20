package com.poyrax.daevrim;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private final Map<String, HttpURLConnection> live = new ConcurrentHashMap<>();
    private final Map<String, Boolean> stopped = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.parseColor("#15110d"));
        getWindow().setNavigationBarColor(Color.parseColor("#15110d"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#15110d"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                try {
                    startActivityForResult(p.createIntent(), 7);
                } catch (Exception e) {
                    picker = null;
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == 7 && picker != null) {
            picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            picker = null;
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.goBack ? goBack() : false", v -> {
            if (!"true".equals(v)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.flush && flush()", null);
    }

    private void emit(String id, String type, String payload) {
        String js = "window.net(" + JSONObject.quote(id) + "," + JSONObject.quote(type) + "," + JSONObject.quote(payload) + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }

    private static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    class Bridge {
        @JavascriptInterface
        public String load(String name) {
            File f = new File(getFilesDir(), name);
            if (!f.exists()) return null;
            try {
                return readAll(new FileInputStream(f));
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public boolean save(String name, String text) {
            File f = new File(getFilesDir(), name);
            File tmp = new File(getFilesDir(), name + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            } catch (Exception e) {
                return false;
            }
            return tmp.renameTo(f);
        }

        @JavascriptInterface
        public String asset(String path) {
            try {
                return readAll(getAssets().open(path));
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public String export(String name, String text, String mime) {
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                v.put(MediaStore.Downloads.RELATIVE_PATH, "Download/Daevrim");
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }
                return "İndirilenler/Daevrim/" + name;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void request(String id, String url, String key, String session, String body, boolean stream) {
            new Thread(() -> {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    live.put(id, c);
                    c.setRequestMethod("POST");
                    c.setConnectTimeout(30000);
                    c.setReadTimeout(300000);
                    c.setDoOutput(true);
                    c.setRequestProperty("Content-Type", "application/json");
                    c.setRequestProperty("Authorization", "Bearer " + key);
                    if (session != null && !session.isEmpty()) c.setRequestProperty("x-opencode-session", session);
                    if (stream) c.setRequestProperty("Accept", "text/event-stream");
                    try (OutputStream out = c.getOutputStream()) {
                        out.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                    int code = c.getResponseCode();
                    if (code >= 400) {
                        InputStream err = c.getErrorStream();
                        emit(id, "error", code + " " + (err == null ? "" : readAll(err)));
                        return;
                    }
                    if (!stream) {
                        emit(id, "body", readAll(c.getInputStream()));
                        return;
                    }
                    BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                    String line;
                    while ((line = r.readLine()) != null) {
                        if (line.startsWith("data:")) emit(id, "data", line.substring(5).trim());
                    }
                    r.close();
                } catch (Exception e) {
                    if (!stopped.containsKey(id)) emit(id, "error", "0 " + e.getMessage());
                } finally {
                    live.remove(id);
                    stopped.remove(id);
                    emit(id, "end", "");
                    if (c != null) c.disconnect();
                }
            }).start();
        }

        @JavascriptInterface
        public void abort(String id) {
            stopped.put(id, true);
            HttpURLConnection c = live.remove(id);
            if (c != null) new Thread(c::disconnect).start();
        }
    }
}
