package com.visroslot.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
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
            String currentUa = settings.getUserAgentString();
            if (currentUa != null && !currentUa.contains("VisroSlotAndroid")) {
                settings.setUserAgentString(currentUa + " VisroSlotAndroid/2.3.11");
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
            }, "VisroAndroidNative");

            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

            // Preserve Capacitor bridge & file upload WebChromeClient while handling UPI/tel/mailto & Google OAuth safely
            webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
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
            });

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
