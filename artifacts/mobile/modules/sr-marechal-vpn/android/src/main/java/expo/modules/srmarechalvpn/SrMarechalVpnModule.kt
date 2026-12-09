package expo.modules.srmarechalvpn

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.VpnService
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
    fun sendStatusChanged(context: Context, running: Boolean, level: String, blockedCount: Int) {
      try {
        val module = AppContextSingleton.module
        module?.sendEvent(
          EVENT_STATUS,
          mapOf(
            "running" to running,
            "level" to level,
            "blockedCount" to blockedCount,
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
      if (result.requestCode == REQUEST_VPN_PERMISSION && result.resultCode == Activity.RESULT_OK) {
        val level = appContext.reactContext
          ?.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
          ?.getString(SrMarechalVpnService.PREF_LEVEL, "mid") ?: "mid"
        startService(level)
      }
    }

    Function("isSupported") { true }

    Function("getStatus") {
      val prefs = appContext.reactContext
        ?.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
      mapOf(
        "running" to SrMarechalVpnService.isRunning,
        "level" to (prefs?.getString(SrMarechalVpnService.PREF_LEVEL, "mid") ?: "mid"),
        "blockedCount" to (prefs?.getInt(SrMarechalVpnService.PREF_BLOCKED_COUNT, 0) ?: 0),
      )
    }

    Function("startVpn") { level: String ->
      val safeLevel = level.takeIf { it in setOf("low", "mid", "hard") } ?: "mid"
      val context = appContext.reactContext ?: return@Function mapOf(
        "started" to false,
        "needsConsent" to false,
        "error" to "context-unavailable",
      )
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
        context.getSharedPreferences(SrMarechalVpnService.PREFS_NAME, Context.MODE_PRIVATE)
          .edit().putString(SrMarechalVpnService.PREF_LEVEL, safeLevel).apply()
        activity.startActivityForResult(prepareIntent, REQUEST_VPN_PERMISSION)
        return@Function mapOf("started" to false, "needsConsent" to true, "error" to null)
      }
      startService(safeLevel)
      mapOf("started" to true, "needsConsent" to false, "error" to null)
    }

    AsyncFunction("stopVpn") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      val intent = Intent(context, SrMarechalVpnService::class.java).apply {
        action = SrMarechalVpnService.ACTION_STOP
      }
      context.startService(intent)
      null
    }
  }

  private fun startService(level: String) {
    val context = appContext.reactContext ?: return
    val intent = Intent(context, SrMarechalVpnService::class.java).apply {
      action = SrMarechalVpnService.ACTION_START
      putExtra(SrMarechalVpnService.EXTRA_LEVEL, level)
    }
    context.startService(intent)
  }
}
