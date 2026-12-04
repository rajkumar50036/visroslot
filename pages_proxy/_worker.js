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
    } else if (url.pathname.startsWith("/assets/")) {
      responseHeaders.set("Cache-Control", "public, max-age=3600, must-revalidate");
    } else {
      // Ensure HTML and dynamic routes are never cached stale by browsers
      responseHeaders.set("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
      responseHeaders.set("Pragma", "no-cache");
      responseHeaders.set("Expires", "0");
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  }
};
