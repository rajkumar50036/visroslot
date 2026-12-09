const { app, BrowserWindow, ipcMain, Menu, net, Notification, session, shell } = require("electron");
const path = require("path");

const PROD_ORIGIN = "https://visroslot.com";
const FALLBACK_ORIGIN = "https://www.visroslot.com";
const INITIAL_URL = `${PROD_ORIGIN}/?app=pc`;
const FALLBACK_URL = `${FALLBACK_ORIGIN}/?app=pc`;

const TRUSTED_HOST_PATTERNS = [
  "visroslot.com",
  "www.visroslot.com",
  "visroslot.pages.dev",
  ".visroslot.pages.dev",
  "app.visroslot.workers.dev",
  "visroslot.firebaseapp.com",
  "accounts.google.com",
  "accounts.youtube.com",
  "challenges.cloudflare.com",
  ".google.com",
  ".gstatic.com",
  ".googleapis.com",
  "api.razorpay.com",
  "checkout.razorpay.com",
  "lumberjack.razorpay.com",
];

function isTrustedOrigin(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_HOST_PATTERNS.some((pattern) =>
      pattern.startsWith(".") ? host.endsWith(pattern) || host === pattern.slice(1) : host === pattern
    );
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return ["https:", "mailto:", "tel:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

let mainWindow = null;

function createMainWindow() {
  const iconPath = path.join(__dirname, "..", "assets", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    title: "VISRO SLOT",
    icon: iconPath,
    backgroundColor: "#FAF9F3",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      partition: "persist:visroslot",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  const baseUa = mainWindow.webContents.getUserAgent();
  const cleanChromeUa = baseUa
    .replace(/\s*visroslot-desktop\/[^\s]+/gi, "")
    .replace(/\s*Electron\/[^\s]+/gi, "");
  const customUa = `${cleanChromeUa} VisroSlotDesktop/${app.getVersion()}`;
  app.userAgentFallback = customUa;
  mainWindow.webContents.setUserAgent(customUa);

  // Present clean standard Chrome UA on Google/Firebase OAuth origins (blocks 403 disallowed_useragent)
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const reqHeaders = { ...details.requestHeaders };
    try {
      const host = new URL(details.url).hostname.toLowerCase();
      if (
        host.endsWith("google.com") ||
        host.endsWith("googleapis.com") ||
        host.endsWith("gstatic.com") ||
        host.endsWith("firebaseapp.com") ||
        host.endsWith("youtube.com")
      ) {
        reqHeaders["User-Agent"] = cleanChromeUa;
      }
    } catch {}
    callback({ requestHeaders: reqHeaders });
  });

  // Restrict navigation strictly to trusted application origins
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (targetUrl.startsWith("file://") && targetUrl.endsWith("offline.html")) {
      return;
    }
    if (!isTrustedOrigin(targetUrl)) {
      event.preventDefault();
      if (isSafeExternalUrl(targetUrl)) {
        shell.openExternal(targetUrl).catch(() => {});
      }
    }
  });

  // Allow trusted auth / checkout popups (Google Sign-In / Razorpay), open external links in browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedOrigin(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          parent: mainWindow,
          width: 520,
          height: 700,
          autoHideMenuBar: true,
          webPreferences: {
            partition: "persist:visroslot",
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: "deny" };
  });

  // Display clean offline / network error screen instead of Chromium error page (auto-fallback cleanly)
  let triedWorkersFallback = false;
  mainWindow.webContents.on("did-finish-load", () => {
    const loadedUrl = mainWindow.webContents.getURL() || "";
    if (loadedUrl.includes("visroslot.com") || loadedUrl.includes("visroslot.pages.dev") || loadedUrl.includes("app.visroslot.workers.dev")) {
      triedWorkersFallback = false;
    }
  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _desc, validatedUrl, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      if (!triedWorkersFallback && String(validatedUrl || "").includes("visroslot.com")) {
        triedWorkersFallback = true;
        mainWindow.loadURL(FALLBACK_URL).catch(() => {});
        return;
      }
      if (!net.isOnline()) {
        mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
      }
      // Retry loading live app once network recovers
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          triedWorkersFallback = false;
          mainWindow.loadURL(INITIAL_URL).catch(() => {});
        }
      }, 3500);
    }
  });

  // Support keyboard shortcuts (Alt+Left / Alt+Right / BrowserBack) inside Electron window
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    if ((input.alt && input.key === "ArrowLeft") || input.key === "BrowserBack") {
      if (mainWindow.webContents.navigationHistory?.canGoBack?.()) {
        event.preventDefault();
        mainWindow.webContents.navigationHistory.goBack();
      } else if (mainWindow.webContents.canGoBack?.()) {
        event.preventDefault();
        mainWindow.webContents.goBack();
      }
    } else if ((input.alt && input.key === "ArrowRight") || input.key === "BrowserForward") {
      if (mainWindow.webContents.navigationHistory?.canGoForward?.()) {
        event.preventDefault();
        mainWindow.webContents.navigationHistory.goForward();
      } else if (mainWindow.webContents.canGoForward?.()) {
        event.preventDefault();
        mainWindow.webContents.goForward();
      }
    }
  });

  // Support Windows mouse Back/Forward hardware buttons
  mainWindow.on("app-command", (_event, command) => {
    if (command === "browser-backward") {
      if (mainWindow.webContents.navigationHistory?.canGoBack?.()) {
        mainWindow.webContents.navigationHistory.goBack();
      } else if (mainWindow.webContents.canGoBack?.()) {
        mainWindow.webContents.goBack();
      }
    } else if (command === "browser-forward") {
      if (mainWindow.webContents.navigationHistory?.canGoForward?.()) {
        mainWindow.webContents.navigationHistory.goForward();
      } else if (mainWindow.webContents.canGoForward?.()) {
        mainWindow.webContents.goForward();
      }
    }
  });

  mainWindow.webContents.session.clearCache().catch(() => {});
  mainWindow.loadURL(INITIAL_URL).catch(() => {
    mainWindow.loadURL(FALLBACK_URL).catch(() => {});
  });
}

