package expo.modules.srmarechalvpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * VPN LOCAL do Sr.Marechal (Android).
 *
 * - Cria uma interface TUN só para DNS: `addDnsServer(10.8.0.1)` faz o
 *   sistema enviar as consultas DNS por essa interface. NÃO há rota
 *   0.0.0.0/0: o restante do tráfego (HTTP/HTTPS, apps) segue o caminho
 *   normal e nunca passa por aqui — nada é inspecionado nem descriptografado.
 * - Consultas a domínios bloqueados recebem NXDOMAIN (o site "não existe").
 * - As demais consultas são encaminhadas a 1.1.1.1 / 8.8.8.8 por um socket
 *   protegido (fora da VPN) e a resposta é devolvida ao solicitante.
 * - Nenhum histórico de navegação é registrado: só um contador agregado
 *   de bloqueios, salvo localmente.
 *
 * Exige build de desenvolvimento (expo prebuild / EAS). Não funciona no Expo Go.
 */
class SrMarechalVpnService : VpnService() {

  companion object {
    const val ACTION_START = "com.srmarechal.app.vpn.START"
    const val ACTION_STOP = "com.srmarechal.app.vpn.STOP"
    const val EXTRA_LEVEL = "level"
    const val PREFS_NAME = "sr_marechal_vpn"
    const val PREF_BLOCKED_COUNT = "blocked_count"
    const val PREF_LEVEL = "level"
    const val TUN_ADDRESS = "10.8.0.2"
    const val DNS_ADDRESS = "10.8.0.1"
    const val NOTIFICATION_ID = 4201
    const val CHANNEL_ID = "sr_marechal_vpn"
    private const val TAG = "SrMarechalVpn"
    private val UPSTREAMS = listOf("1.1.1.1", "8.8.8.8")

    @Volatile var isRunning: Boolean = false
      private set
    @Volatile var currentLevel: String = "mid"
      private set
  }

