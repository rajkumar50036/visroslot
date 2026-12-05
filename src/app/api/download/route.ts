import { NextRequest, NextResponse } from "next/server";

const ALLOWED_PLATFORMS = new Set(["pc", "android"]);

function resolveSafeAppOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.pages.dev").trim();
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
  } catch {
    // Fallback cleanly
  }
  return "https://visroslot.pages.dev";
}

function buildLauncherHtml(platform: "pc" | "android", appUrl: string): string {
  const isPc = platform === "pc";
  const label = isPc ? "PC" : "Android";
  const tip = isPc
    ? "In Chrome or Microsoft Edge, you can also click the Install icon in the address bar to pin VISROSLOT to your Desktop & Taskbar."
    : "In Google Chrome on Android, tap the ⋮ Menu and select Install app or Add to Home screen for one-tap access.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="refresh" content="1;url=${appUrl}/" />
  <title>VISROSLOT (${label} App Launcher)</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: #FAF9F6;
      color: #161B18;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #FFFFFF;
      border: 1px solid #E6EBE5;
      border-radius: 18px;
      padding: 28px;
      text-align: center;
      box-shadow: 0 12px 32px rgba(4, 106, 56, 0.08);
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(4, 106, 56, 0.1);
      color: #046A38;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 24px;
      font-weight: 700;
      color: #161B18;
    }
    p {
      margin: 0 0 18px;
      font-size: 14px;
      line-height: 1.55;
      color: #55625A;
    }
    .btn {
      display: inline-block;
      width: 100%;
      padding: 13px 20px;
      border-radius: 10px;
      background: #046A38;
      color: #FFFFFF;
      text-decoration: none;
      font-size: 15px;
      font-weight: 600;
    }
    .tip {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid #E6EBE5;
      font-size: 12px;
      color: #66736A;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">VISROSLOT • ${label} App</div>
    <h1>Opening VISROSLOT…</h1>
    <p>Taking you straight to your VISROSLOT appointment booking workspace.</p>
    <a class="btn" href="${appUrl}/">Open VISROSLOT App &rarr;</a>
    <p class="tip">${tip}</p>
  </div>
  <script>
    setTimeout(function () {
      window.location.replace("${appUrl}/");
    }, 600);
  </script>
</body>
</html>
`;
}

export async function GET(request: NextRequest) {
  const platformParam = (request.nextUrl.searchParams.get("platform") || "").toLowerCase();
  if (!ALLOWED_PLATFORMS.has(platformParam)) {
    return NextResponse.json(
      { error: "Invalid platform. Supported values: pc, android." },
      { status: 400 }
    );
  }

  const platform = platformParam as "pc" | "android";
  const filename = platform === "pc" ? "VISROSLOT-PC-App.html" : "VISROSLOT-Android-App.html";
  const html = buildLauncherHtml(platform, resolveSafeAppOrigin());

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
