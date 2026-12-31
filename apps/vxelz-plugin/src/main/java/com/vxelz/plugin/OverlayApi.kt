package com.vxelz.plugin

import android.content.Context
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

object OverlayApi {
    private fun base(): String = BuildConfig.OVERLAY_API_BASE_URL.trim().trimEnd('/')

    private fun request(path: String, method: String, body: JSONObject, token: String = ""): JSONObject {
        val origin = base()
        if (origin.isBlank()) throw IOException("PLUGIN_OVERLAY_API_BASE_URL belum diatur saat build.")
        val conn = URL(origin + path).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 12000
            conn.readTimeout = 15000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.setRequestProperty("Accept", "application/json")
            if (token.isNotBlank()) conn.setRequestProperty("Authorization", "Bearer $token")
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = if (raw.isBlank()) JSONObject() else JSONObject(raw)
            if (code !in 200..299) throw IOException(response.optString("error", "Overlay HTTP $code"))
            return response
        } finally {
            conn.disconnect()
        }
    }

    fun createPublicUrl(context: Context): String {
        val prefs = PluginPrefs(context)
        if (prefs.deviceToken.isBlank()) throw IOException("Sesi perangkat belum terdaftar. Hubungkan akun terlebih dahulu.")
        val response = request(
            "/api/accounts",
            "POST",
            JSONObject().put("accountId", prefs.accountId),
            prefs.deviceToken
        )
        val url = response.optString("url")
        val token = response.optString("token")
        if (url.isBlank() || token.isBlank()) throw IOException("Overlay service tidak mengembalikan URL/token.")
        prefs.overlayUrl = url
        prefs.overlayWriteToken = token
        return url
    }

    fun publish(context: Context, payload: JSONObject) {
        val prefs = PluginPrefs(context)
        if (prefs.overlayUrl.isBlank() || prefs.overlayWriteToken.isBlank()) return
        request(
            "/api/overlay/${prefs.accountId}/event",
            "POST",
            payload,
            prefs.overlayWriteToken
        )
    }
}
