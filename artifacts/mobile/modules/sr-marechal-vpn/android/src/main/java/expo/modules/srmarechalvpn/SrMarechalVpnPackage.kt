package expo.modules.srmarechalvpn

import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module

/**
 * Provedor do módulo Expo local `sr-marechal-vpn`.
 * Referenciado em `expo-module.config.json` (android.modules).
 */
class SrMarechalVpnPackage : ModulesProvider {
  override fun getModulesList(): List<Class<out Module>> =
    listOf(SrMarechalVpnModule::class.java)
}
