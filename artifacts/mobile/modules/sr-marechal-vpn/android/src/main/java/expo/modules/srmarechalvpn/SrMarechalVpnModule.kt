package expo.modules.srmarechalvpn

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Ponte React Native <-> VpnService do Sr.Marechal.
 *
 * `startVpn` pede a permissão de VPN do sistema quando necessário: se o
 * usuário ainda não aprovou, o Android devolve um Intent que é aberto
 * aqui; quando ele aprova, o serviço é iniciado. Sem essa aprovação o
 * Android não permite criar a VPN — é uma decisão do sistema, não do app.
 */
class SrMarechalVpnModule : Module() {
  companion object {
    private const val TAG = "SrMarechalVpnModule"
    private const val REQUEST_VPN_PERMISSION = 0x5A4D // "ZM"
    private const val EVENT_STATUS = "onVpnStatusChanged"

    /** Chamado pelo serviço para avisar o JS quando o estado muda. */
    fun sendStatusChanged(
      context: Context,
      running: Boolean,
      level: String,
      blockedCount: Int,
      pauseSeverity: String? = null,
      pauseEndsAtMs: Long = 0L,
      pauseDurationMs: Long = 0L,
      pauseReason: String? = null,
      startFailed: Boolean = false,
    ) {
      try {
        val module = AppContextSingleton.module
        module?.sendEvent(
          EVENT_STATUS,
          mapOf(
            "running" to running,
            "level" to level,
            "blockedCount" to blockedCount,
            "safeSearch" to SrMarechalVpnService.currentSafeSearch,
            "pauseSeverity" to pauseSeverity,
            "pauseEndsAt" to pauseEndsAtMs,
            "pauseDurationMs" to pauseDurationMs,
            "pauseReason" to pauseReason,
            "startFailed" to startFailed,
          ),
        )
      } catch (e: Exception) {
        Log.w(TAG, "Não foi possível enviar evento de status da VPN", e)
      }
    }
  }

  /** Guarda a instância para o serviço conseguir emitir eventos. */
  internal object AppContextSingleton {
    @Volatile var module: SrMarechalVpnModule? = null
  }

