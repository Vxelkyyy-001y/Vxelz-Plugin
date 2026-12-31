package com.vxelz.voxellivekey

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

object AdminApi {
    private fun request(path: String, method: String = "GET"): JSONObject {
        val base = BuildConfig.API_BASE_URL.trim().trimEnd('/')
        val key = BuildConfig.ADMIN_KEY
        if (base.isBlank()) throw IOException("PLUGIN_API_BASE_URL belum diatur saat build.")
        if (key.isBlank()) throw IOException("VoxelLive Key belum dibangun dengan secret admin.")
        val connection = URL(base + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 12000
            connection.readTimeout = 15000
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("X-Admin-Key", key)
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = if (raw.isBlank()) JSONObject() else JSONObject(raw)
            if (code !in 200..299) throw IOException(response.optString("error", "Admin API HTTP $code"))
            return response
        } finally {
            connection.disconnect()
        }
    }

    fun accounts(): JSONArray = request("/api/admin/accounts").optJSONArray("accounts") ?: JSONArray()

    fun approve(accountId: String) {
        request("/api/admin/accounts/$accountId/approve", "POST")
    }

    fun block(accountId: String) {
        request("/api/admin/accounts/$accountId/block", "POST")
    }
}
