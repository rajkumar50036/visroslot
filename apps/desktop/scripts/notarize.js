/**
 * macOS Apple Developer ID notarization hook for electron-builder (`afterSign`).
 * Runs only on macOS (`darwin`) when valid Apple notarization credentials exist.
 */
exports.default = async function notarizeApp(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== "darwin") {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = `${appOutDir}/${appName}.app`;

  const hasAppleIdCreds =
    Boolean(process.env.APPLE_ID) &&
    Boolean(process.env.APPLE_APP_SPECIFIC_PASSWORD) &&
    Boolean(process.env.APPLE_TEAM_ID);

  const hasApiKeyCreds =
    Boolean(process.env.APPLE_API_KEY) &&
    Boolean(process.env.APPLE_API_KEY_ID) &&
    Boolean(process.env.APPLE_API_ISSUER);

  if (!hasAppleIdCreds && !hasApiKeyCreds) {
    if (process.env.REQUIRE_NOTARIZE === "1") {
      throw new Error(
        "Apple notarization credentials are missing (set APPLE_ID/APPLE_APP_SPECIFIC_PASSWORD/APPLE_TEAM_ID or APPLE_API_KEY/APPLE_API_KEY_ID/APPLE_API_ISSUER)."
      );
    }
    console.warn(
      "[VISRO Mac Build] Skipping Apple notarization: Apple Developer credentials not configured."
    );
    return;
  }

  let notarize;
  try {
    ({ notarize } = require("@electron/notarize"));
  } catch {
    throw new Error(
      "@electron/notarize is required for macOS notarization. Run `npm install --save-dev @electron/notarize` on macOS before notarizing."
    );
  }

  const options = hasApiKeyCreds
    ? {
        appPath,
        appleApiKey: process.env.APPLE_API_KEY,
        appleApiKeyId: process.env.APPLE_API_KEY_ID,
        appleApiIssuer: process.env.APPLE_API_ISSUER,
      }
    : {
        appPath,
        appleId: process.env.APPLE_ID,
        appleIdPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
        teamId: process.env.APPLE_TEAM_ID,
      };

  console.log(`[VISRO Mac Build] Notarizing ${appPath} via notarytool...`);
  await notarize(options);
  console.log("[VISRO Mac Build] Apple notarization succeeded.");
};