  override fun definition() = ModuleDefinition {
    Name("SrMarechalVpn")

    Events(EVENT_STATUS)

    OnCreate {
      AppContextSingleton.module = this@SrMarechalVpnModule
    }

    OnDestroy {
      if (AppContextSingleton.module === this@SrMarechalVpnModule) {
        AppContextSingleton.module = null
      }
    }

    OnActivityResult { _, result ->
      if (result.requestCode == REQUEST_VPN_PERMISSION) {
        val context = appContext.reactContext
        val prefs = context?.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
        val level = prefs?.getString(SrMarechalVpnService.PREF_LEVEL, "mid") ?: "mid"
        SrMarechalVpnService.currentSafeSearch = prefs?.getBoolean(SrMarechalVpnService.PREF_SAFESEARCH, true) ?: true
        if (result.resultCode == Activity.RESULT_OK) {
          val safeSearch = prefs?.getBoolean(SrMarechalVpnService.PREF_SAFESEARCH, true) ?: true
          val sessionEndsAt = prefs?.getLong(SrMarechalVpnService.PREF_SESSION_ENDS_AT, -1L) ?: -1L
          try {
            startService(level, safeSearch, sessionEndsAt)
          } catch (e: Exception) {
            Log.e(TAG, "Não foi possível retomar a VPN após a aprovação do Android", e)
            prefs?.edit()?.putLong(SrMarechalVpnService.PREF_SESSION_ENDS_AT, 0L)?.apply()
            if (context != null) {
              val count = prefs?.getInt(SrMarechalVpnService.PREF_BLOCKED_COUNT, 0) ?: 0
              sendStatusChanged(context, false, level, count, startFailed = true)
            }
          }
        } else {
          // O usuário recusou a permissão do sistema: invalida a sessão
          // pendente e informa ao JS que a VPN não foi ativada.
          prefs?.edit()?.putLong(SrMarechalVpnService.PREF_SESSION_ENDS_AT, 0L)?.apply()
          if (context != null) {
            val count = prefs?.getInt(SrMarechalVpnService.PREF_BLOCKED_COUNT, 0) ?: 0
            sendStatusChanged(context, false, level, count, startFailed = true)
          }
        }
      }
    }

    Function("isSupported") { true }

    /**
     * Salva as palavras-chave bloqueadas (uma por linha, numa única
     * String). O serviço lê a lista salva ao iniciar — com a VPN
     * rodando, o JS reinicia o serviço para aplicar (mesmo padrão do
     * SafeSearch). A lista vazia volta ao padrão
     * (Blocklist.DEFAULT_BLOCKED_KEYWORDS) no próximo start.
     */
    Function("setBlockedKeywords") { keywordsCsv: String ->
      val context = appContext.reactContext ?: return@Function false
      val keywords = keywordsCsv.split("\n")
        .map { Blocklist.normalizeKeyword(it) }
        .filter { it.isNotEmpty() }
        .toSet()
      context.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putStringSet(SrMarechalVpnService.PREF_BLOCKED_KEYWORDS, keywords).apply()
      true
    }

    Function("getStatus") {
      val prefs = appContext.reactContext
        ?.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
      // Pausa de segurança: só vale se ainda não venceu.
      val pauseEndsAt = prefs?.getLong(SrMarechalVpnService.PREF_PAUSE_ENDS_AT, 0L) ?: 0L
      val pauseActive = pauseEndsAt > System.currentTimeMillis()
      mapOf(
        "running" to SrMarechalVpnService.isRunning,
        "level" to (prefs?.getString(SrMarechalVpnService.PREF_LEVEL, "mid") ?: "mid"),
        "blockedCount" to (prefs?.getInt(SrMarechalVpnService.PREF_BLOCKED_COUNT, 0) ?: 0),
        "safeSearch" to (prefs?.getBoolean(SrMarechalVpnService.PREF_SAFESEARCH, true) ?: true),
        "pauseSeverity" to if (pauseActive) prefs?.getString(SrMarechalVpnService.PREF_PAUSE_SEVERITY, null) else null,
        "pauseEndsAt" to if (pauseActive) pauseEndsAt else 0L,
        "pauseDurationMs" to if (pauseActive) (prefs?.getLong(SrMarechalVpnService.PREF_PAUSE_DURATION_MS, 0L) ?: 0L) else 0L,
        "pauseReason" to if (pauseActive) prefs?.getString(SrMarechalVpnService.PREF_PAUSE_REASON, null) else null,
      )
    }

    /**
     * Inicia a VPN. `sessionEndsAtMs` é o fim da sessão em ms (epoch) ou
     * -1 para indefinido — vai junto para o serviço, que desliga sozinho
     * quando o prazo vence. É salvo antes de pedir a aprovação do sistema,
     * para o OnActivityResult conseguir retomar com o mesmo prazo.
     */
    Function("startVpn") { level: String, safeSearch: Boolean, sessionEndsAtMs: Long ->
      val safeLevel = level.takeIf { it in setOf("low", "mid", "hard") } ?: "mid"
      val context = appContext.reactContext ?: return@Function mapOf(
        "started" to false,
        "needsConsent" to false,
        "error" to "context-unavailable",
      )
      if (sessionEndsAtMs > 0L && sessionEndsAtMs <= System.currentTimeMillis()) {
        return@Function mapOf("started" to false, "needsConsent" to false, "error" to "session-expired")
      }
      context.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putString(SrMarechalVpnService.PREF_LEVEL, safeLevel)
        .putBoolean(SrMarechalVpnService.PREF_SAFESEARCH, safeSearch)
        .putLong(SrMarechalVpnService.PREF_SESSION_ENDS_AT, sessionEndsAtMs).apply()
      val prepareIntent = VpnService.prepare(context)
      if (prepareIntent != null) {
        // Primeira vez: o sistema precisa da aprovação do usuário.
        val activity = appContext.activityProvider?.currentActivity
        if (activity == null) {
          return@Function mapOf(
            "started" to false,
            "needsConsent" to true,
            "error" to "activity-unavailable",
          )
        }
        activity.startActivityForResult(prepareIntent, REQUEST_VPN_PERMISSION)
        return@Function mapOf("started" to false, "needsConsent" to true, "error" to null)
      }
      return@Function try {
        startService(safeLevel, safeSearch, sessionEndsAtMs)
        mapOf("started" to true, "needsConsent" to false, "error" to null)
      } catch (e: Exception) {
        Log.e(TAG, "Não foi possível solicitar o início da VPN", e)
        mapOf("started" to false, "needsConsent" to false, "error" to "service-start-failed")
      }
    }

    /**
     * Para a VPN. Durante uma pausa de segurança ativa, a parada é
     * recusada — a proteção não pode ser desligada até a contagem
     * acabar — a não ser que `force` seja true: paradas internas do
     * próprio app (fim da sessão, desligamento já aprovado, reinício
     * para aplicar nível/SafeSearch/palavras) não são um desligamento
     * pedido pelo usuário para escapar da pausa. O fim da sessão no
     * serviço nativo (`sessionStopRunnable`) não passa por aqui e
     * continua valendo: o prazo escolhido é o usuário que definiu.
     */
    AsyncFunction("stopVpn") { force: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction mapOf(
        "stopped" to false,
        "reason" to "context-unavailable",
      )
      if (!force) {
        val prefs = context.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
        val pauseEndsAt = prefs.getLong(SrMarechalVpnService.PREF_PAUSE_ENDS_AT, 0L)
        if (pauseEndsAt > System.currentTimeMillis()) {
          Log.i(TAG, "Parada da VPN recusada: pausa de segurança ativa")
          return@AsyncFunction mapOf("stopped" to false, "reason" to "pause-active")
        }
      }
      val intent = Intent(context, SrMarechalVpnService::class.java).apply {
        action = SrMarechalVpnService.ACTION_STOP
      }
      context.startService(intent)
      mapOf("stopped" to true, "reason" to null)
    }
  }

  private fun startService(level: String, safeSearch: Boolean = true, sessionEndsAtMs: Long = -1L) {
    val context = appContext.reactContext ?: return
    val intent = Intent(context, SrMarechalVpnService::class.java).apply {
      action = SrMarechalVpnService.ACTION_START
      putExtra(SrMarechalVpnService.EXTRA_LEVEL, level)
      putExtra(SrMarechalVpnService.EXTRA_SAFESEARCH, safeSearch)
      putExtra(SrMarechalVpnService.EXTRA_SESSION_ENDS_AT, sessionEndsAtMs)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(intent)
    } else {
      context.startService(intent)
    }
  }
}
