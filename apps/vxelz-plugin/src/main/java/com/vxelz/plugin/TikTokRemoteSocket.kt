package com.vxelz.plugin

import android.util.Log
import org.java_websocket.client.WebSocketClient
import org.java_websocket.handshake.ServerHandshake
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.TimeUnit

class TikTokRemoteSocket(
    context: android.content.Context,
    private val onEvent: (JSONObject) -> Unit,
    private val onConnection: (Boolean) -> Unit
) {
    private val client: WebSocketClient = object : WebSocketClient(URI(ApiClient.websocketUrl(context))) {
        override fun onOpen(handshakedata: ServerHandshake?) {
            onConnection(true)
        }

        override fun onMessage(message: String?) {
            if (message.isNullOrBlank()) return
            runCatching { JSONObject(message) }
                .onSuccess(onEvent)
                .onFailure { Log.w("VxelzTikTok", "Invalid connector event", it) }
        }

        override fun onClose(code: Int, reason: String?, remote: Boolean) {
            onConnection(false)
        }

        override fun onError(ex: Exception?) {
            Log.e("VxelzTikTok", "Connector WebSocket error", ex)
            onConnection(false)
        }
    }

    init {
        client.connectionLostTimeout = 0
    }

    fun connectBlocking(): Boolean = client.connectBlocking(12, TimeUnit.SECONDS)

    fun close() {
        runCatching { client.closeBlocking() }
    }
}
