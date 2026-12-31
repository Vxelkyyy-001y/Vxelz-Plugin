package com.vxelz.plugin

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import java.io.ByteArrayOutputStream
import java.net.NetworkInterface
import java.util.Base64

class MainActivity : Activity() {
    private lateinit var prefs: PluginPrefs
    private lateinit var page: LinearLayout
    private lateinit var wsStatus: TextView
    private lateinit var ttStatus: TextView
    private lateinit var approvalStatus: TextView
    private lateinit var overlayValue: TextView
    private val handler = Handler(Looper.getMainLooper())
    private var pendingImageCallback: ((String) -> Unit)? = null

    private val statusUpdater = object : Runnable {
        override fun run() {
            if (!isFinishing) {
                updateDashboardStatuses()
                handler.postDelayed(this, 1200)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = PluginPrefs(this)
        requestNotificationPermission()
        buildShell()
        showDashboard()
        handler.post(statusUpdater)
        if (prefs.autoConnect && prefs.tiktokUsername.isNotBlank()) {
            startRuntime(PluginRuntimeService.ACTION_AUTO_START)
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(statusUpdater)
        super.onDestroy()
    }

    private fun buildShell() {
        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(18), dp(16), dp(12))
            setBackgroundColor(0xFF10131B.toInt())
        }
        outer.addView(TextView(this).apply {
            text = "Vxelz Plugin"
            textSize = 27f
            setTextColor(0xFFFFFFFF.toInt())
            setPadding(0, 0, 0, dp(12))
        })
        val nav = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("Dashboard", "Gift Icons", "Presets").forEachIndexed { index, label ->
            nav.addView(Button(this).apply {
                text = label
                textSize = 11f
                setOnClickListener {
                    when (index) {
                        0 -> showDashboard()
                        1 -> showGifts()
                        else -> showPresets()
                    }
                }
            }, LinearLayout.LayoutParams(0, dp(44), 1f))
        }
        outer.addView(nav)
        val scroll = ScrollView(this)
        page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(12), 0, dp(12))
        }
        scroll.addView(page)
        outer.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(outer)
    }

    private fun showDashboard() {
        page.removeAllViews()
        heading("Connection status")
        wsStatus = text("")
        ttStatus = text("")
        approvalStatus = text("")
        page.addView(wsStatus)
        page.addView(ttStatus)
        page.addView(approvalStatus)

        page.addView(button(if (prefs.minecraftServerRunning) "Stop WebSocket" else "Start WebSocket") {
            val action = if (prefs.minecraftServerRunning) {
                PluginRuntimeService.ACTION_STOP_MINECRAFT
            } else {
                PluginRuntimeService.ACTION_START_MINECRAFT
            }
            startRuntime(action)
            toast("Permintaan WebSocket dikirim.")
        })

        heading("TikTok Username Connect")
        val username = editText("Username TikTok, tanpa @").apply { setText(prefs.tiktokUsername) }
        page.addView(username)
        val connectRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        connectRow.addView(button("Connect TikTok") {
            val value = username.text.toString().trim().removePrefix("@")
            if (value.isBlank()) {
                toast("Masukkan username TikTok.")
            } else {
                prefs.tiktokUsername = value
                startRuntime(PluginRuntimeService.ACTION_CONNECT_TIKTOK, value)
                toast("Permintaan koneksi TikTok dikirim.")
            }
        }, LinearLayout.LayoutParams(0, dp(48), 1f))
        connectRow.addView(button("Disconnect") {
            startRuntime(PluginRuntimeService.ACTION_DISCONNECT_TIKTOK)
        }, LinearLayout.LayoutParams(0, dp(48), 1f))
        page.addView(connectRow)

        page.addView(Switch(this).apply {
            text = "Auto Connect TikTok"
            setTextColor(0xFFFFFFFF.toInt())
            isChecked = prefs.autoConnect
            setOnCheckedChangeListener { _, checked ->
                prefs.autoConnect = checked
                if (checked && prefs.tiktokUsername.isNotBlank()) {
                    startRuntime(PluginRuntimeService.ACTION_AUTO_START)
                }
            }
        })

        heading("Public Gift Icon Overlay URL")
        overlayValue = text(prefs.overlayUrl.ifBlank { "URL belum dibuat." })
        page.addView(overlayValue)
        page.addView(button("Create Public Overlay URL") {
            Thread {
                try {
                    val url = OverlayApi.createPublicUrl(this)
                    runOnUiThread {
                        overlayValue.text = url
                        toast("Public Overlay URL berhasil dibuat.")
                    }
                } catch (error: Exception) {
                    runOnUiThread { toast(error.message ?: "Gagal membuat URL overlay.") }
                }
            }.start()
        })
        page.addView(button("Copy Overlay URL") { copyText(prefs.overlayUrl) })
        page.addView(text("Minecraft Connect Command"))
        val command = "/connect ws://${localIp()}:6464"
        page.addView(text(command))
        page.addView(button("Copy Minecraft Connect Command") { copyText(command) })
        updateDashboardStatuses()
    }

    private fun showGifts() {
        page.removeAllViews()
        heading("Gift Icon")
        page.addView(button("＋ Add Gift") { openGiftEditor(null) })
        val rules = prefs.readGiftRules()
        if (rules.isEmpty()) page.addView(text("Belum ada Gift Icon."))
        rules.forEachIndexed { index, rule ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(12), dp(10), dp(12), dp(10))
                setBackgroundColor(0xFF1B2230.toInt())
            }
            card.addView(text("${rule.giftName} · ID ${rule.giftId}"))
            card.addView(text(rule.customText))
            card.addView(text("${rule.animation} · ${rule.durationMs} ms"))
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            row.addView(button("Edit") { openGiftEditor(index) }, LinearLayout.LayoutParams(0, dp(44), 1f))
            row.addView(button("Delete") {
                val updated = prefs.readGiftRules()
                if (index in updated.indices) updated.removeAt(index)
                prefs.saveGiftRules(updated)
                showGifts()
            }, LinearLayout.LayoutParams(0, dp(44), 1f))
            card.addView(row)
            page.addView(card, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        }
    }

    private fun openGiftEditor(index: Int?) {
        val existing = index?.let { prefs.readGiftRules().getOrNull(it) }
        var iconData = existing?.iconDataUrl.orEmpty()
        var fallbackData = existing?.fallbackIconDataUrl.orEmpty()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(4))
        }
        val name = editText("Gift Name").apply { setText(existing?.giftName.orEmpty()) }
        val id = editText("Gift ID").apply { setText(existing?.giftId.orEmpty()) }
        val custom = editText("Custom Text").apply { setText(existing?.customText.orEmpty()) }
        val duration = editText("Display Duration (ms)").apply {
            inputType = 2
            setText((existing?.durationMs ?: 4500L).toString())
        }
        val animation = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@MainActivity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("Glow", "Rotate", "Pulse", "Glow + Rotate + Pulse", "Glow + Rotate", "Glow + Pulse", "Rotate + Pulse")
            )
            val selected = (0 until count).firstOrNull {
                getItemAtPosition(it).toString() == existing?.animation
            } ?: 3
            setSelection(selected)
        }
        val iconLabel = text(if (iconData.isBlank()) "Gift icon belum dipilih" else "Gift icon tersimpan")
        val fallbackLabel = text(if (fallbackData.isBlank()) "Fallback icon belum dipilih" else "Fallback icon tersimpan")
        box.addView(name)
        box.addView(id)
        box.addView(custom)
        box.addView(button("Choose Gift Icon") {
            pendingImageCallback = { data ->
                iconData = data
                iconLabel.text = "Gift icon dipilih"
            }
            chooseImage()
        })
        box.addView(iconLabel)
        box.addView(button("Choose Fallback Icon") {
            pendingImageCallback = { data ->
                fallbackData = data
                fallbackLabel.text = "Fallback icon dipilih"
            }
            chooseImage()
        })
        box.addView(fallbackLabel)
        box.addView(text("Animation"))
        box.addView(animation)
        box.addView(duration)
        AlertDialog.Builder(this)
            .setTitle(if (existing == null) "Add Gift Icon" else "Edit Gift Icon")
            .setView(box)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save") { _, _ ->
                val giftName = name.text.toString().trim()
                val giftId = id.text.toString().trim()
                if (giftName.isBlank() && giftId.isBlank()) {
                    toast("Gift Name atau Gift ID wajib diisi.")
                } else {
                    val rule = GiftRule(
                        giftName = giftName,
                        giftId = giftId,
                        iconDataUrl = iconData,
                        customText = custom.text.toString().trim(),
                        animation = animation.selectedItem.toString(),
                        durationMs = (duration.text.toString().toLongOrNull() ?: 4500L).coerceIn(1000, 30000),
                        fallbackIconDataUrl = fallbackData
                    )
                    val updated = prefs.readGiftRules()
                    if (index == null) updated.add(rule) else if (index in updated.indices) updated[index] = rule
                    prefs.saveGiftRules(updated)
                    showGifts()
                }
            }.show()
    }

    private fun showPresets() {
        page.removeAllViews()
        heading("Saved Preset")
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        row.addView(button("Save Preset") {
            val input = editText("Preset name")
            AlertDialog.Builder(this).setTitle("Save Preset").setView(input)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save") { _, _ ->
                    runCatching { prefs.savePreset(input.text.toString()) }
                        .onSuccess { showPresets(); toast("Preset disimpan.") }
                        .onFailure { toast(it.message ?: "Gagal menyimpan preset.") }
                }.show()
        }, LinearLayout.LayoutParams(0, dp(48), 1f))
        row.addView(button("Import Preset") { promptImportPreset() }, LinearLayout.LayoutParams(0, dp(48), 1f))
        page.addView(row)
        prefs.readPresets().forEachIndexed { index, preset ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(12), dp(10), dp(12), dp(10))
                setBackgroundColor(0xFF1B2230.toInt())
            }
            card.addView(text(preset.optString("name")))
            val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            actions.addView(button("Load") {
                runCatching { prefs.applyPreset(index) }
                    .onSuccess { toast("Preset diterapkan."); showGifts() }
                    .onFailure { toast(it.message ?: "Gagal menerapkan preset.") }
            }, LinearLayout.LayoutParams(0, dp(42), 1f))
            actions.addView(button("Share") {
                runCatching { prefs.sharePreset(index) }
                    .onSuccess { shareText(it) }
                    .onFailure { toast(it.message ?: "Gagal membagikan preset.") }
            }, LinearLayout.LayoutParams(0, dp(42), 1f))
            actions.addView(button("Rename") { promptRenamePreset(index, preset.optString("name")) },
                LinearLayout.LayoutParams(0, dp(42), 1f))
            actions.addView(button("Delete") {
                AlertDialog.Builder(this).setMessage("Hapus preset ini?")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Delete") { _, _ ->
                        prefs.deletePreset(index)
                        showPresets()
                    }.show()
            }, LinearLayout.LayoutParams(0, dp(42), 1f))
            card.addView(actions)
            page.addView(card, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        }
    }

    private fun promptImportPreset() {
        val input = editText("Paste preset share code")
        AlertDialog.Builder(this).setTitle("Import Preset").setView(input)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Import") { _, _ ->
                runCatching { prefs.importPreset(input.text.toString()) }
                    .onSuccess { toast("Preset diimpor: $it"); showPresets() }
                    .onFailure { toast(it.message ?: "Import preset gagal.") }
            }.show()
    }

    private fun promptRenamePreset(index: Int, old: String) {
        val input = editText("New name").apply { setText(old) }
        AlertDialog.Builder(this).setTitle("Rename Preset").setView(input)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save") { _, _ ->
                runCatching { prefs.renamePreset(index, input.text.toString()) }
                    .onSuccess { showPresets() }
                    .onFailure { toast(it.message ?: "Rename gagal.") }
            }.show()
    }

    private fun chooseImage() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        @Suppress("DEPRECATION")
        startActivityForResult(intent, REQUEST_IMAGE)
    }

    @Deprecated("Using the platform document picker for broad compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_IMAGE || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        val callback = pendingImageCallback ?: return
        Thread {
            try {
                val bitmap = contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it) }
                    ?: throw IllegalStateException("File gambar tidak dapat dibaca.")
                val scaled = if (bitmap.width > 512 || bitmap.height > 512) {
                    val ratio = minOf(512f / bitmap.width, 512f / bitmap.height)
                    Bitmap.createScaledBitmap(
                        bitmap,
                        (bitmap.width * ratio).toInt().coerceAtLeast(1),
                        (bitmap.height * ratio).toInt().coerceAtLeast(1),
                        true
                    )
                } else bitmap
                var bytes = ByteArray(0)
                for (quality in listOf(82, 70, 58, 45)) {
                    val output = ByteArrayOutputStream()
                    scaled.compress(Bitmap.CompressFormat.WEBP, quality, output)
                    bytes = output.toByteArray()
                    if (bytes.size <= 72 * 1024) break
                }
                if (scaled !== bitmap) scaled.recycle()
                if (!bitmap.isRecycled) bitmap.recycle()
                if (bytes.size > 72 * 1024) throw IllegalArgumentException("Gambar terlalu besar setelah dikompres.")
                val encoded = "data:image/webp;base64," + Base64.getEncoder().encodeToString(bytes)
                runOnUiThread {
                    callback(encoded)
                    pendingImageCallback = null
                }
            } catch (error: Exception) {
                runOnUiThread { toast(error.message ?: "Gagal membaca gambar.") }
            }
        }.start()
    }

    private fun updateDashboardStatuses() {
        if (!::wsStatus.isInitialized) return
        wsStatus.text = "Minecraft WebSocket: ${if (prefs.minecraftServerRunning) "Running" else "Stopped"} · Player: ${if (prefs.minecraftConnected) "Connected" else "Disconnected"}"
        ttStatus.text = "TikTok: ${if (prefs.tiktokConnected) "Connected" else "Disconnected"}"
        approvalStatus.text = "Approval: ${prefs.registrationStatus}"
        if (::overlayValue.isInitialized) overlayValue.text = prefs.overlayUrl.ifBlank { "URL belum dibuat." }
    }

    private fun startRuntime(action: String, username: String? = null) {
        val intent = Intent(this, PluginRuntimeService::class.java).setAction(action)
        if (username != null) intent.putExtra(PluginRuntimeService.EXTRA_USERNAME, username)
        val stopOnly = action == PluginRuntimeService.ACTION_STOP_MINECRAFT ||
            action == PluginRuntimeService.ACTION_DISCONNECT_TIKTOK ||
            action == PluginRuntimeService.ACTION_STOP_ALL
        if (Build.VERSION.SDK_INT >= 26 && !stopOnly) startForegroundService(intent) else startService(intent)
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 644)
        }
    }

    private fun localIp(): String = runCatching {
        java.util.Collections.list(NetworkInterface.getNetworkInterfaces())
            .flatMap { java.util.Collections.list(it.inetAddresses) }
            .firstOrNull { !it.isLoopbackAddress && it.hostAddress?.contains(':') == false }
            ?.hostAddress ?: "127.0.0.1"
    }.getOrDefault("127.0.0.1")

    private fun copyText(value: String) {
        if (value.isBlank()) return toast("Belum ada URL untuk disalin.")
        val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Vxelz Plugin", value))
        toast("Disalin.")
    }

    private fun shareText(value: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, value)
        }
        startActivity(Intent.createChooser(intent, "Share Preset"))
    }

    private fun heading(value: String) {
        page.addView(TextView(this).apply {
            text = value
            textSize = 19f
            setTextColor(0xFF9C8CFF.toInt())
            setPadding(0, dp(14), 0, dp(8))
        })
    }

    private fun text(value: String): TextView = TextView(this).apply {
        text = value
        textSize = 14f
        setTextColor(0xFFE8EAF2.toInt())
        setPadding(0, dp(6), 0, dp(6))
    }

    private fun editText(hintText: String): EditText = EditText(this).apply {
        hint = hintText
        setHintTextColor(0xFF9299AA.toInt())
        setTextColor(0xFFFFFFFF.toInt())
        textSize = 14f
        setSingleLine(true)
    }

    private fun button(label: String, action: () -> Unit): Button = Button(this).apply {
        text = label
        textSize = 12f
        setOnClickListener { action() }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    companion object { private const val REQUEST_IMAGE = 6402 }
}
