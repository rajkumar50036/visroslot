# VISRO SLOT — Native Mobile (Android APK) & Desktop (Windows EXE) Build and Release Guide

This guide explains how the existing **VISRO SLOT** web application (`https://visroslot.pages.dev`) and Cloudflare Workers backend (`https://app.visroslot.workers.dev`) are packaged as native installable **Android (`.apk`)** and **Windows (`.exe`)** apps without duplicating business data or breaking the website.

---

## Architecture Overview

| Component | Location | Framework / Tooling | Live Backend / Frontend |
| :--- | :--- | :--- | :--- |
| **Web & API Platform** | `src/` | Next.js 14 (`@opennextjs/cloudflare`) + Cloudflare Workers + Firebase Auth / Firestore + Razorpay | `https://visroslot.pages.dev` & `https://app.visroslot.workers.dev` |
| **Android Mobile App** | `apps/mobile/` | Capacitor 6 (`com.visroslot.app`) | Loads `https://visroslot.pages.dev` over HTTPS with native branding, back-button routing, UPI deep-link intents, persistent session cookies, and native offline fallback (`www/offline.html`). |
| **Windows Desktop App** | `apps/desktop/` | Electron 32 + `electron-builder` NSIS (`com.visroslot.desktop`) | Loads `https://visroslot.pages.dev` inside a hardened desktop window (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, persistent session `persist:visroslot`) with Start Menu & Desktop shortcuts, custom menu bar, and native offline fallback (`src/offline.html`). |

### Why Both Apps Stay Synced Automatically
- Both shells load the live **VISRO SLOT** deployment over HTTPS, so **customers, business owners, appointments, Razorpay subscriptions/AutoPay mandates, CRM profiles, and DPDP legal pages share the exact same database and live session APIs**.
- Web deployments automatically reach mobile and desktop users without requiring manual database migrations or duplicate accounts.
- `src/components/pwa/NativeAppBridge.tsx` and `src/components/pwa/PwaRegistrar.tsx` detect the native shells cleanly to provide instant offline/retry banners, prevent duplicate service-worker install prompts, and route notifications cleanly.
- `src/app/book/[slug]/page.tsx` blocks stale slot submissions if the device loses internet connectivity mid-flow.

---

## Security & Repository Hygiene Rules

- **No secrets or signing keys in Git:**
  - Android release keystores (`*.jks`, `*.keystore`, `keystore.properties`), Windows code-signing certificates (`*.pfx`), and compiled binaries (`dist-releases/`, `apps/desktop/dist/`, `apps/mobile/android/app/build/`) are ignored in `.gitignore`.
  - No Razorpay secrets, Firebase Admin keys, or API secrets are bundled inside the Android APK or Windows Electron binary.
- **Trusted Navigation Allowlists:**
  - Android (`apps/mobile/capacitor.config.json` + `MainActivity.java`) restricts internal WebView navigation to VISRO SLOT, Firebase Auth, Google Sign-In, and Razorpay domains, handing external `upi://`, `tel:`, and `mailto:` intents to Android's native app chooser (critical for UPI AutoPay apps).
  - Windows (`apps/desktop/src/main.js`) enforces a strict origin allowlist in `will-navigate` and `setWindowOpenHandler`, opening external URLs in the user's default browser.

---

## 1. Prerequisites

| Tool | Version / Requirement | Purpose |
| :--- | :--- | :--- |
| **Node.js** | v20 LTS or v22 LTS | Next.js build, Capacitor CLI, Electron & `electron-builder` |
| **JDK** | OpenJDK 17 (`JAVA_HOME`) | Android Gradle builds |
| **Android SDK** | Platform `android-34`, Build-Tools `34.0.0` (`ANDROID_HOME`) | Compiling & signing `.apk` |
| **OS for Windows EXE** | Windows 10 / Windows 11 x64 | Building `VISRO-SLOT-Setup.exe` via NSIS |

---

## 2. Building the Android APK (`apps/mobile/`)

### A. Sync Capacitor Web Assets & Plugins
```powershell
cd apps\mobile
npm install
npx cap sync android
```

