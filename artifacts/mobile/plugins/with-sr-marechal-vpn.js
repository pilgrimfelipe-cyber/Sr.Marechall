/**
 * Config plugin do Sr.Marechal — VPN local (Android).
 *
 * Injeta no AndroidManifest.xml gerado pelo `expo prebuild`:
 * - permissões BIND_VPN_SERVICE / FOREGROUND_SERVICE / RECEIVE_BOOT_COMPLETED
 * - o serviço SrMarechalVpnService (o código Kotlin vive no módulo local
 *   `modules/sr-marechal-vpn`, autolinkado pelo Expo).
 *
 * A VPN é LOCAL: intercepta apenas DNS (UDP/53) no aparelho, não envia
 * tráfego para servidor externo e não descriptografa HTTPS.
 */
const { withAndroidManifest } = require('@expo/config-plugins');

const VPN_SERVICE_NAME = 'expo.modules.srmarechalvpn.SrMarechalVpnService';

function ensureUsesPermission(manifest, name) {
  manifest.manifest['uses-permission'] = manifest.manifest['uses-permission'] || [];
  const list = manifest.manifest['uses-permission'];
  if (!list.some((entry) => entry.$ && entry.$['android:name'] === name)) {
    list.push({ $: { 'android:name': name } });
  }
}

function ensureUsesFeature(manifest, name, required) {
  manifest.manifest['uses-feature'] = manifest.manifest['uses-feature'] || [];
  const list = manifest.manifest['uses-feature'];
  if (!list.some((entry) => entry.$ && entry.$['android:name'] === name)) {
    list.push({ $: { 'android:name': name, 'android:required': String(required) } });
  }
}

module.exports = function withSrMarechalVpn(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const manifest = configWithManifest.modResults;

    ensureUsesPermission(manifest, 'android.permission.BIND_VPN_SERVICE');
    ensureUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE');
    ensureUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE');
    ensureUsesPermission(manifest, 'android.permission.RECEIVE_BOOT_COMPLETED');
    ensureUsesPermission(manifest, 'android.permission.INTERNET');
    ensureUsesPermission(manifest, 'android.permission.ACCESS_NETWORK_STATE');
    ensureUsesFeature(manifest, 'android.software.vpn', false);

    const application = manifest.manifest.application && manifest.manifest.application[0];
    if (!application) {
      throw new Error('[with-sr-marechal-vpn] <application> não encontrado no AndroidManifest.');
    }
    application.service = application.service || [];
    const alreadyRegistered = application.service.some(
      (service) => service.$ && service.$['android:name'] === VPN_SERVICE_NAME,
    );
    if (!alreadyRegistered) {
      application.service.push({
        $: {
          'android:name': VPN_SERVICE_NAME,
          'android:permission': 'android.permission.BIND_VPN_SERVICE',
          // O VpnService precisa ser exportado: o sistema (outro UID) faz o bind
          // a ele através do intent-filter android.net.VpnService. A permissão
          // BIND_VPN_SERVICE (só o sistema a detém) é o que protege o serviço.
          // exported="false" com intent-filter é inválido a partir do Android 12.
          'android:exported': 'true',
          'android:foregroundServiceType': 'specialUse',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.net.VpnService' } }],
          },
        ],
        // Obrigatório (Android 14+) para foregroundServiceType="specialUse":
        // declara o subtipo de uso especial do serviço em primeiro plano.
        property: [
          {
            $: {
              'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
              'android:value': 'Local DNS filtering for adult-content protection',
            },
          },
        ],
      });
    }
    return configWithManifest;
  });
};
