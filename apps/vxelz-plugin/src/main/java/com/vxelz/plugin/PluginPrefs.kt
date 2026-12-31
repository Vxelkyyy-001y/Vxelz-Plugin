package com.vxelz.plugin

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

class PluginPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("vxelz_plugin", Context.MODE_PRIVATE)

    var tiktokUsername: String
        get() = prefs.getString("tiktok_username", "") ?: ""
        set(value) = prefs.edit().putString("tiktok_username", value.trim().removePrefix("@")).apply()

    var accountId: String
        get() {
            var value = prefs.getString("account_id", null)
            if (value.isNullOrBlank()) {
                value = UUID.randomUUID().toString()
                prefs.edit().putString("account_id", value).apply()
            }
            return value
        }
        set(value) = prefs.edit().putString("account_id", value).apply()

    var deviceToken: String
        get() = prefs.getString("device_token", "") ?: ""
        set(value) = prefs.edit().putString("device_token", value).apply()

    var registrationStatus: String
        get() = prefs.getString("registration_status", "not_registered") ?: "not_registered"
        set(value) = prefs.edit().putString("registration_status", value).apply()

    var minecraftConnected: Boolean
        get() = prefs.getBoolean("minecraft_connected", false)
        set(value) = prefs.edit().putBoolean("minecraft_connected", value).apply()

    var minecraftServerRunning: Boolean
        get() = prefs.getBoolean("minecraft_server_running", false)
        set(value) = prefs.edit().putBoolean("minecraft_server_running", value).apply()

    var tiktokConnected: Boolean
        get() = prefs.getBoolean("tiktok_connected", false)
        set(value) = prefs.edit().putBoolean("tiktok_connected", value).apply()

    var tiktokViewerCount: Int
        get() = prefs.getInt("tiktok_viewer_count", 0)
        set(value) = prefs.edit().putInt("tiktok_viewer_count", value.coerceAtLeast(0)).apply()

    var tiktokLatestActivity: String
        get() = prefs.getString("tiktok_latest_activity", "") ?: ""
        set(value) = prefs.edit().putString("tiktok_latest_activity", value.take(180)).apply()

    var tiktokDisplayName: String
        get() = prefs.getString("tiktok_display_name", "") ?: ""
        set(value) = prefs.edit().putString("tiktok_display_name", value.take(80)).apply()

    var overlayUrl: String
        get() = prefs.getString("overlay_url", "") ?: ""
        set(value) = prefs.edit().putString("overlay_url", value.trim()).apply()

    var overlayWriteToken: String
        get() = prefs.getString("overlay_write_token", "") ?: ""
        set(value) = prefs.edit().putString("overlay_write_token", value).apply()

    fun readGiftRules(): MutableList<GiftRule> =
        GiftRule.listFromJson(runCatching { JSONArray(prefs.getString("gift_rules", "[]")) }.getOrNull())

    fun saveGiftRules(rules: List<GiftRule>) {
        prefs.edit().putString("gift_rules", GiftRule.listToJson(rules).toString()).apply()
    }

    fun readPresets(): MutableList<JSONObject> {
        val arr = runCatching { JSONArray(prefs.getString("saved_presets", "[]")) }.getOrNull() ?: JSONArray()
        val list = mutableListOf<JSONObject>()
        for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { list.add(it) }
        return list
    }

    fun savePresets(presets: List<JSONObject>) {
        val arr = JSONArray()
        presets.forEach { arr.put(it) }
        prefs.edit().putString("saved_presets", arr.toString()).apply()
    }

    fun savePreset(name: String) {
        val presets = readPresets()
        val normalized = name.trim()
        require(normalized.isNotEmpty()) { "Nama preset wajib diisi." }
        require(presets.none { it.optString("name").equals(normalized, true) }) { "Nama preset sudah digunakan." }
        presets.add(JSONObject().put("name", normalized).put("gifts", GiftRule.listToJson(readGiftRules())))
        savePresets(presets)
    }

    fun renamePreset(index: Int, newName: String) {
        val presets = readPresets()
        require(index in presets.indices) { "Preset tidak ditemukan." }
        val normalized = newName.trim()
        require(normalized.isNotEmpty()) { "Nama preset wajib diisi." }
        require(presets.indices.none { it != index && presets[it].optString("name").equals(normalized, true) }) {
            "Nama preset sudah digunakan."
        }
        presets[index].put("name", normalized)
        savePresets(presets)
    }

    fun deletePreset(index: Int) {
        val presets = readPresets()
        require(index in presets.indices) { "Preset tidak ditemukan." }
        presets.removeAt(index)
        savePresets(presets)
    }

    fun applyPreset(index: Int) {
        val presets = readPresets()
        require(index in presets.indices) { "Preset tidak ditemukan." }
        saveGiftRules(GiftRule.listFromJson(presets[index].optJSONArray("gifts")))
    }

    fun sharePreset(index: Int): String {
        val presets = readPresets()
        require(index in presets.indices) { "Preset tidak ditemukan." }
        val payload = JSONObject()
            .put("format", "VXLP1")
            .put("name", presets[index].optString("name"))
            .put("gifts", presets[index].optJSONArray("gifts") ?: JSONArray())
            .toString()
        val bytes = payload.toByteArray(Charsets.UTF_8)
        val encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        val checksum = MessageDigest.getInstance("SHA-256").digest(bytes)
            .take(12).joinToString("") { "%02x".format(it) }
        return "VXLP1.$encoded.$checksum"
    }

    fun importPreset(code: String): String {
        val cleaned = code.trim().replace("\\s".toRegex(), "")
        val parts = cleaned.split('.')
        require(parts.size == 3 && parts[0] == "VXLP1") { "Kode preset tidak dikenali." }
        val bytes = Base64.getUrlDecoder().decode(parts[1])
        val checksum = MessageDigest.getInstance("SHA-256").digest(bytes)
            .take(12).joinToString("") { "%02x".format(it) }
        require(checksum.equals(parts[2], true)) { "Kode preset rusak atau tidak lengkap." }
        val obj = JSONObject(bytes.toString(Charsets.UTF_8))
        require(obj.optString("format") == "VXLP1") { "Format preset tidak didukung." }
        val sourceName = obj.optString("name", "Imported")
        val name = "${sourceName} (Imported)"
        val presets = readPresets()
        val unique = generateSequence(name) { "$it Copy" }
            .first { candidate -> presets.none { it.optString("name").equals(candidate, true) } }
        presets.add(JSONObject().put("name", unique).put("gifts", obj.optJSONArray("gifts") ?: JSONArray()))
        savePresets(presets)
        return unique
    }
}
