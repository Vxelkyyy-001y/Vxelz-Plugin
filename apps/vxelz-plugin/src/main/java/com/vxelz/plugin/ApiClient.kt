package com.vxelz.plugin

import android.content.Context
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object ApiClient {
    private fun baseUrl(): String = BuildConfig.API_BASE_URL.trim().trimEnd('/')

    private fun request(
        context: Context,
        path: String,
        method: String = "GET",
        body: JSONObject? = null,
        authenticated: Boolean = true
    ): JSONObject {
        val base = baseUrl()
        if (base.isBlank()) throw IOException("PLUGIN_API_BASE_URL belum diatur saat build.")
        val prefs = PluginPrefs(context)
        val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12000
            readTimeout = 15000
            setRequestProperty("Accept", "application/json")
            if (authenticated && prefs.deviceToken.isNotBlank()) {
                setRequestProperty("Authorization", "Bearer ${prefs.deviceToken}")
            }
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        try {
            if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = if (raw.isBlank()) JSONObject() else JSONObject(raw)
            if (code !in 200..299) {
                throw IOException(response.optString("error", response.optString("message", "HTTP $code")))
            }
            return response
        } finally {
            connection.disconnect()
        }
    }

    fun ensureSession(context: Context): JSONObject {
        val prefs = PluginPrefs(context)
        val body = JSONObject().put("accountId", prefs.accountId)
        if (prefs.deviceToken.isNotBlank()) body.put("deviceToken", prefs.deviceToken)
        val result = request(context, "/api/accounts/session", "POST", body, authenticated = false)
        val token = result.optString("deviceToken")
        if (token.isNotBlank()) prefs.deviceToken = token
        prefs.registrationStatus = result.optString("status", prefs.registrationStatus)
        return result
    }

    fun accountStatus(context: Context): JSONObject =
        request(context, "/api/accounts/${PluginPrefs(context).accountId}/status")

    fun connectTikTok(context: Context, username: String): JSONObject {
        val safe = username.trim().removePrefix("@")
        require(safe.matches(Regex("[A-Za-z0-9._]{2,24}"))) { "Username TikTok tidak valid." }
        return request(
            context,
            "/api/accounts/${PluginPrefs(context).accountId}/tiktok",
            "POST",
            JSONObject().put("username", safe)
        )
    }

    fun disconnectTikTok(context: Context) {
        request(context, "/api/accounts/${PluginPrefs(context).accountId}/tiktok", "DELETE")
    }

    fun updateTikTokStatus(context: Context, status: String) {
        require(status in setOf("connecting", "connected", "disconnected", "error")) {
            "Status TikTok tidak valid."
        }
        request(
            context,
            "/api/accounts/\${PluginPrefs(context).accountId}/tiktok/status",
            "POST",
            JSONObject().put("status", status)
        )
    }

    fun websocketUrl(connection: JSONObject): String {
        val base = connection.optString("websocketUrl", "wss://ws.eulerstream.com").trim().trimEnd('/')
        val username = connection.optString("username").trim().removePrefix("@")
        val jwt = connection.optString("jwtKey")
        require(base == "wss://ws.eulerstream.com") { "Alamat WebSocket Euler Stream tidak valid." }
        require(username.matches(Regex("[A-Za-z0-9._]{2,24}"))) { "Username TikTok tidak valid." }
        require(jwt.isNotBlank()) { "Token WebSocket tidak tersedia." }
        fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")
        return "$base?uniqueId=\${encode(username)}&jwtKey=\${encode(jwt)}"
    }
}
