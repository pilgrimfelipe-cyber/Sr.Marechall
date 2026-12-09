package expo.modules.srmarechalvpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * VPN LOCAL do Sr.Marechal (Android).
 *
 * - Cria uma interface TUN só para DNS: `addDnsServer(10.8.0.1)` faz o
 *   sistema enviar as consultas DNS por essa interface, e uma rota restrita
 *   `addRoute("10.8.0.1", 32)` garante que só o tráfego para o DNS virtual
 *   entra no TUN. NÃO há rota 0.0.0.0/0: o restante do tráfego (HTTP/HTTPS,
 *   apps) segue o caminho normal e nunca passa por aqui — nada é
 *   inspecionado nem descriptografado.
 * - Consultas a domínios bloqueados recebem NXDOMAIN (o site "não existe").
 * - As demais consultas são encaminhadas a resolvedores DNS externos
 *   (1.1.1.1 / 8.8.8.8 — Cloudflare/Google) por um socket protegido (fora
 *   da VPN) e a resposta é devolvida ao solicitante. "Sem servidor VPN
 *   remoto" NÃO significa "sem resolvedor externo": as consultas permitidas
 *   saem do aparelho para esses resolvedores (ver README do módulo).
 * - FAIL-CLOSED: nos níveis Mid/Hard, o serviço usa somente os resolvedores
 *   configurados. Se nenhum responder, a consulta fica sem resposta em vez
 *   de recorrer silenciosamente ao DNS da operadora. Só o nível Low usa o
 *   DNS da rede como reserva para priorizar disponibilidade.
 * - SAFESEARCH (padrão ligado): com ele ativo, as consultas permitidas
 *   vão para resolvedores de família — Cloudflare for Families
 *   (1.1.1.3 / 1.0.0.3, bloqueia adulto + malware) e OpenDNS FamilyShield
 *   (208.67.222.123 / 208.67.220.123) em vez de 1.1.1.1 / 8.8.8.8.
 *   Além disso, Google, Bing e DuckDuckGo são respondidos com CNAME para
 *   seus endereços de busca segura. Em Mid/Hard, falha dos resolvedores
 *   não aciona DNS alternativo; no Low, a reserva da rede pode não aplicar
 *   o filtro de família e isso é informado na interface.
 * - PALAVRAS-CHAVE BLOQUEADAS: o usuário cadastra palavras na tela de
 *   Proteção/VPN (ex.: "mulheres nuas"). Toda consulta DNS cujo domínio
 *   contenha uma palavra cadastrada recebe NXDOMAIN, igual ao bloqueio
 *   da lista de domínios, e conta no contador de bloqueios. Limite
 *   honesto: a VPN é só DNS e não lê o texto digitado dentro de uma
 *   busca HTTPS — a palavra trava o DOMÍNIO que a contém, não a busca
 *   em si; os resultados de busca são cobertos pelo SafeSearch forçado.
 * - SESSÃO COM PRAZO: a VPN só liga quando o usuário ativa na home,
 *   escolhendo 1h, 3h, 12h, 24h ou Indefinido. O prazo vai junto para o
 *   serviço, que desliga sozinho quando ele vence (mesmo com o app
 *   fechado). Sem sessão ativa salva, o serviço NÃO reinicia sozinho
 *   (ex.: após reboot) — a proteção nunca liga sozinha ao abrir o app.
 * - PAUSA DE SEGURANÇA POR GRAVIDADE: quando uma tentativa é
 *   bloqueada, o app entra numa pausa de 1 min (leve), 3 min (média)
 *   ou 5 min (grave), conforme a classificação em Blocklist
 *   (domínios e palavras-chave). Durante a pausa o acesso bloqueado
 *   continua travado e a tela de Proteção/VPN mostra a contagem
 *   regressiva — mas o resto do app (Comodoro, hábitos, diário)
 *   continua funcionando normalmente. A pausa é registrada no
 *   histórico com gravidade, duração e tipo do gatilho (domínio,
 *   palavra-chave ou DoH) — nunca com o domínio consultado.
 * - Nenhum histórico de navegação é registrado: só um contador agregado
 *   de bloqueios, salvo localmente.
 * - Limitações honestas (detalhes no README do módulo): DoH/DoT por IP
 *   literal não é interceptado; DNS-over-TCP para o DNS virtual é
 *   descartado, não encaminhado; IPv6 não é filtrado nesta versão.
 *
 * Exige build de desenvolvimento (expo prebuild / EAS). Não funciona no Expo Go.
 * Android apenas — não há implementação iOS (ver README do módulo).
 */
