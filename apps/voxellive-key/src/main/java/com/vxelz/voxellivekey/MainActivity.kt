package com.vxelz.voxellivekey

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray

class MainActivity : Activity() {
    private lateinit var list: LinearLayout
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(20), dp(18), dp(12))
            setBackgroundColor(0xFF10131B.toInt())
        }
        root.addView(TextView(this).apply {
            text = "VoxelLive Key"
            textSize = 27f
            setTextColor(0xFFFFFFFF.toInt())
        })
        root.addView(TextView(this).apply {
            text = "Persetujuan aplikasi Vxelz Plugin · Block Pelanggan"
            textSize = 13f
            setTextColor(0xFFBFC4D4.toInt())
            setPadding(0, dp(4), 0, dp(14))
        })
        status = TextView(this).apply {
            setTextColor(0xFFBFC4D4.toInt())
            text = "Menunggu data."
        }
        root.addView(status)
        root.addView(Button(this).apply {
            text = "Refresh Pelanggan"
            setOnClickListener { refreshAccounts() }
        })
        val scroll = ScrollView(this)
        list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(8), 0, dp(8))
        }
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        refreshAccounts()
    }

    private fun refreshAccounts() {
        status.text = "Memuat daftar pelanggan..."
        Thread {
            try {
                val accounts = AdminApi.accounts()
                runOnUiThread {
                    renderAccounts(accounts)
                    status.text = "${accounts.length()} pelanggan"
                }
            } catch (error: Exception) {
                runOnUiThread {
                    status.text = error.message ?: "Gagal memuat pelanggan."
                    Toast.makeText(this, status.text, Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    private fun renderAccounts(accounts: JSONArray) {
        list.removeAllViews()
        if (accounts.length() == 0) {
            list.addView(TextView(this).apply {
                text = "Belum ada permintaan pelanggan."
                setTextColor(0xFFFFFFFF.toInt())
                setPadding(0, dp(16), 0, dp(16))
            })
            return
        }
        for (i in 0 until accounts.length()) {
            val account = accounts.optJSONObject(i) ?: continue
            val accountId = account.optString("accountId")
            val accountStatus = account.optString("status")
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(12), dp(12), dp(12), dp(12))
                setBackgroundColor(0xFF1B2230.toInt())
            }
            card.addView(TextView(this).apply {
                text = account.optString("tiktokUsername").ifBlank { "TikTok username belum dihubungkan" }
                textSize = 16f
                setTextColor(0xFFFFFFFF.toInt())
            })
            card.addView(TextView(this).apply {
                text = "Status: $accountStatus\nID: $accountId"
                textSize = 11f
                setTextColor(0xFFBFC4D4.toInt())
                setPadding(0, dp(5), 0, dp(8))
            })
            val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            if (accountStatus == "pending") {
                actions.addView(Button(this@MainActivity).apply {
                    text = "Setujui"
                    setOnClickListener {
                        confirmAction("Setujui aplikasi ini?") {
                            runAdminAction { AdminApi.approve(accountId) }
                        }
                    }
                }, LinearLayout.LayoutParams(0, dp(46), 1f))
            }
            if (accountStatus != "blocked") {
                actions.addView(Button(this@MainActivity).apply {
                    text = "Block Pelanggan"
                    setOnClickListener {
                        confirmAction("Block pelanggan ini?") {
                            runAdminAction { AdminApi.block(accountId) }
                        }
                    }
                }, LinearLayout.LayoutParams(0, dp(46), 1f))
            }
            card.addView(actions)
            list.addView(card, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
        }
    }

    private fun confirmAction(message: String, action: () -> Unit) {
        AlertDialog.Builder(this)
            .setMessage(message)
            .setNegativeButton("Batal", null)
            .setPositiveButton("Lanjutkan") { _, _ -> action() }
            .show()
    }

    private fun runAdminAction(action: () -> Unit) {
        status.text = "Memproses..."
        Thread {
            try {
                action()
                runOnUiThread {
                    Toast.makeText(this, "Perubahan berhasil disimpan.", Toast.LENGTH_SHORT).show()
                    refreshAccounts()
                }
            } catch (error: Exception) {
                runOnUiThread {
                    status.text = error.message ?: "Aksi admin gagal."
                    Toast.makeText(this, status.text, Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
