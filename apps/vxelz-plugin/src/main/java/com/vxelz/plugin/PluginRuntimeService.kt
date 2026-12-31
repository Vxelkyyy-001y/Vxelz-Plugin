package com.vxelz.plugin

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import java.util.concurrent.Executors

class PluginRuntimeService : Service() {
    private val executor = Executors.newSingleThreadExecutor()
    private lateinit var prefs: PluginPrefs
    private var minecraft: MinecraftWsServer? = null
    private var tiktokSocket: TikTokRemoteSocket? = null

    override fun onCreate() {
        super.onCreate()
        prefs = PluginPrefs(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action ?: "") {
            ACTION_START_MINECRAFT -> {
                ensureForeground()
                startMinecraft()
            }
            ACTION_STOP_MINECRAFT -> {
                minecraft?.stop()
                minecraft = null
                prefs.minecraftServerRunning = false
                refreshNotification()
                stopIfIdle()
            }
            ACTION_CONNECT_TIKTOK -> {
                ensureForeground()
                val username = intent?.getStringExtra(EXTRA_USERNAME)?.takeIf { it.isNotBlank() }
                    ?: prefs.tiktokUsername
                if (username.isNotBlank()) connectTikTok(username)
            }
            ACTION_DISCONNECT_TIKTOK -> disconnectTikTok()
            ACTION_STOP_ALL -> {
                minecraft?.stop()
                minecraft = null
                tiktokSocket?.close()
                tiktokSocket = null
                prefs.minecraftServerRunning = false
                prefs.minecraftConnected = false
                prefs.tiktokConnected = false
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private fun startMinecraft() {
        if (minecraft != null) return
        val instance = MinecraftWsServer(6464) { connected ->
            prefs.minecraftConnected = connected
            refreshNotification()
        }
        minecraft = instance
        instance.start()
        prefs.minecraftServerRunning = true
        refreshNotification()
    }

    private fun connectTikTok(username: String) {
        prefs.tiktokUsername = username
        executor.execute {
            try {
                val session = ApiClient.ensureSession(this)
                val status = session.optString("status", "pending")
                prefs.registrationStatus = status
                if (status == "blocked") {
                    prefs.tiktokConnected = false
                    refreshNotification()
                    Log.w(TAG, "This Vxelz Plugin account is blocked.")
                    return@execute
                }
                if (status != "approved") {
                    prefs.tiktokConnected = false
                    refreshNotification()
                    Log.i(TAG, "Waiting for VoxelLive Key admin approval.")
                    return@execute
                }

                tiktokSocket?.close()
                val socket = TikTokRemoteSocket(
                    this,
                    onEvent = { event -> handleConnectorEvent(event) },
                    onConnection = { isOpen ->
                        if (isOpen) {
                            prefs.tiktokLatestActivity = "Terhubung ke Cloudflare; menunggu event LIVE..."
                        } else {
                            prefs.tiktokConnected = false
                            prefs.tiktokLatestActivity = "Koneksi status Cloudflare terputus."
                            refreshNotification()
                        }
                    }
                )
                tiktokSocket = socket
                if (!socket.connectBlocking()) throw IllegalStateException("TikTok connector WebSocket gagal tersambung.")
                val result = ApiClient.connectTikTok(this, username)
                prefs.tiktokConnected = result.optString("status") == "connected"
                refreshNotification()
            } catch (error: Exception) {
                prefs.tiktokConnected = false
                Log.e(TAG, "TikTok connect failed", error)
                refreshNotification()
            }
        }
    }

    private fun disconnectTikTok() {
        executor.execute {
            runCatching { ApiClient.disconnectTikTok(this) }
                .onFailure { Log.w(TAG, "TikTok disconnect request failed", it) }
            tiktokSocket?.close()
            tiktokSocket = null
            prefs.tiktokConnected = false
            refreshNotification()
            stopIfIdle()
        }
    }

    private fun handleConnectorEvent(event: org.json.JSONObject) {
        when (event.optString("type")) {
            "status" -> {
                val state = event.optString("status")
                when (state) {
                    "connected" -> {
                        prefs.tiktokConnected = true
                        prefs.tiktokLatestActivity = "LIVE terhubung: @" + prefs.tiktokUsername
                    }
                    "connecting" -> {
                        prefs.tiktokConnected = false
                        prefs.tiktokLatestActivity = event.optString("message").ifBlank { "Menghubungkan ulang ke LIVE..." }
                    }
                    "disconnected", "error" -> {
                        prefs.tiktokConnected = false
                        prefs.tiktokLatestActivity = event.optString("message").ifBlank { "TikTok terputus; mencoba ulang..." }
                    }
                }
                refreshNotification()
            }
            "viewers" -> {
                prefs.tiktokViewerCount = event.optInt("viewerCount", 0).coerceAtLeast(0)
                refreshNotification()
            }
            "activity" -> {
                prefs.tiktokLatestActivity = event.optString("message")
                refreshNotification()
            }
            "gift" -> {
                prefs.tiktokLatestActivity = "Gift: " + event.optString("giftName") + " x" + event.optInt("amount", 1)
                refreshNotification()
                publishGift(event)
            }
        }
    }

    private fun publishGift(event: org.json.JSONObject) {
        val giftId = event.optString("giftId")
        val giftName = event.optString("giftName")
        val rule = prefs.readGiftRules().firstOrNull {
            (giftId.isNotBlank() && it.giftId == giftId) ||
                (giftName.isNotBlank() && it.giftName.equals(giftName, true))
        } ?: return

        val icon = rule.iconDataUrl.ifBlank { rule.fallbackIconDataUrl }
        val payload = org.json.JSONObject()
            .put("giftId", giftId)
            .put("giftName", giftName)
            .put("giftAmount", event.optInt("amount", 1).coerceAtLeast(1))
            .put("senderName", event.optString("senderName"))
            .put("senderUsername", event.optString("senderUsername"))
            .put("iconDataUrl", icon)
            .put("customText", rule.customText)
            .put("animation", rule.animation)
            .put("durationMs", rule.durationMs)
        executor.execute {
            runCatching { OverlayApi.publish(this, payload) }
                .onFailure { Log.w(TAG, "Could not publish Gift Icon overlay", it) }
        }
    }

    private fun ensureForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun refreshNotification() {
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
    }

    private fun buildNotification(): Notification {
        val mc = if (prefs.minecraftConnected) "Connected" else if (prefs.minecraftServerRunning) "Waiting for Minecraft" else "Stopped"
        val tt = if (prefs.tiktokConnected) "LIVE Connected · " + prefs.tiktokViewerCount + " viewers" else "Disconnected"
        return Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("Vxelz Plugin")
            .setContentText("TikTok: $tt · Minecraft: $mc")
            .setOngoing(prefs.minecraftServerRunning || prefs.tiktokConnected)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel(CHANNEL_ID, "Vxelz Plugin connection status", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun stopIfIdle() {
        if (!prefs.minecraftServerRunning && !prefs.tiktokConnected) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    override fun onDestroy() {
        runCatching { minecraft?.stop() }
        runCatching { tiktokSocket?.close() }
        prefs.minecraftServerRunning = false
        prefs.minecraftConnected = false
        prefs.tiktokConnected = false
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_START_MINECRAFT = "com.vxelz.plugin.START_MINECRAFT"
        const val ACTION_STOP_MINECRAFT = "com.vxelz.plugin.STOP_MINECRAFT"
        const val ACTION_CONNECT_TIKTOK = "com.vxelz.plugin.CONNECT_TIKTOK"
        const val ACTION_DISCONNECT_TIKTOK = "com.vxelz.plugin.DISCONNECT_TIKTOK"
        const val ACTION_STOP_ALL = "com.vxelz.plugin.STOP_ALL"
        const val EXTRA_USERNAME = "username"
        private const val TAG = "VxelzRuntime"
        private const val CHANNEL_ID = "vxelz_connection"
        private const val NOTIFICATION_ID = 6464
    }
}
