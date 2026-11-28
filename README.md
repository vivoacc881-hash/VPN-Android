# Happ on Rust — Android starter

This project combines:
- Kotlin Android UI;
- a Rust JNI native module for the first VLESS-link validation step;
- the official XTLS `libXray` Android AAR, built from source in GitHub Actions.

## Current stage (0.2.0)
- The Rust JNI library is called by the app.
- VLESS share links can be passed to the official libXray `convertShareLinksToXrayJson` API.
- GitHub Actions builds libXray and then packages the Android APK for `arm64-v8a`.

**This is not yet a complete VPN client.** The Android `VpnService`, TUN file-descriptor handoff (`xray.tun.fd`), socket protection callback, lifecycle management, and traffic routing still need to be implemented and tested before the app can carry device traffic. The current UI does not claim that a VPN connection is active.

## Build
Push the repository to GitHub. Open **Actions**, select **Build Happ on Rust APK**, and download the `happ-on-rust-debug-apk` artifact after a successful run.

## Upstream engine
The Xray runtime is provided by the official XTLS `libXray` project: https://github.com/XTLS/libXray
