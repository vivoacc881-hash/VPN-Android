package com.vpnandroid

object NativeCore {
    init {
        System.loadLibrary("vpncore")
    }

    external fun parseVless(input: String): String
}