### B. Debug APK (Testing)
```powershell
cd apps\mobile\android
.\gradlew --no-daemon assembleDebug
```
Output: `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

### C. Signed Release APK (Production / Sideload Distribution)

`apps/mobile/android/app/build.gradle` reads release signing credentials from **environment variables** or an **external** `apps/mobile/android/keystore.properties` file (never committed to git).

1. **Generate a keystore once (keep it backed up safely outside the repo):**
   ```powershell
   keytool -genkeypair -v `
     -keystore C:\secure-keys\visroslot-upload.jks `
     -alias visroslot `
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. **Provide signing credentials via environment variables (recommended):**
   ```powershell
   $env:VISRO_KEYSTORE_PATH = "C:\secure-keys\visroslot-upload.jks"
   $env:VISRO_KEYSTORE_PASSWORD = "<your-store-password>"
   $env:VISRO_KEY_ALIAS = "visroslot"
   $env:VISRO_KEY_PASSWORD = "<your-key-password>"

   cd apps\mobile\android
   .\gradlew --no-daemon assembleRelease
   ```
   Output: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (also copied to `dist-releases/VISRO-SLOT.apk`).

3. **Verify the APK signature:**
   ```powershell
   & "$env:ANDROID_HOME\build-tools\34.0.0\apksigner.bat" verify --verbose dist-releases\VISRO-SLOT.apk
   ```

### D. Play Store Release Note (`.aab`)
To publish on Google Play Store, generate a signed Android App Bundle instead of an `.apk`:
```powershell
cd apps\mobile\android
.\gradlew --no-daemon bundleRelease
```

---

## 3. Building the Windows Desktop EXE (`apps/desktop/`)

### A. Local Development Preview
```powershell
cd apps\desktop
npm install
npm start
```

### B. Build Windows NSIS Installer (`.exe`)
```powershell
cd apps\desktop
npm install
npm run build:win
```
Generated outputs:
- Installer: `apps/desktop/dist/VISRO-SLOT-Setup.exe` (copied to `dist-releases/VISRO-SLOT-Setup.exe`)
- Unpacked executable: `apps/desktop/dist/win-unpacked/VISRO SLOT.exe`

### C. Windows Authenticode Code Signing (Production Recommendation)
Unrecognized unsigned `.exe` installers trigger **Microsoft Defender SmartScreen** warnings on end-user PCs. Before distributing publicly to customers:
1. Obtain an EV or standard Authenticode Code Signing certificate (`.pfx` or hardware token / Azure Trusted Signing).
2. Set environment variables before running `npm run build:win`:
   ```powershell
   $env:CSC_LINK = "C:\secure-keys\visroslot-codesign.pfx"
   $env:CSC_KEY_PASSWORD = "<your-pfx-password>"
   npm run build:win
   ```

---

## 4. Installing on Target Devices

### Android Device Installation (`VISRO-SLOT.apk`)
1. Transfer `dist-releases/VISRO-SLOT.apk` to the Android phone or tablet.
2. Tap the `.apk` file and grant permission to **Install unknown apps** for your file manager or browser when prompted.
3. Launch **VISRO SLOT** from the app drawer.

### Windows PC Installation (`VISRO-SLOT-Setup.exe`)
1. Run `dist-releases/VISRO-SLOT-Setup.exe`.
2. If Windows SmartScreen appears on an unsigned preview build, click **More info -> Run anyway** (eliminated once Authenticode-signed).
3. Complete the installer wizard; shortcuts are created on the Desktop and Start Menu under **VISRO SLOT**.

---

## 5. Offline & Update Verification Checklist
- Start either app while offline: confirm the VISRO SLOT offline fallback page appears with a **Retry Connection** button.
- Reconnect Wi-Fi / Ethernet and tap **Retry Connection**: confirm the live `https://visroslot.pages.dev` workspace loads cleanly.
- Sign in with Google / Email OTP, navigate bookings/dashboard/CRM, test Android hardware Back button, and test Razorpay / UPI payment flows.
