package com.haijing.wenzhou.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ENTRY = "https://" + HOST + "/wenzhou-mobile.html";
    private static final int OPEN_DOCUMENT = 101;
    private static final int SAVE_DOCUMENT = 102;
    private final BackupWriter backupWriter = new BackupWriter();
    private WebView web;
    private ValueCallback<Uri[]> pick;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        final FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xffFAFDFC);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                final Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                final Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, Math.max(safe.bottom, keyboard.bottom));
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        web.setBackgroundColor(0xffFAFDFC);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true);
        web.getSettings().setSupportMultipleWindows(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.addJavascriptInterface(backupWriter, "WenzhouFiles");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isAppUri(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                final Uri uri = request.getUrl();
                if ("content".equals(uri.getScheme()) || "blob".equals(uri.getScheme())) return null;
                if (!request.getMethod().equals("GET") || !isAppUri(uri)) return empty(403, "Forbidden");
                final String path = uri.getPath();
                if (path == null || !path.matches("/[A-Za-z0-9._/-]+") || path.contains("..")) return empty(404, "Not Found");
                final String asset = path.substring(1);
                try {
                    return new WebResourceResponse(mime(asset), asset.endsWith(".wasm") ? null : "UTF-8",
                        200, "OK", Collections.singletonMap("X-Content-Type-Options", "nosniff"), getAssets().open(asset));
                } catch (IOException error) {
                    return empty(404, "Not Found");
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pick != null) pick.onReceiveValue(null);
                pick = callback;
                final Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                open.addCategory(Intent.CATEGORY_OPENABLE);
                open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                open.setType("*/*");
                open.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(open, OPEN_DOCUMENT);
                } catch (ActivityNotFoundException error) {
                    pick = null;
                    callback.onReceiveValue(null);
                    toast("手机没有可用的文件选择器。");
                }
                return true;
            }
        });
        frame.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(frame);
        frame.requestApplyInsets();
        web.loadUrl(ENTRY);
    }

    private static boolean isAppUri(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private static String mime(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js") || name.endsWith(".mjs")) return "text/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    private static WebResourceResponse empty(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, Collections.emptyMap(), null);
    }

    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        if (code == OPEN_DOCUMENT && pick != null) {
            final ValueCallback<Uri[]> callback = pick;
            pick = null;
            if (result != RESULT_OK || intent == null) { callback.onReceiveValue(null); return; }
            final ArrayList<Uri> selection = new ArrayList<>();
            final ClipData clips = intent.getClipData();
            if (clips == null) addDocument(selection, intent.getData());
            else for (int i = 0; i < clips.getItemCount(); i++) addDocument(selection, clips.getItemAt(i).getUri());
            callback.onReceiveValue(selection.isEmpty() ? null : selection.toArray(new Uri[0]));
        } else if (code == SAVE_DOCUMENT) {
            backupWriter.finish(result == RESULT_OK && intent != null ? intent.getData() : null);
        }
    }

    private static void addDocument(ArrayList<Uri> selection, Uri uri) {
        if (uri != null && "content".equals(uri.getScheme())) selection.add(uri);
    }

    @Override protected void onPause() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        super.onPause();
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("typeof window.wenzhouBack === 'function' && window.wenzhouBack()", handled -> {
            if (!"true".equals(handled) && !isFinishing()) super.onBackPressed();
        });
    }

    @Override protected void onDestroy() {
        if (pick != null) { pick.onReceiveValue(null); pick = null; }
        backupWriter.discard();
        if (web != null) {
            web.removeJavascriptInterface("WenzhouFiles");
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void toast(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_SHORT).show());
    }

    private final class BackupWriter {
        private static final long LIMIT = 100L * 1024 * 1024;
        private File staging;
        private OutputStream pending;
        private long bytes;
        private String name;
        private boolean choosing;

        @JavascriptInterface public synchronized boolean prepare(String filename) {
            if (choosing || filename == null || filename.length() > 130 || (!filename.endsWith(".wenzhou-mobile.json") && !filename.endsWith(".wenzhou.json") && !filename.endsWith(".wenzhou-sync.json"))) return false;
            discard();
            try {
                staging = File.createTempFile("wenzhou-backup-", ".json", getCacheDir());
                pending = new FileOutputStream(staging);
                name = filename;
                bytes = 0;
                return true;
            } catch (IOException error) {
                discard();
                return false;
            }
        }

        @JavascriptInterface public synchronized boolean append(String chunk) {
            if (pending == null || chunk == null || chunk.length() > 32768) return false;
            final byte[] block = chunk.getBytes(StandardCharsets.UTF_8);
            if (bytes + block.length > LIMIT) return false;
            try {
                pending.write(block);
                bytes += block.length;
                return true;
            } catch (IOException error) { return false; }
        }

        @JavascriptInterface public synchronized void chooseDestination() {
            if (pending == null || choosing) return;
            closePending();
            choosing = true;
            final Intent destination = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            destination.addCategory(Intent.CATEGORY_OPENABLE);
            destination.setType("application/json");
            destination.putExtra(Intent.EXTRA_TITLE, name);
            runOnUiThread(() -> {
                try { startActivityForResult(destination, SAVE_DOCUMENT); }
                catch (ActivityNotFoundException error) { discard(); toast("无法打开手机的保存位置。"); }
            });
        }

        synchronized void finish(Uri uri) {
            final File input = staging;
            staging = null;
            choosing = false;
            if (input == null) return;
            if (uri == null || !"content".equals(uri.getScheme())) { input.delete(); return; }
            new Thread(() -> {
                try (InputStream source = new FileInputStream(input); OutputStream output = getContentResolver().openOutputStream(uri, "w")) {
                    if (output == null) throw new IOException("No destination");
                    final byte[] buffer = new byte[65536];
                    for (int count; (count = source.read(buffer)) != -1;) output.write(buffer, 0, count);
                    output.flush();
                    toast("备份已保存。");
                } catch (IOException | SecurityException error) {
                    toast("备份保存失败，请检查目标位置。");
                } finally { input.delete(); }
            }, "wenzhou-export").start();
        }

        @JavascriptInterface public synchronized void discard() {
            closePending();
            choosing = false;
            if (staging != null) { staging.delete(); staging = null; }
        }

        private void closePending() {
            if (pending != null) {
                try { pending.close(); } catch (IOException ignored) {}
                pending = null;
            }
        }
    }
}
