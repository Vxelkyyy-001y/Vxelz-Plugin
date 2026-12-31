package com.vxelz.plugin

import android.util.Log
import org.java_websocket.WebSocket
import org.java_websocket.drafts.Draft_6455
import org.java_websocket.protocols.IProtocol
import org.java_websocket.protocols.Protocol
import org.java_websocket.server.WebSocketServer
import org.json.JSONObject
import java.net.InetSocketAddress
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Minecraft Bedrock /connect WebSocket endpoint.
 * Implements the Bedrock commandRequest handshake and optional MC WebSocket encryption.
 */
class MinecraftWsServer(
    private val port: Int,
    private val onConnectionChanged: (Boolean) -> Unit
) {
    private val lock = Any()
    private var socket: WebSocket? = null
    private var encryption: EncryptionSession? = null
    private var encryptionReady = false
    private var pendingEncryptionRequest: String? = null
    private val queuedCommands = ArrayDeque<String>()
    private var keyPair: KeyPair? = null
    private var salt = ByteArray(16)

    private val server: WebSocketServer = object : WebSocketServer(
        InetSocketAddress("0.0.0.0", port),
        listOf(
            Draft_6455(
                emptyList(),
                listOf<IProtocol>(Protocol("com.microsoft.minecraft.wsencrypt"))
            )
        )
    ) {
        override fun onOpen(conn: WebSocket, handshake: org.java_websocket.handshake.ClientHandshake) {
            synchronized(lock) {
                socket?.takeIf { it.isOpen }?.close(1000, "One Minecraft connection per account")
                socket = conn
                encryption = null
                encryptionReady = false
                queuedCommands.clear()
                keyPair = generateKeyPair()
                SecureRandom().nextBytes(salt)
            }
            onConnectionChanged(true)
            sendCommandRequest(conn, "getlocalplayername")
            Thread {
                try { Thread.sleep(3500) } catch (_: InterruptedException) { return@Thread }
                synchronized(lock) {
                    if (socket === conn && !encryptionReady) {
                        encryptionReady = true
                        flushQueuedLocked()
                    }
                }
            }.start()
        }

        override fun onMessage(conn: WebSocket, message: String) {
            handleIncoming(conn, message.toByteArray(StandardCharsets.UTF_8), false)
        }

        override fun onMessage(conn: WebSocket, message: ByteBuffer) {
            val input = ByteArray(message.remaining())
            message.get(input)
            handleIncoming(conn, input, true)
        }

        override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) {
            var changed = false
            synchronized(lock) {
                if (socket === conn) {
                    socket = null
                    encryption = null
                    encryptionReady = false
                    queuedCommands.clear()
                    changed = true
                }
            }
            if (changed) onConnectionChanged(false)
        }

        override fun onError(conn: WebSocket?, ex: Exception) {
            Log.e("VxelzMinecraftWS", "WebSocket error", ex)
        }

        override fun onStart() {
            Log.i("VxelzMinecraftWS", "Minecraft WebSocket listening on $port")
        }
    }

    fun start() {
        if (!server.isRunning) server.start()
    }

    fun stop() {
        synchronized(lock) {
            socket?.close(1000, "Vxelz Plugin stopped")
            socket = null
            encryption = null
            encryptionReady = false
            queuedCommands.clear()
        }
        runCatching { server.stop(1000) }
        onConnectionChanged(false)
    }

    fun sendMinecraftCommand(command: String) {
        val normalized = command.trim().removePrefix("/")
        if (normalized.isBlank()) return
        synchronized(lock) {
            if (socket?.isOpen != true) {
                Log.w("VxelzMinecraftWS", "Command skipped: Minecraft is not connected")
                return
            }
            if (!encryptionReady) {
                queuedCommands.addLast(normalized)
                return
            }
            sendPacketLocked(normalized)
        }
    }

    private fun handleIncoming(conn: WebSocket, raw: ByteArray, binary: Boolean) {
        val plain = synchronized(lock) {
            val session = encryption
            if (binary && session != null) session.decrypt(raw) else raw
        }
        val packet = runCatching { JSONObject(String(plain, StandardCharsets.UTF_8)) }.getOrNull() ?: return
        val header = packet.optJSONObject("header") ?: return
        if (header.optString("messagePurpose") != "commandResponse") return
        val body = packet.optJSONObject("body") ?: return

        if (body.has("localplayername") && pendingEncryptionRequest == null) {
            requestEncryption(conn)
            return
        }
        val clientPublicKey = body.optString("publicKey")
        if (clientPublicKey.isNotBlank()) {
            val established = runCatching { establishEncryption(clientPublicKey) }.isSuccess
            synchronized(lock) {
                if (socket === conn) {
                    encryptionReady = true
                    if (!established) encryption = null
                    flushQueuedLocked()
                }
            }
            return
        }
        if (pendingEncryptionRequest != null &&
            (body.has("statusCode") || body.has("statusMessage"))) {
            synchronized(lock) {
                encryptionReady = true
                encryption = null
                pendingEncryptionRequest = null
                flushQueuedLocked()
            }
        }
    }

    private fun requestEncryption(conn: WebSocket) {
        synchronized(lock) {
            if (socket !== conn || pendingEncryptionRequest != null) return
            val pair = keyPair ?: return
            val key = Base64.getEncoder().withoutPadding().encodeToString(pair.public.encoded)
            val encodedSalt = Base64.getEncoder().withoutPadding().encodeToString(salt)
            pendingEncryptionRequest = "enableencryption"
            sendCommandRequest(conn, "enableencryption \"$key\" \"$encodedSalt\"")
        }
    }

    private fun establishEncryption(encodedClientKey: String) {
        val pair = synchronized(lock) { keyPair } ?: error("Server key missing")
        val clientBytes = Base64.getDecoder().decode(encodedClientKey)
        val clientKey = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(clientBytes))
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(pair.private)
        agreement.doPhase(clientKey, true)
        val fullSecret = agreement.generateSecret()
        val sharedSecret = fullSecret.dropWhile { it == 0.toByte() }.toByteArray()
        val material = ByteArray(salt.size + sharedSecret.size)
        System.arraycopy(salt, 0, material, 0, salt.size)
        System.arraycopy(sharedSecret, 0, material, salt.size, sharedSecret.size)
        val keyBytes = MessageDigest.getInstance("SHA-256").digest(material)
        val iv = keyBytes.copyOfRange(0, 16)
        synchronized(lock) {
            encryption = EncryptionSession(keyBytes, iv)
            pendingEncryptionRequest = null
        }
    }

    private fun sendCommandRequest(conn: WebSocket, commandLine: String) {
        val packet = JSONObject()
            .put("header", JSONObject()
                .put("requestId", UUID.randomUUID().toString())
                .put("messagePurpose", "commandRequest")
                .put("version", 1))
            .put("body", JSONObject()
                .put("version", 1)
                .put("commandLine", commandLine))
            .toString()
        if (conn.isOpen) conn.send(packet)
    }

    private fun sendPacketLocked(commandLine: String) {
        val conn = socket ?: return
        val packet = JSONObject()
            .put("header", JSONObject()
                .put("requestId", UUID.randomUUID().toString())
                .put("messagePurpose", "commandRequest")
                .put("version", 1))
            .put("body", JSONObject()
                .put("version", 1)
                .put("commandLine", commandLine))
            .toString()
            .toByteArray(StandardCharsets.UTF_8)
        val session = encryption
        if (session == null) conn.send(String(packet, StandardCharsets.UTF_8))
        else conn.send(ByteBuffer.wrap(session.encrypt(packet)))
    }

    private fun flushQueuedLocked() {
        while (queuedCommands.isNotEmpty() && socket?.isOpen == true) {
            sendPacketLocked(queuedCommands.removeFirst())
        }
    }

    private fun generateKeyPair(): KeyPair {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp384r1"))
        return generator.generateKeyPair()
    }

    private class EncryptionSession(key: ByteArray, iv: ByteArray) {
        private val encryptor: Cipher = Cipher.getInstance("AES/CFB8/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
        }
        private val decryptor: Cipher = Cipher.getInstance("AES/CFB8/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
        }
        @Synchronized fun encrypt(data: ByteArray): ByteArray = encryptor.update(data) ?: ByteArray(0)
        @Synchronized fun decrypt(data: ByteArray): ByteArray = decryptor.update(data) ?: ByteArray(0)
    }
}