  private val running = AtomicBoolean(false)
  private val blockedCount = AtomicInteger(0)
  private var tun: ParcelFileDescriptor? = null
  private var worker: Thread? = null
  private var upstreamSocket: DatagramSocket? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopVpn()
        return START_NOT_STICKY
      }
      else -> {
        val level = intent?.getStringExtra(EXTRA_LEVEL)?.takeIf { it in setOf("low", "mid", "hard") } ?: "mid"
        startVpn(level)
        return START_STICKY
      }
    }
  }

  private fun startVpn(level: String) {
    if (running.getAndSet(true)) return
    currentLevel = level
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    blockedCount.set(prefs.getInt(PREF_BLOCKED_COUNT, 0))
    prefs.edit().putString(PREF_LEVEL, level).apply()

    val builder = Builder()
      .setSession("Sr.Marechal VPN")
      .addAddress(TUN_ADDRESS, 32)
      .addDnsServer(DNS_ADDRESS)
      // Sem addRoute("0.0.0.0", 0): só o DNS passa pelo TUN.
      .setMtu(1500)
    // O tráfego da VPN não pode ser bloqueado por ela mesma.
    builder.addDisallowedApplication(packageName)
    val iface = try {
      builder.establish()
    } catch (e: Exception) {
      Log.e(TAG, "Falha ao estabelecer a interface TUN", e)
      running.set(false)
      return
    }
    if (iface == null) {
      Log.e(TAG, "Builder.establish() retornou null (permissão de VPN negada?)")
      running.set(false)
      return
    }
    tun = iface
    startForegroundService()
    isRunning = true
    SrMarechalVpnModule.sendStatusChanged(this, true, level, blockedCount.get())
    worker = Thread({ runLoop(iface) }, "sr-marechal-vpn").apply { start() }
  }

  private fun runLoop(iface: ParcelFileDescriptor) {
    val input = FileInputStream(iface.fileDescriptor)
    val output = FileOutputStream(iface.fileDescriptor)
    val socket = DatagramSocket().also {
      // O socket upstream precisa ficar FORA da VPN, senão ele rotearia para si mesmo.
      protect(it)
      it.soTimeout = 3000
      upstreamSocket = it
    }
    val buffer = ByteArray(32767)
    try {
      while (running.get()) {
        val length = input.read(buffer)
        if (length <= 0) continue
        val packet = buffer.copyOf(length)
        val reply = handlePacket(packet, socket)
        if (reply != null) {
          try { output.write(reply) } catch (_: Exception) { /* interface fechada */ }
        }
      }
    } catch (e: Exception) {
      if (running.get()) Log.e(TAG, "Loop da VPN encerrado com erro", e)
    } finally {
      try { socket.close() } catch (_: Exception) {}
      try { input.close() } catch (_: Exception) {}
      try { output.close() } catch (_: Exception) {}
    }
  }

  /**
   * Trata um pacote IP lido do TUN. Retorna o pacote de resposta ou null
   * quando o pacote não é uma consulta DNS (ele é descartado — com o
   * desenho só-DNS, pacotes que não são DNS não deveriam chegar aqui).
   */
  private fun handlePacket(packet: ByteArray, socket: DatagramSocket): ByteArray? {
    if (packet.size < 20) return null
    if ((packet[0].toInt() shr 4) != 4) return null // só IPv4 nesta versão
    val ihl = (packet[0].toInt() and 0x0F) * 4
    if (packet.size < ihl + 8 || packet[9].toInt() != 17) return null // só UDP
    val destPort = ((packet[ihl + 2].toInt() and 0xFF) shl 8) or (packet[ihl + 3].toInt() and 0xFF)
    if (destPort != 53) return null
    val dnsPayload = packet.copyOfRange(ihl + 8, packet.size)
    val query = Dns.parseQuery(dnsPayload) ?: return null

    if (Blocklist.isBlocked(query.name)) {
      val count = blockedCount.incrementAndGet()
      getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putInt(PREF_BLOCKED_COUNT, count).apply()
      SrMarechalVpnModule.sendStatusChanged(this, true, currentLevel, count)
      return Dns.buildUdpReply(packet, Dns.buildNxdomain(dnsPayload, query))
    }

    // Consulta permitida: encaminha ao resolvedor upstream e devolve a resposta.
    for (upstream in UPSTREAMS) {
      try {
        val address = InetAddress.getByName(upstream)
        socket.send(DatagramPacket(dnsPayload, dnsPayload.size, address, 53))
        val responseBuffer = ByteArray(4096)
        val responsePacket = DatagramPacket(responseBuffer, responseBuffer.size)
        socket.receive(responsePacket)
        val response = responsePacket.data.copyOf(responsePacket.length)
        return Dns.buildUdpReply(packet, response)
      } catch (e: Exception) {
        Log.w(TAG, "Upstream $upstream falhou, tentando o próximo", e)
      }
    }
    return null
  }

  private fun startForegroundService() {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Sr.Marechal VPN",
        NotificationManager.IMPORTANCE_LOW,
      ).apply { description = "Indica que a proteção da VPN local está ativa." }
      manager.createNotificationChannel(channel)
    }
    val openIntent = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val notification = Notification.Builder(this, CHANNEL_ID)
      .setContentTitle("Sr.Marechal — proteção ativa")
      .setContentText("A VPN local está bloqueando sites adultos.")
      .setSmallIcon(android.R.drawable.ic_lock_lock)
      .setContentIntent(openIntent)
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      @Suppress("DEPRECATION")
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  fun stopVpn() {
    if (!running.getAndSet(false)) return
    isRunning = false
    try { upstreamSocket?.close() } catch (_: Exception) {}
    try { tun?.close() } catch (_: Exception) {}
    tun = null
    worker?.interrupt()
    worker = null
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    SrMarechalVpnModule.sendStatusChanged(this, false, currentLevel, blockedCount.get())
    stopSelf()
  }

  override fun onRevoke() {
    stopVpn()
    super.onRevoke()
  }

  override fun onDestroy() {
    stopVpn()
    super.onDestroy()
  }
}
