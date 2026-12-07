# VISRO macOS Release Directory (`release/mac/`)

This directory holds compiled macOS desktop artifacts (`VISRO.dmg`, `VISRO.app`, and optional `VISRO.pkg`).

## Why macOS binaries are not generated on a Windows build host
Building, Apple Developer ID code-signing (`codesign`), and notarization (`notarytool`) of macOS `.dmg` / `.app` / `.pkg` packages require **macOS** (`darwin` with Xcode Command Line Tools + `hdiutil`) and cannot be compiled natively on Windows.

## Build & Notarize on a Mac
From `apps/desktop`:

```bash
npm ci
npm install --save-dev @electron/notarize   # required for Apple notarization
export CSC_LINK=/path/to/DeveloperIDApplication.p12
export CSC_KEY_PASSWORD="..."
export APPLE_ID="your-apple-id@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="YOURTEAMID"
export REQUIRE_NOTARIZE=1
npm run build:mac
```

Generated universal (`arm64` + `x64`) macOS outputs in `apps/desktop/dist/`:
- `VISRO.dmg` (drag-to-Applications DMG installer)
- `VISRO.pkg` (optional Apple installer package)
- `mac-universal/VISRO SLOT.app` (macOS app bundle)

Copy those outputs into `release/mac/` before distribution, or trigger the workflow template in `apps/desktop/build/build-desktop.workflow.yml` on a macOS runner (`macos-latest`).