class SrMarechalVpnService : VpnService() {

  companion object {
    const val ACTION_START = "com.srmarechal.app.vpn.START"
    const val ACTION_STOP = "com.srmarechal.app.vpn.STOP"
    const val EXTRA_LEVEL = "level"
    const val EXTRA_SAFESEARCH = "safe_search"
    const val EXTRA_SESSION_ENDS_AT = "session_ends_at"
    const val PREFS_NAME = "sr_marechal_vpn"
    const val PREF_BLOCKED_COUNT = "blocked_count"
    const val PREF_LEVEL = "level"
    const val PREF_SAFESEARCH = "safe_search"
    /**
     * Palavras-chave bloqueadas, salvas pelo JS (uma por linha). O
     * serviço lê ao iniciar; sem valor salvo, usa
     * Blocklist.DEFAULT_BLOCKED_KEYWORDS.
     */
    const val PREF_BLOCKED_KEYWORDS = "blocked_keywords"
    /**
     * Fim da sessão em ms (epoch): -1 = indefinido, 0/ausente = sem
     * sessão. Sem sessão ativa o serviço NÃO reinicia sozinho — a VPN
     * só liga quando o usuário ativa na home, com uma duração.
     */
    const val PREF_SESSION_ENDS_AT = "session_ends_at"
    /**
     * Pausa de segurança ativa (gravidade da última tentativa
     * bloqueada): fim em ms (epoch), gravidade ("leve"/"media"/"grave"),
     * duração em ms e motivo ("domain"/"keyword"/"doh"). A pausa é
     * enviada ao JS pelo evento de status e mostrada na tela de
     * Proteção/VPN com contagem regressiva.
     */
    const val PREF_PAUSE_ENDS_AT = "pause_ends_at"
    const val PREF_PAUSE_SEVERITY = "pause_severity"
    const val PREF_PAUSE_DURATION_MS = "pause_duration_ms"
    const val PREF_PAUSE_REASON = "pause_reason"
    const val TUN_ADDRESS = "10.8.0.2"
    const val DNS_ADDRESS = "10.8.0.1"
    const val NOTIFICATION_ID = 4201
    const val CHANNEL_ID = "sr_marechal_vpn"
    private const val TAG = "SrMarechalVpn"
    private val UPSTREAMS = listOf("1.1.1.1", "8.8.8.8")
    /**
     * Resolvedores de família usados com o SafeSearch ligado: Cloudflare
     * for Families (1.1.1.3 / 1.0.0.3 — bloqueia adulto + malware) e
     * OpenDNS FamilyShield (208.67.222.123 / 208.67.220.123).
     */
    private val SAFESEARCH_UPSTREAMS =
      listOf("1.1.1.3", "1.0.0.3", "208.67.222.123", "208.67.220.123")

    @Volatile var isRunning: Boolean = false
      private set
    @Volatile var currentLevel: String = "mid"
      private set
    @Volatile var currentSafeSearch: Boolean = true
      private set
    /** Palavras-chave bloqueadas em vigor (padrão + as do usuário). */
    @Volatile var currentKeywords: Set<String> = Blocklist.DEFAULT_BLOCKED_KEYWORDS
      private set
    /** Pausa de segurança em vigor (null = sem pausa ativa). */
    @Volatile var pauseSeverity: String? = null
      private set
    @Volatile var pauseEndsAtMs: Long = 0L
      private set
    @Volatile var pauseDurationMs: Long = 0L
      private set
    @Volatile var pauseReason: String? = null
      private set
  }

  /** Pausa ativa agora, ou null se não há pausa / ela já venceu. */
  data class PauseInfo(
    val severity: String,
    val endsAtMs: Long,
    val durationMs: Long,
    val reason: String,
  )

