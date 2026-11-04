# JobRadar — Expo shell

A minimal Expo (React Native) app that loads the live JobRadar site
(https://jobradar-cm2h.onrender.com) in a WebView. No tracker data and no
credentials are bundled in the app; it always shows the current deployed
version, and the user signs in with the saved JobRadar login.

Android package: `app.jobradar.tracker` (same as the earlier Capacitor shell).

## Build (Expo cloud, no Android Studio, no local Gradle)

The APK is produced by Expo's cloud build service (EAS Build), not on any
local machine:

1. `npm install`
2. `eas build --platform android --profile preview`

The `preview` profile in `eas.json` sets `buildType: apk`, so the build
artifact is a directly installable APK.