// Strict Single-Instance Lock
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAppUserModelId("com.visroslot.desktop");

  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === "darwin") {
      const macTemplate = [
        { role: "appMenu" },
        { role: "editMenu" },
        { role: "windowMenu" },
      ];
      Menu.setApplicationMenu(Menu.buildFromTemplate(macTemplate));
    } else {
      Menu.setApplicationMenu(null);
    }

    // Validated IPC handlers
    ipcMain.handle("visro:get-app-info", () => ({
      platform: process.platform === "darwin" ? "mac" : "pc",
      version: app.getVersion(),
      appName: "VISRO SLOT",
    }));

    ipcMain.handle("visro:check-network", () => ({
      online: Boolean(net.isOnline()),
    }));

    ipcMain.handle("visro:notify", (_event, payload) => {
      if (!payload || typeof payload !== "object") return false;
      const title = String(payload.title || "VISRO SLOT").slice(0, 120);
      const body = String(payload.body || "").slice(0, 300);
      if (!title && !body) return false;
      if (Notification.isSupported()) {
        const toast = new Notification({
          title,
          body,
          icon: path.join(__dirname, "..", "assets", "logo.png"),
        });
        toast.show();
        return true;
      }
      return false;
    });

    ipcMain.handle("visro:retry-connection", async () => {
      if (mainWindow) {
        await mainWindow.loadURL(INITIAL_URL).catch(() => {});
      }
    });

    ipcMain.handle("visro:can-go-back", () => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      return Boolean(
        mainWindow.webContents.navigationHistory?.canGoBack?.() ??
          mainWindow.webContents.canGoBack?.()
      );
    });

    ipcMain.handle("visro:go-back", () => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      if (mainWindow.webContents.navigationHistory?.canGoBack?.()) {
        mainWindow.webContents.navigationHistory.goBack();
        return true;
      }
      if (mainWindow.webContents.canGoBack?.()) {
        mainWindow.webContents.goBack();
        return true;
      }
      return false;
    });

    ipcMain.handle("visro:open-external", async (_event, rawUrl) => {
      if (typeof rawUrl !== "string") return false;
      try {
        const parsed = new URL(rawUrl);
        const host = parsed.hostname.toLowerCase();
        const allowed =
          parsed.protocol === "https:" &&
          (host === "visroslot.com" ||
            host === "www.visroslot.com" ||
            host === "visroslot.pages.dev" ||
            host === "app.visroslot.workers.dev" ||
            host === "accounts.google.com" ||
            host === "visroslot.firebaseapp.com");
        if (!allowed) return false;
        const target = parsed.toString();
        if (process.platform === "win32") {
          const fs = require("fs");
          const { spawn } = require("child_process");
          const chromeCandidates = [
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
            path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
          ];
          const chromeExe = chromeCandidates.find((p) => p && fs.existsSync(p));
          if (chromeExe) {
            spawn(chromeExe, [target], { detached: true, stdio: "ignore" }).unref();
            return true;
          }
        }
        await shell.openExternal(target);
        return true;
      } catch {
        return false;
      }
    });

    ipcMain.handle("visro:install-app-update", async (_event, rawUrl) => {
      if (typeof rawUrl !== "string") return false;
      const fs = require("fs");
      const https = require("https");
      const { spawn } = require("child_process");
      try {
        const parsed = new URL(rawUrl, PROD_ORIGIN);
        const host = parsed.hostname.toLowerCase();
        const allowedHosts = new Set([
          "visroslot.com",
          "www.visroslot.com",
          "visroslot.pages.dev",
          "app.visroslot.workers.dev",
        ]);
        if (parsed.protocol !== "https:" || !allowedHosts.has(host)) return false;

        const destPath = path.join(app.getPath("temp"), "visroslot-update.exe");
        const downloadWithRedirects = (urlStr, hops = 0) =>
          new Promise((resolve, reject) => {
            if (hops > 5) return reject(new Error("Too many redirects"));
            const u = new URL(urlStr);
            if (u.protocol !== "https:" || !allowedHosts.has(u.hostname.toLowerCase())) {
              return reject(new Error("Untrusted download host"));
            }
            https
              .get(u.toString(), (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                  res.resume();
                  return resolve(downloadWithRedirects(new URL(res.headers.location, u).toString(), hops + 1));
                }
                if (res.statusCode < 200 || res.statusCode >= 300) {
                  res.resume();
                  return reject(new Error("Download HTTP error " + res.statusCode));
                }
                const out = fs.createWriteStream(destPath);
                res.pipe(out);
                out.on("finish", () => out.close(() => resolve(destPath)));
                out.on("error", reject);
              })
              .on("error", reject);
          });

        await downloadWithRedirects(parsed.toString());
        const stat = fs.statSync(destPath);
        if (!stat || stat.size < 20000) return false;

        spawn(destPath, [], { detached: true, stdio: "ignore" }).unref();
        return true;
      } catch {
        return false;
      }
    });

    ipcMain.handle("visro:focus-window", () => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      return true;
    });

    createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on("before-quit", () => {
    try {
      session.fromPartition("persist:visroslot").cookies.flushStore().catch(() => {});
    } catch {
      // Ignore cookie flush errors on quit
    }
  });

  app.on("window-all-closed", () => {
    try {
      session.fromPartition("persist:visroslot").cookies.flushStore().catch(() => {});
    } catch {
      // Ignore cookie flush errors on close
    }
    if (process.platform !== "darwin") app.quit();
  });
}