  private fun activePause(): PauseInfo? {
    val severity = pauseSeverity ?: return null
    val reason = pauseReason ?: return null
    if (pauseEndsAtMs <= System.currentTimeMillis()) return null
    return PauseInfo(severity, pauseEndsAtMs, pauseDurationMs, reason)
  }

  /**
   * Registra uma tentativa bloqueada e (re)define a pausa de segurança
   * pela gravidade (leve 1 min, média 3 min, grave 5 min).
   *
   * Se já há uma pausa ativa de gravidade igual ou maior, ela é mantida
   * — NÃO é estendida: o navegador repete a consulta DNS bloqueada
   * várias vezes sozinho, e estender a cada repetição travaria a tela
   * sem fim. Uma tentativa mais grave que a pausa atual eleva a pausa
   * (nova contagem a partir de agora).
   */
  private fun registerBlockedAttempt(host: String) {
    val (severity, reason) = Blocklist.severityFor(host, currentKeywords)
    val now = System.currentTimeMillis()
    val durationMs = severity.minutes * 60_000L
    val current = activePause()
    if (current != null) {
      val currentMinutes = Blocklist.BlockSeverity.valueOf(current.severity.uppercase()).minutes
      if (currentMinutes >= severity.minutes) return
    }
    pauseSeverity = severity.name.lowercase()
    pauseEndsAtMs = now + durationMs
    pauseDurationMs = durationMs
    pauseReason = reason
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
      .putLong(PREF_PAUSE_ENDS_AT, pauseEndsAtMs)
      .putString(PREF_PAUSE_SEVERITY, pauseSeverity)
      .putLong(PREF_PAUSE_DURATION_MS, durationMs)
      .putString(PREF_PAUSE_REASON, reason)
      .apply()
  }

  private fun clearPause() {
    pauseSeverity = null
    pauseEndsAtMs = 0L
    pauseDurationMs = 0L
    pauseReason = null
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
      .putLong(PREF_PAUSE_ENDS_AT, 0L)
      .remove(PREF_PAUSE_SEVERITY)
      .putLong(PREF_PAUSE_DURATION_MS, 0L)
      .remove(PREF_PAUSE_REASON)
      .apply()
  }

  private val running = AtomicBoolean(false)
  private val blockedCount = AtomicInteger(0)
  private var tun: ParcelFileDescriptor? = null
  private var worker: Thread? = null
  private var upstreamSocket: DatagramSocket? = null
  /** Para desligar sozinho quando o prazo da sessão vence (mesmo com o app fechado). */
  private val sessionHandler = android.os.Handler(android.os.Looper.getMainLooper())
  private var sessionStopRunnable: Runnable? = null

  /** Tempo máximo de espera por resposta de cada resolvedor (ms). */
  private val upstreamTimeoutMs = 1500

  /** DNS das redes físicas (operadora/Wi-Fi), cacheados por 30 s. */
  @Volatile private var cachedSystemDns: List<String> = emptyList()
  @Volatile private var lastSystemDnsRefreshMs: Long = 0

  /**
   * DNS das redes físicas (Wi-Fi/celular), lidos por ConnectivityManager /
   * LinkProperties. `activeNetwork` pode ser a própria VPN e anunciar apenas
   * 10.8.0.1; por isso filtramos TRANSPORT_VPN e consultamos as redes físicas
   * conectadas. A reserva só é usada no nível Low. Somente IPv4 é suportado.
   */
  private fun systemDnsServers(forceRefresh: Boolean = false): List<String> {
    val now = System.currentTimeMillis()
    if (!forceRefresh && lastSystemDnsRefreshMs != 0L && now - lastSystemDnsRefreshMs < 30_000) {
      return cachedSystemDns
    }
    lastSystemDnsRefreshMs = now
    cachedSystemDns = try {
      val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val active = cm.activeNetwork
      val networks = buildList {
        if (active != null) add(active)
        addAll(cm.allNetworks.filter { it != active })
      }
      networks
        .filter { network ->
          val capabilities = cm.getNetworkCapabilities(network) ?: return@filter false
          capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        }
        .sortedByDescending { network ->
          cm.getNetworkCapabilities(network)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        }
        .flatMap { network -> cm.getLinkProperties(network)?.dnsServers.orEmpty() }
        .mapNotNull { address ->
          if (address !is Inet4Address) return@mapNotNull null
          val host = address.hostAddress ?: return@mapNotNull null
          if (host == DNS_ADDRESS || address.isAnyLocalAddress || address.isLoopbackAddress) null else host
        }
        .distinct()
    } catch (e: Exception) {
      Log.w(TAG, "Não foi possível ler os DNS das redes físicas", e)
      emptyList()
    }
    return cachedSystemDns
  }

