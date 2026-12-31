package com.vxelz.plugin

import org.json.JSONArray
import org.json.JSONObject

data class GiftRule(
    val giftName: String,
    val giftId: String,
    val iconUri: String = "",
    val customText: String = "",
    val animation: String = "Glow + Rotate + Pulse",
    val durationMs: Long = 4500,
    val fallbackIconUri: String = ""
) {
    fun toJson(): JSONObject = JSONObject()
        .put("giftName", giftName)
        .put("giftId", giftId)
        .put("iconUri", iconUri)
        .put("customText", customText)
        .put("animation", animation)
        .put("durationMs", durationMs)
        .put("fallbackIconUri", fallbackIconUri)

    companion object {
        fun fromJson(json: JSONObject) = GiftRule(
            giftName = json.optString("giftName"),
            giftId = json.optString("giftId"),
            iconUri = json.optString("iconUri"),
            customText = json.optString("customText"),
            animation = json.optString("animation", "Glow + Rotate + Pulse"),
            durationMs = json.optLong("durationMs", 4500).coerceIn(1500, 30000),
            fallbackIconUri = json.optString("fallbackIconUri")
        )

        fun listToJson(rules: List<GiftRule>): JSONArray =
            JSONArray().apply { rules.forEach { put(it.toJson()) } }

        fun listFromJson(array: JSONArray?): MutableList<GiftRule> {
            val result = mutableListOf<GiftRule>()
            if (array == null) return result
            for (i in 0 until array.length()) {
                val item = array.optJSONObject(i) ?: continue
                val rule = fromJson(item)
                if (rule.giftName.isNotBlank() || rule.giftId.isNotBlank()) result.add(rule)
            }
            return result
        }
    }
}
