package com.visroslot.app;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends BridgeActivity {
    private static final String PRIMARY_APP_URL = "https://visroslot.com/?app=android";
    private static final String FALLBACK_APP_URL = "https://www.visroslot.com/?app=android";
    private boolean triedWorkersFallback = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#043D2E"));
        window.setNavigationBarColor(Color.parseColor("#043D2E"));
        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            String currentUa = settings.getUserAgentString();
            if (currentUa != null && !currentUa.contains("VisroSlotAndroid")) {
                settings.setUserAgentString(currentUa + " VisroSlotAndroid/2.3.21");
            }
            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public boolean isInstalledApp() {
                    return true;
                }

                @JavascriptInterface
                public boolean openExternalUrl(String rawUrl) {
                    return launchSystemAuthBrowser(rawUrl);
                }

                @JavascriptInterface
                public boolean installAppUpdate(String rawUrl) {
                    return downloadAndInstallApkUpdate(rawUrl);
                }

                @JavascriptInterface
                public void retryConnection() {
                    runOnUiThread(() -> {
                        triedWorkersFallback = false;
                        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                        if (wv != null) {
                            wv.loadUrl(PRIMARY_APP_URL);
                        }
                    });
                }

                @JavascriptInterface
                public void clearWebCache() {
                    runOnUiThread(() -> {
                        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                        if (wv != null) {
                            wv.clearCache(true);
                        }
                    });
                }
            }, "VisroAndroidNative");

            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

            // Preserve Capacitor bridge while preventing false "No Internet Connection" triggers on aborted/4xx loads and falling back to workers.dev if pages.dev is blocked
            BridgeWebViewClient customClient = new BridgeWebViewClient(getBridge()) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri uri = request.getUrl();
                    String scheme = uri != null && uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                    String host = uri != null && uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                    String path = uri != null && uri.getPath() != null ? uri.getPath().toLowerCase() : "";

                    if ("visroslot".equals(scheme) && "auth".equals(host)) {
                        deliverAuthDeepLink(uri);
                        return true;
                    }

                    if ("accounts.google.com".equals(host) ||
                            ("visroslot.firebaseapp.com".equals(host) && path.startsWith("/__/auth/"))) {
                        launchSystemAuthBrowser(uri.toString());
                        return true;
                    }

                    if ("upi".equals(scheme) || "tez".equals(scheme) || "phonepe".equals(scheme)
                            || "paytmmp".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme)) {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                            startActivity(intent);
                            return true;
                        } catch (Exception ignored) {
                            return true;
                        }
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }

                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    if (url != null && url.contains("offline.html")) {
                        view.post(() -> view.loadUrl(triedWorkersFallback ? FALLBACK_APP_URL : PRIMARY_APP_URL));
                        return;
                    }
                    super.onPageStarted(view, url, favicon);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    if (url != null && (url.contains("visroslot.com") || url.contains("visroslot.pages.dev") || url.contains("app.visroslot.workers.dev"))) {
                        triedWorkersFallback = false;
                    }
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {
                    }
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request == null || !request.isForMainFrame()) {
                        return;
                    }
                    int errorCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null
                            ? error.getErrorCode()
                            : WebViewClient.ERROR_UNKNOWN;
                    String desc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "";

                    if (errorCode == WebViewClient.ERROR_UNKNOWN || desc.contains("ERR_ABORTED")) {
                        return;
                    }

                    Uri failedUri = request.getUrl();
                    String failedHost = failedUri != null && failedUri.getHost() != null
                            ? failedUri.getHost().toLowerCase()
                            : "";
                    if (!triedWorkersFallback && "visroslot.com".equals(failedHost)) {
                        triedWorkersFallback = true;
                        view.loadUrl(FALLBACK_APP_URL);
                        return;
                    }

                    // Never show "No Internet Connection" screen; quietly retry loading live app
                    view.postDelayed(() -> {
                        triedWorkersFallback = false;
                        view.loadUrl(PRIMARY_APP_URL);
                    }, 2500);
                }

                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                    if (request == null || !request.isForMainFrame()) {
                        return;
                    }
                    int status = errorResponse != null ? errorResponse.getStatusCode() : 0;
                    if (status < 500) {
                        return;
                    }

                    Uri failedUri = request.getUrl();
                    String failedHost = failedUri != null && failedUri.getHost() != null
                            ? failedUri.getHost().toLowerCase()
                            : "";
                    if (!triedWorkersFallback && "visroslot.com".equals(failedHost)) {
                        triedWorkersFallback = true;
                        view.loadUrl(FALLBACK_APP_URL);
                        return;
                    }

                    // Never show "No Internet Connection" screen; quietly retry loading live app
                    view.postDelayed(() -> {
                        triedWorkersFallback = false;
                        view.loadUrl(PRIMARY_APP_URL);
                    }, 2500);
                }
            };
            getBridge().setWebViewClient(customClient);

            // Hand off APK / binary downloads safely to system browser/DownloadManager for in-place updates
            webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                launchSystemAuthBrowser(url);
            });
        }

        handleIncomingIntent(getIntent());

        // Navigate back through WebView history cleanly before closing the app
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    @Override
    public void onPause() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        super.onPause();
    }

    @Override
    public void onStop() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        super.onStop();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            String currentUrl = webView.getUrl();
            String errorUrl = getBridge().getErrorUrl();
            if (currentUrl != null && errorUrl != null && currentUrl.startsWith(errorUrl) && isDeviceOnline()) {
                triedWorkersFallback = false;
                webView.loadUrl(PRIMARY_APP_URL);
            }
        }
    }

    private boolean isDeviceOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network network = cm.getActiveNetwork();
                if (network == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception ignored) {
            return true;
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        String scheme = data.getScheme() != null ? data.getScheme().toLowerCase() : "";
        String host = data.getHost() != null ? data.getHost().toLowerCase() : "";
        if ("visroslot".equals(scheme) && "auth".equals(host)) {
            deliverAuthDeepLink(data);
        }
    }

    private void deliverAuthDeepLink(Uri uri) {
        if (uri == null) return;
        String rawHandoff = uri.getQueryParameter("handoff");
        final String safeHandoff = (rawHandoff != null && rawHandoff.matches("^[a-zA-Z0-9_-]{24,96}$"))
                ? rawHandoff
                : "";
        runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) return;
            String js = safeHandoff.isEmpty()
                    ? "window.dispatchEvent(new CustomEvent('visroslot-native-auth'));"
                    : "window.dispatchEvent(new CustomEvent('visroslot-native-auth',{detail:{handoff:'" + safeHandoff + "'}}));";
            webView.evaluateJavascript(js, null);
        });
    }

    private boolean launchSystemAuthBrowser(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            String trimmed = rawUrl.trim();
            if (trimmed.startsWith("/")) {
                trimmed = "https://visroslot.com" + trimmed;
            }
            Uri uri = Uri.parse(trimmed);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            String path = uri.getPath() != null ? uri.getPath().toLowerCase() : "";
            boolean allowed = "https".equals(scheme) && (
                    "visroslot.com".equals(host) ||
                    "www.visroslot.com".equals(host) ||
                    "visroslot.pages.dev".equals(host) ||
                    "app.visroslot.workers.dev".equals(host) ||
                    "visroslot.firebaseapp.com".equals(host) ||
                    "accounts.google.com".equals(host)
            );
            if (!allowed) return false;

            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            boolean isDownload = path.startsWith("/api/download") || path.startsWith("/downloads/");
            if (!isDownload) {
                // Enable Chrome Custom Tabs styling for Google Sign-In flows without interfering with APK downloads
                Bundle extras = new Bundle();
                extras.putBinder("android.support.customtabs.extra.SESSION", null);
                intent.putExtras(extras);
                intent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#043D2E"));
            }
            startActivity(intent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void emitNativeUpdateStatus(String status) {
        runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) return;
            String js = "window.dispatchEvent(new CustomEvent('visroslot-native-update-status',{detail:{status:'" + status + "'}}));";
            webView.evaluateJavascript(js, null);
        });
    }

    private boolean isAllowedDownloadUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            String trimmed = rawUrl.trim();
            if (trimmed.startsWith("/")) {
                trimmed = "https://visroslot.com" + trimmed;
            }
            Uri uri = Uri.parse(trimmed);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            return "https".equals(scheme) && (
                    "visroslot.com".equals(host) ||
                    "www.visroslot.com".equals(host) ||
                    "visroslot.pages.dev".equals(host) ||
                    "app.visroslot.workers.dev".equals(host)
            );
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean downloadAndInstallApkUpdate(String rawUrl) {
        if (!isAllowedDownloadUrl(rawUrl)) return false;
        String trimmed = rawUrl.trim();
        final String targetUrl = trimmed.startsWith("/") ? "https://visroslot.com" + trimmed : trimmed;

        emitNativeUpdateStatus("downloading");
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = targetUrl;
                for (int hops = 0; hops < 5; hops++) {
                    if (!isAllowedDownloadUrl(currentUrl)) {
                        throw new SecurityException("Untrusted redirect URL");
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(45000);
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) break;
                        currentUrl = new URL(new URL(currentUrl), loc).toString();
                        continue;
                    }
                    break;
                }

                if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                    throw new IllegalStateException("APK download failed");
                }

                File tmpFile = new File(getCacheDir(), "visroslot-update.tmp.apk");
                File finalApk = new File(getCacheDir(), "visroslot-update.apk");
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                    out.flush();
                }

                if (!tmpFile.exists() || tmpFile.length() < 100000) {
                    throw new IllegalStateException("Incomplete APK download");
                }
                if (finalApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalApk.delete();
                }
                if (!tmpFile.renameTo(finalApk)) {
                    throw new IllegalStateException("Could not finalize downloaded APK");
                }

                runOnUiThread(() -> {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                                && !getPackageManager().canRequestPackageInstalls()) {
                            emitNativeUpdateStatus("permission_required");
                            Intent permIntent = new Intent(
                                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + getPackageName())
                            );
                            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(permIntent);
                            return;
                        }
                        emitNativeUpdateStatus("installing");
                        Uri apkUri = FileProvider.getUriForFile(
                                MainActivity.this,
                                getPackageName() + ".fileprovider",
                                finalApk
                        );
                        Intent installIntent = new Intent(Intent.ACTION_VIEW);
                        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(installIntent);
                    } catch (Exception ex) {
                        emitNativeUpdateStatus("fallback");
                        if (getBridge() != null && getBridge().getWebView() != null) {
                            getBridge().getWebView().clearCache(true);
                            getBridge().getWebView().reload();
                        }
                    }
                });
            } catch (Exception ex) {
                runOnUiThread(() -> {
                    emitNativeUpdateStatus("fallback");
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().clearCache(true);
                        getBridge().getWebView().reload();
                    }
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
        return true;
    }
}
