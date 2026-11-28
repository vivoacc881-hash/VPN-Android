# Happ on Rust — Windows client

Windows 10/11 x64 desktop client built with Rust + Tauri 2 and the official Xray-core binary. It imports VLESS links and runs Xray as a local HTTP proxy.

## Features
- Happ-inspired dark desktop interface
- Add individual VLESS links manually
- Import HTTPS subscription URLs
- Parse plain-text VLESS lists and Base64-encoded VLESS subscriptions
- Save subscriptions and refresh them later; refreshing replaces that subscription's server list
- Xray configuration for VLESS over TCP, WebSocket and gRPC, with TLS or Reality
- Start/stop Xray and optional Windows system proxy at 127.0.0.1:10809
- NSIS installer built by GitHub Actions

## Important limitation
This build is a **system-proxy client, not a full-device TUN VPN**. Only applications that respect the Windows system proxy will use it. It does not yet include a TUN driver, QR scanning, ping tests or traffic graphs. No VPN servers are included; add your own VLESS link or HTTPS subscription.

Subscription import requires HTTPS. The client follows HTTPS redirects only, limits the downloaded response to 100 MB, and imports VLESS links that the current Xray configuration builder supports.

## Build
The workflow in `.github/workflows/build-windows-installer.yml` downloads the official Xray Windows x64 release and builds the NSIS installer on a Windows runner. Push to `main` or run the workflow manually from GitHub Actions. Download the `Happ-on-Rust-Windows-NSIS` artifact after a successful run.

For a local Windows build, install Node.js 22, Rust stable, Microsoft C++ Build Tools and WebView2, then run `./build-windows.ps1` from PowerShell.
