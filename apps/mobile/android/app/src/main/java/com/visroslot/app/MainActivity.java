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
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private static final String PRIMARY_APP_URL = "https://visroslot.pages.dev/?app=android";
    private static final String FALLBACK_APP_URL = "https://app.visroslot.workers.dev/?app=android";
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
                settings.setUserAgentString(currentUa + " VisroSlotAndroid/2.3.17");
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
                    if (!triedWorkersFallback && "visroslot.pages.dev".equals(failedHost)) {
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
                    if (!triedWorkersFallback && "visroslot.pages.dev".equals(failedHost)) {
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
                trimmed = "https://visroslot.pages.dev" + trimmed;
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
}
