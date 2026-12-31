package com.vxelz.plugin

import android.util.Log
import org.java_websocket.client.WebSocketClient
import org.java_websocket.handshake.ServerHandshake
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.TimeUnit

class TikTokRemoteSocket(
    websocketUrl: String,
    private val onEvent: (JSONObject) -> Unit,
    private val onConnection: (Boolean, Int, String?) -> Unit
) {
    private val client: WebSocketClient = object : WebSocketClient(URI(websocketUrl)) {
        override fun onOpen(handshakedata: ServerHandshake?) {
            onConnection(true, 0, null)
        }

        override fun onMessage(message: String?) {
            if (message.isNullOrBlank()) return
            runCatching {
                val bundle = JSONObject(message)
                val messages = bundle.optJSONArray("messages")
                if (messages != null) {
                    for (index in 0 until messages.length()) {
                        messages.optJSONObject(index)?.let(::dispatch)
                    }
                } else {
                    dispatch(bundle)
                }
            }.onFailure {
                Log.w("VxelzTikTok", "Invalid Euler Stream event", it)
            }
        }

        override fun onClose(code: Int, reason: String?, remote: Boolean) {
            onConnection(false, code, reason)
        }

        override fun onError(ex: Exception?) {
            Log.e("VxelzTikTok", "Euler Stream WebSocket error", ex)
            onConnection(false, -1, ex?.message)
        }
    }

    init {
        client.connectionLostTimeout = 30
    }

    fun connectBlocking(): Boolean = client.connectBlocking(15, TimeUnit.SECONDS)

    fun close() {
        runCatching { client.closeBlocking() }
    }

    private fun dispatch(message: JSONObject) {
        val type = message.optString("type")
        val data = message.optJSONObject("data") ?: message
        when (type) {
            "roomInfo" -> {
                val owner = data.optJSONObject("owner") ?: data.optJSONObject("user") ?: JSONObject()
                val viewers = data.optInt(
                    "userCount",
                    data.optInt("viewerCount", data.optInt("totalUser", 0))
                )
                onEvent(
                    JSONObject()
                        .put("type", "status")
                        .put("status", "connected")
                        .put("username", owner.optString("uniqueId"))
                        .put("displayName", owner.optString("nickname"))
                        .put("viewerCount", viewers)
                        .put("roomId", data.optString("roomId"))
                )
            }

            "WebcastRoomUserSeqMessage" -> {
                onEvent(
                    JSONObject()
                        .put("type", "viewers")
                        .put("viewerCount", data.optInt("userCount", data.optInt("viewerCount", 0)))
                )
            }

            "WebcastGiftMessage" -> {
                val giftDetails = data.optJSONObject("giftDetails")
                    ?: data.optJSONObject("gift")
                    ?: JSONObject()
                val user = data.optJSONObject("user") ?: JSONObject()
                val giftType = giftDetails.optInt("giftType", 0)
                val repeatEnd = data.optInt("repeatEnd", 1)
                if (giftType == 1 && repeatEnd == 0) return

                val giftName = firstNonBlank(
                    giftDetails.optString("giftName"),
                    giftDetails.optString("name"),
                    data.optString("giftName")
                )
                onEvent(
                    JSONObject()
                        .put("type", "gift")
                        .put("giftId", data.optString("giftId"))
                        .put("giftName", giftName)
                        .put("amount", data.optInt("repeatCount", 1).coerceAtLeast(1))
                        .put("senderName", firstNonBlank(user.optString("nickname"), user.optString("displayId")))
                        .put("senderUsername", firstNonBlank(user.optString("uniqueId"), user.optString("displayId")))
                )
            }

            "WebcastChatMessage" -> {
                val user = data.optJSONObject("user") ?: JSONObject()
                val comment = data.optString("comment")
                if (comment.isNotBlank()) {
                    onEvent(
                        JSONObject()
                            .put("type", "activity")
                            .put("message", firstNonBlank(user.optString("nickname"), user.optString("uniqueId")) + ": " + comment)
                    )
                }
            }

            "WebcastMemberMessage" -> {
                val user = data.optJSONObject("user") ?: JSONObject()
                val name = firstNonBlank(user.optString("nickname"), user.optString("uniqueId"))
                if (name.isNotBlank()) {
                    onEvent(JSONObject().put("type", "activity").put("message", "$name joined the LIVE"))
                }
            }

            "WebcastControlMessage" -> {
                onEvent(JSONObject().put("type", "activity").put("message", "LIVE status changed"))
            }
        }
    }

    private fun firstNonBlank(vararg values: String): String =
        values.firstOrNull { it.isNotBlank() }.orEmpty()
}
