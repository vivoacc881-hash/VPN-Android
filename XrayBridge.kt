package com.vpnandroid

import org.json.JSONObject

/** Thin boundary to the official gomobile libXray AAR. */
object XrayBridge {
    fun convertShareLink(link: String): String {
        val request = JSONObject()
            .put("apiVersion", 3)
            .put("method", "convertShareLinksToXrayJson")
            .put("payload", JSONObject().put("text", link))
            .toString()

        // gomobile exposes the Go package as a Java class. Reflection keeps this
        // source independent from generated Java stubs while the AAR is built in CI.
        val candidates = listOf("go.libxray.LibXray")
        var lastError: Throwable? = null
        for (className in candidates) {
            try {
                val api = Class.forName(className)
                val method = api.methods.firstOrNull {
                    it.name.equals("invoke", ignoreCase = true) && it.parameterTypes.size == 1
                } ?: continue
                val result = method.invoke(null, request) as? String
                    ?: error("libXray вернул пустой ответ")
                val response = JSONObject(result)
                if (!response.optBoolean("success", false)) {
                    throw IllegalStateException(response.optString("error", "Ошибка libXray"))
                }
                return response.toString(2)
            } catch (t: Throwable) {
                lastError = t.cause ?: t
            }
        }
        throw IllegalStateException(
            "Не удалось вызвать libXray. Проверьте, что AAR собран и добавлен в APK.",
            lastError
        )
    }
}
