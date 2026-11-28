package com.vpnandroid

import android.net.VpnService
import android.content.Intent
import android.os.ParcelFileDescriptor

// Service scaffold only. Integrate libXray and route its file descriptor here
// before presenting this as a functional VPN tunnel.
class VpnTunnelService : VpnService() {
    private var tun: ParcelFileDescriptor? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        stopSelf()
        return START_NOT_STICKY
    }
    override fun onDestroy() {
        tun?.close()
        tun = null
        super.onDestroy()
    }
}