  /**
   * Mid/Hard não recorrem ao DNS da operadora: se os upstreams escolhidos
   * falharem, a consulta fica sem resposta (fail-closed). No Low, a reserva
   * da rede mantém a conectividade, mas pode não aplicar o filtro de família.
   */
  private fun resolveUpstreams(safeSearch: Boolean, forceRefresh: Boolean = false): List<String> {
    val primary = if (safeSearch) SAFESEARCH_UPSTREAMS else UPSTREAMS
    if (currentLevel != "low") return primary.distinct()
    return (primary + systemDnsServers(forceRefresh)).distinct()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        // A parada foi solicitada pelo JS, que atualiza seu próprio estado;
        // não emitimos um evento de parada atrasado que possa parecer falha.
        stopVpn(notifyStatus = false)
        return START_NOT_STICKY
      }
      else -> {
        // Intent nula (reinício pelo sistema) ou sem nível válido: a VPN
        // NÃO liga sozinha — só volta se houver uma sessão ativa salva
        // (prazo indefinido ou ainda não vencido). Sem sessão, o serviço
        // não inicia: a proteção só começa quando o usuário ativa na home.
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedSessionEndsAt = prefs.getLong(PREF_SESSION_ENDS_AT, 0L)
        val sessionActive = savedSessionEndsAt == -1L || savedSessionEndsAt > System.currentTimeMillis()
        if (!sessionActive) {
          stopSelf(startId)
          return START_NOT_STICKY
        }
        val savedLevel = prefs
          .getString(PREF_LEVEL, null)?.takeIf { it in setOf("low", "mid", "hard") }
        val level = intent?.getStringExtra(EXTRA_LEVEL)?.takeIf { it in setOf("low", "mid", "hard") }
          ?: savedLevel ?: "mid"
        val safeSearch = if (intent?.hasExtra(EXTRA_SAFESEARCH) == true) {
          intent.getBooleanExtra(EXTRA_SAFESEARCH, true)
        } else {
          prefs.getBoolean(PREF_SAFESEARCH, true)
        }
        val sessionEndsAt = if (intent?.hasExtra(EXTRA_SESSION_ENDS_AT) == true) {
          intent.getLongExtra(EXTRA_SESSION_ENDS_AT, -1L)
        } else {
          savedSessionEndsAt
        }
        return if (startVpn(level, safeSearch, sessionEndsAt)) START_STICKY else START_NOT_STICKY
      }
    }
  }

  /**
   * Inicia a VPN com o prazo da sessão escolhido na home (ms epoch, -1 =
   * indefinido). Quando o prazo vence, o próprio serviço desliga — mesmo
   * com o app fechado — e a sessão salva é limpa, para o serviço não
   * reiniciar sozinho depois.
   */
  private fun startVpn(level: String, safeSearch: Boolean = true, sessionEndsAtMs: Long = -1L): Boolean {
    if (running.getAndSet(true)) return true
    currentLevel = level
    currentSafeSearch = safeSearch
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    blockedCount.set(prefs.getInt(PREF_BLOCKED_COUNT, 0))
    // Palavras-chave: as salvas pelo JS, ou o padrão se ainda não há nada salvo.
    currentKeywords = prefs.getStringSet(PREF_BLOCKED_KEYWORDS, null)
      ?.map { Blocklist.normalizeKeyword(it) }?.filter { it.isNotEmpty() }?.toSet()
      ?.takeIf { it.isNotEmpty() } ?: Blocklist.DEFAULT_BLOCKED_KEYWORDS
    // Pausa de segurança: restaura se ainda não venceu.
    val savedPauseEndsAt = prefs.getLong(PREF_PAUSE_ENDS_AT, 0L)
    if (savedPauseEndsAt > System.currentTimeMillis()) {
      pauseSeverity = prefs.getString(PREF_PAUSE_SEVERITY, null)
      pauseEndsAtMs = savedPauseEndsAt
      pauseDurationMs = prefs.getLong(PREF_PAUSE_DURATION_MS, 0L)
      pauseReason = prefs.getString(PREF_PAUSE_REASON, null)
      if (pauseSeverity == null || pauseReason == null) clearPause()
    } else {
      clearPause()
    }
    prefs.edit().putString(PREF_LEVEL, level).putBoolean(PREF_SAFESEARCH, safeSearch)
      .putLong(PREF_SESSION_ENDS_AT, sessionEndsAtMs).apply()
    if (sessionEndsAtMs > 0) {
      val delay = sessionEndsAtMs - System.currentTimeMillis()
      if (delay <= 0) {
        stopVpn(startFailed = true)
        return false
      }
      sessionStopRunnable = Runnable { stopVpn() }.also {
        sessionHandler.postDelayed(it, delay)
      }
    }

    val builder = Builder()
      .setSession("Sr.Marechal VPN")
      .addAddress(TUN_ADDRESS, 32)
      .addDnsServer(DNS_ADDRESS)
      // Rota restrita ao DNS virtual: só o tráfego para 10.8.0.1 entra
      // no TUN. Sem addRoute("0.0.0.0", 0): o resto segue o caminho normal.
      .addRoute(DNS_ADDRESS, 32)
      // O descritor TUN é lido com FileInputStream.read() em loop; sem
      // bloqueio, o read retornaria 0 sem parar e giraria em falso.
      .setBlocking(true)
      .setMtu(1500)
    // Não adicionamos rotas /32 para IPs públicos de resolvedores: uma rota
    // por IP captura TODAS as portas/protocolos daquele endereço, não só
    // DoH/DoT, e poderia quebrar outros serviços que compartilham esses IPs.
    // DoH/DoT por IP literal permanece uma limitação explícita desta VPN DNS-only.
    // O tráfego da VPN não pode ser bloqueado por ela mesma.
    builder.addDisallowedApplication(packageName)
    val iface = try {
      builder.establish()
    } catch (e: Exception) {
      Log.e(TAG, "Falha ao estabelecer a interface TUN", e)
      stopVpn(startFailed = true)
      return false
    }
    if (iface == null) {
      Log.e(TAG, "Builder.establish() retornou null (permissão de VPN negada?)")
      stopVpn(startFailed = true)
      return false
    }
    tun = iface
    try {
      startForegroundService()
    } catch (e: Exception) {
      Log.e(TAG, "Não foi possível iniciar o serviço em primeiro plano", e)
      stopVpn(startFailed = true)
      return false
    }
    isRunning = true
    val pause = activePause()
    SrMarechalVpnModule.sendStatusChanged(
      this, true, level, blockedCount.get(),
      pause?.severity, pause?.endsAtMs ?: 0L, pause?.durationMs ?: 0L, pause?.reason,
    )
    worker = Thread({ runLoop(iface) }, "sr-marechal-vpn").apply { start() }
    return true
  }

  private fun runLoop(iface: ParcelFileDescriptor) {
    val input = FileInputStream(iface.fileDescriptor)
    val output = FileOutputStream(iface.fileDescriptor)
    val socket = DatagramSocket()
    // O socket upstream precisa ficar FORA da VPN, senão ele rotearia para si mesmo.
    // Se protect() falhar, não continuamos com a proteção parcialmente funcional.
    if (!protect(socket)) {
      Log.e(TAG, "protect() falhou no socket upstream; encerrando a VPN")
      try { socket.close() } catch (_: Exception) {}
      try { input.close() } catch (_: Exception) {}
      try { output.close() } catch (_: Exception) {}
      stopVpn(startFailed = true)
      return
    }
    socket.soTimeout = upstreamTimeoutMs
    upstreamSocket = socket
    val buffer = ByteArray(32767)
    try {
      while (running.get()) {
        val length = input.read(buffer)
        if (length < 0) {
          // Fim do stream: o descritor foi fechado por fora do loop.
          Log.w(TAG, "Descritor TUN encerrado (read retornou -1)")
          break
        }
        if (length == 0) continue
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
      // Encerramento inesperado do loop (exceção ou EOF com o serviço
      // ainda marcado como ativo): o serviço não pode ficar "meio ligado"
      // — sem loop não há bloqueio, mas a notificação e o estado diriam
      // que há. stopVpn() redefine running/isRunning, fecha o TUN, remove
      // a notificação, envia o evento de status e para o serviço. Se a
      // parada foi pedida por stopVpn()/onDestroy(), running já é false
      // e nada mais é feito aqui.
      if (running.get()) {
        Log.e(TAG, "Loop da VPN encerrado inesperadamente; parando o serviço")
        stopVpn()
      }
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
    if (ihl < 20 || ihl > 60 || packet.size < ihl + 8) return null
    val totalLength = ((packet[2].toInt() and 0xFF) shl 8) or (packet[3].toInt() and 0xFF)
    if (totalLength < ihl + 8 || totalLength > packet.size) return null
    // Pacotes fragmentados exigiriam remontagem IP, que este serviço não faz.
    val fragmentField = ((packet[6].toInt() and 0xFF) shl 8) or (packet[7].toInt() and 0xFF)
    if (fragmentField and 0x3FFF != 0) return null
    if ((packet[9].toInt() and 0xFF) != 17) return null // somente UDP
    val destPort = ((packet[ihl + 2].toInt() and 0xFF) shl 8) or (packet[ihl + 3].toInt() and 0xFF)
    if (destPort != 53) return null
    val udpLength = ((packet[ihl + 4].toInt() and 0xFF) shl 8) or (packet[ihl + 5].toInt() and 0xFF)
    if (udpLength < 8 || ihl + udpLength > totalLength) return null
    val dnsPayload = packet.copyOfRange(ihl + 8, ihl + udpLength)
    val query = Dns.parseQuery(dnsPayload) ?: return null

    if (Blocklist.isBlocked(query.name, currentKeywords)) {
      val count = blockedCount.incrementAndGet()
      getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putInt(PREF_BLOCKED_COUNT, count).apply()
      registerBlockedAttempt(query.name)
      val pause = activePause()
      SrMarechalVpnModule.sendStatusChanged(
        this, true, currentLevel, count,
        pause?.severity, pause?.endsAtMs ?: 0L, pause?.durationMs ?: 0L, pause?.reason,
      )
      return Dns.buildUdpReply(packet, Dns.buildNxdomain(dnsPayload, query))
    }

    // SafeSearch ligado: Google, Bing e DuckDuckGo são respondidos aqui
    // mesmo com um CNAME para o endereço de busca segura — o buscador
    // responde já em modo seguro. Só vale para consultas A/AAAA (as que
    // o navegador usa para abrir o site); outros tipos seguem normais.
    // A blocklist acima já foi checada: nada bloqueado passa por aqui.
    if (currentSafeSearch && (query.qtype == 1 || query.qtype == 28)) {
      val safeTarget = Blocklist.safeSearchTarget(query.name)
      if (safeTarget != null) {
        return Dns.buildUdpReply(packet, Dns.buildCnameResponse(dnsPayload, query, safeTarget))
      }
    }

    // Consulta permitida: encaminha a um resolvedor e devolve a resposta.
    // Ordem: Cloudflare/Google primeiro; se nenhum responder, tenta os DNS
    // da rede ativa (operadora/Wi-Fi). Sem essa reserva, numa rede móvel
    // que bloqueia DNS de terceiros, NENHUMA consulta resolve e os dados
    // móveis parecem totalmente bloqueados — porque toda a internet começa
    // com uma consulta DNS. Na segunda passada os DNS do sistema são
    // relidos (a rede pode ter trocado de Wi-Fi para dados móveis) e só
    // os resolvedores ainda não tentados são usados.
    // Com o SafeSearch ligado, os resolvedores de família entram no lugar
    // de Cloudflare/Google — e a reserva do DNS da rede continua sendo
    // só o último recurso: ela só resolve domínios permitidos, porque a
    // blocklist já foi checada acima e os buscadores já foram forçados
    // localmente. O DNS da operadora nunca decide um domínio bloqueado.
    val tried = mutableSetOf<String>()
    for (attempt in 0..1) {
      for (upstream in resolveUpstreams(currentSafeSearch, forceRefresh = attempt == 1)) {
        if (!tried.add(upstream)) continue
        try {
          val address = InetAddress.getByName(upstream)
          socket.send(DatagramPacket(dnsPayload, dnsPayload.size, address, 53))
          val responseBuffer = ByteArray(4096)
          val responsePacket = DatagramPacket(responseBuffer, responseBuffer.size)
          socket.receive(responsePacket)
          val response = responsePacket.data.copyOf(responsePacket.length)
          // Valida a resposta antes de devolvê-la ao solicitante: origem e
          // porta do upstream esperado, transaction ID, bit de resposta e
          // pergunta idêntica à enviada. Resposta inválida (falsificada,
          // de outro remetente ou de outra consulta) é descartada e o
          // próximo upstream é tentado.
          if (!Dns.isValidUpstreamResponse(
              response, responsePacket.address, responsePacket.port,
              address, query, dnsPayload,
            )
          ) {
            Log.w(TAG, "Resposta inválida descartada (upstream $upstream)")
            continue
          }
          return Dns.buildUdpReply(packet, response)
        } catch (e: Exception) {
          Log.w(TAG, "Upstream $upstream falhou, tentando o próximo", e)
        }
      }
    }
    return null
  }

  /**
   * Notificação "VPN ativada": aparece TODA vez que a VPN conecta
   * (startForeground) e some quando ela desconecta (stopVpn chama
   * stopForeground(STOP_FOREGROUND_REMOVE)). É a notificação do próprio
   * serviço em primeiro plano — funciona mesmo com o app fechado ou em
   * segundo plano, sem depender de expo-notifications nem de permissão
   * de notificação (notificações de serviço em primeiro plano são
   * isentas da permissão POST_NOTIFICATIONS).
   *
   * O canal é recriado a cada conexão: a importância de um canal é
   * fixada na criação, então apagar e recriar garante que a mudança
   * de IMPORTANCE_LOW (silenciosa, quase invisível) para
   * IMPORTANCE_DEFAULT (aparece na barra e alerta ao conectar) valha
   * também para quem já tinha o canal criado por um build anterior.
   */
  private fun startForegroundService() {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      // Recria o canal para aplicar a importância atual.
      manager.deleteNotificationChannel(CHANNEL_ID)
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Sr.Marechal VPN",
        NotificationManager.IMPORTANCE_DEFAULT,
      ).apply { description = "Avisa sempre que a proteção da VPN local é ativada." }
      manager.createNotificationChannel(channel)
    }
    val openIntent = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    // Notification.Builder(this, CHANNEL_ID) só existe a partir da API 26
    // (o minSdk do módulo é 24): abaixo disso usa o construtor sem canal.
    // O minSdk NÃO foi elevado — a proteção por versão basta.
    val notificationBuilder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val notification = notificationBuilder
      .setContentTitle("VPN Sr.Marechal ativada")
      .setContentText("A proteção está ativa — sites adultos estão bloqueados.")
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

  fun stopVpn(notifyStatus: Boolean = true, startFailed: Boolean = false) {
    val wasRunning = running.getAndSet(false)
    isRunning = false
    sessionStopRunnable?.let { sessionHandler.removeCallbacks(it) }
    sessionStopRunnable = null
    // Sem VPN não há pausa: o acesso bloqueado só é travado com ela ligada.
    clearPause()
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit().putLong(PREF_SESSION_ENDS_AT, 0L).apply()
    try { upstreamSocket?.close() } catch (_: Exception) {}
    try { tun?.close() } catch (_: Exception) {}
    tun = null
    worker?.interrupt()
    worker = null
    try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) {}
    if (wasRunning && notifyStatus) {
      SrMarechalVpnModule.sendStatusChanged(
        this, false, currentLevel, blockedCount.get(), startFailed = startFailed,
      )
    }
    // Também encerra uma instância criada apenas para receber ACTION_STOP.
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
