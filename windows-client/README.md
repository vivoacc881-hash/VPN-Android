# Happ on Rust — Windows client

Windows 10/11 x64 desktop prototype built with Rust + Tauri 2 and the official Xray-core binary. It imports VLESS links and runs Xray as a local HTTP proxy.

## Current scope
- Happ-inspired dark desktop interface
- Add and save VLESS links locally
- Xray configuration for VLESS over TCP, WebSocket and gRPC, with TLS or Reality
- Start/stop Xray
- Optional Windows system proxy at 127.0.0.1:10809
- NSIS installer built by GitHub Actions

## Important limitation
This first Windows build is a **system-proxy client, not a full-device TUN VPN**. Only applications that respect the Windows system proxy will use it. It does not yet include a TUN driver, subscription manager, QR scanning, ping tests or traffic graphs. No VPN servers are included; add your own VLESS link.

## Build
The workflow in `.github/workflows/build-windows-installer.yml` downloads the official Xray Windows x64 release and builds the NSIS installer on a Windows runner. Push to `main` or run the workflow manually from GitHub Actions. Download the `Happ-on-Rust-Windows-NSIS` artifact after a successful run.

For a local Windows build, install Node.js 22, Rust stable, Microsoft C++ Build Tools and WebView2, then run `./build-windows.ps1` from PowerShell.
