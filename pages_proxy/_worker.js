export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const workerHost = "app.visroslot.workers.dev";
    
    // Rewrite target hostname to the Cloudflare Worker
    url.hostname = workerHost;
    
    const headers = new Headers(request.headers);
    headers.set("Host", workerHost);
    headers.set("x-forwarded-host", "visroslot.pages.dev");
    headers.set("x-forwarded-proto", "https");

    const reqInit = {
      method: request.method,
      headers,
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
      reqInit.body = request.body;
      reqInit.duplex = "half";
    }

    const response = await fetch(url.toString(), reqInit);
    
    const responseHeaders = new Headers(response.headers);
    
    // Rewrite any redirects back to visroslot.pages.dev
    const loc = responseHeaders.get("location");
    if (loc && loc.includes(workerHost)) {
      responseHeaders.set("location", loc.replaceAll(workerHost, "visroslot.pages.dev"));
    }
    
    if (url.pathname.startsWith("/_next/static/")) {
      responseHeaders.set("Cache-Control", "public, max-age=31536000, immutable");
    } else if (url.pathname === "/sitemap.xml") {
      responseHeaders.set("Content-Type", "application/xml; charset=utf-8");
      responseHeaders.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
      responseHeaders.delete("Vary");
    } else if (url.pathname === "/robots.txt") {
      responseHeaders.set("Content-Type", "text/plain; charset=utf-8");
      responseHeaders.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
      responseHeaders.delete("Vary");
    } else if (url.pathname === "/manifest.json") {
      responseHeaders.set("Content-Type", "application/manifest+json; charset=utf-8");
      responseHeaders.set("Cache-Control", "public, max-age=3600, must-revalidate");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
    } else if (url.pathname === "/sw.js") {
      responseHeaders.set("Content-Type", "application/javascript; charset=utf-8");
      responseHeaders.set("Cache-Control", "no-cache, max-age=0, must-revalidate");
      responseHeaders.set("Service-Worker-Allowed", "/");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
    } else if (url.pathname === "/downloads/VISROSLOT-PC.exe") {
      responseHeaders.set("Content-Type", "application/vnd.microsoft.portable-executable");
      responseHeaders.set("Content-Disposition", 'attachment; filename="VISROSLOT-PC.exe"');
      responseHeaders.set("Cache-Control", "public, max-age=3600, must-revalidate");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
    } else if (url.pathname === "/downloads/VISROSLOT-Android.apk") {
      responseHeaders.set("Content-Type", "application/vnd.android.package-archive");
      responseHeaders.set("Content-Disposition", 'attachment; filename="VISROSLOT-Android.apk"');
      responseHeaders.set("Cache-Control", "public, max-age=3600, must-revalidate");
      responseHeaders.delete("Pragma");
      responseHeaders.delete("Expires");
    } else if (url.pathname.startsWith("/assets/")) {
      responseHeaders.set("Cache-Control", "public, max-age=3600, must-revalidate");
    } else {
      // Ensure HTML and dynamic API routes are never cached stale or publicly by browsers/CDNs
      responseHeaders.set("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
      responseHeaders.set("Pragma", "no-cache");
      responseHeaders.set("Expires", "0");
    }

    // Ensure essential security headers are present on all proxied responses
    if (!responseHeaders.has("X-Content-Type-Options")) {
      responseHeaders.set("X-Content-Type-Options", "nosniff");
    }
    if (!responseHeaders.has("X-Frame-Options")) {
      responseHeaders.set("X-Frame-Options", "SAMEORIGIN");
    }
    if (!responseHeaders.has("Strict-Transport-Security")) {
      responseHeaders.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    }
    if (!responseHeaders.has("Referrer-Policy")) {
      responseHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
    }
    if (!responseHeaders.has("Permissions-Policy")) {
      responseHeaders.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  }
};
