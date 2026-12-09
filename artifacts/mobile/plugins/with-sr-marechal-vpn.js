/**
 * Config plugin do Sr.Marechal — VPN local (Android).
 *
 * Injeta no AndroidManifest.xml gerado pelo `expo prebuild`:
 * - permissões BIND_VPN_SERVICE / FOREGROUND_SERVICE / RECEIVE_BOOT_COMPLETED
 * - o serviço SrMarechalVpnService (o código Kotlin vive no módulo local
 *   `modules/sr-marechal-vpn`, autolinkado pelo Expo).
 *
 * Injeta também no app/build.gradle gerado:
 * - exclusão de 'META-INF/versions/9/OSGI-INF/MANIFEST.MF' no bloco
 *   packagingOptions.resources — OkHttp 5.x (logging-interceptor) e jspecify
 *   embarcam o mesmo arquivo e, sem a exclusão, o
 *   :app:mergeReleaseJavaResource falha com "2 files found with path ...".
 *
 * A VPN é LOCAL: intercepta apenas DNS (UDP/53) no aparelho, não envia
 * tráfego para servidor externo e não descriptografa HTTPS.
 */
const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const VPN_SERVICE_NAME = 'expo.modules.srmarechalvpn.SrMarechalVpnService';

// Arquivo duplicado em dois jars (OkHttp logging-interceptor 5.4.0 e jspecify
// 1.0.0) que quebra o :app:mergeReleaseJavaResource. Excluir só ele, não o
// META-INF inteiro — os demais metadados dos jars continuam empacotados.
const DUPLICATE_RESOURCE_EXCLUDE = 'META-INF/versions/9/OSGI-INF/MANIFEST.MF';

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
  config = withAndroidManifest(config, (configWithManifest) => {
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

  // Exclui o recurso duplicado no bloco packagingOptions do app/build.gradle
  // gerado (o template do Expo SDK 54 / AGP 8.x já traz um bloco
  // `packagingOptions { jniLibs { ... } }`; acrescentamos `resources` nele).
  return withAppBuildGradle(config, (configWithGradle) => {
    const contents = configWithGradle.modResults.contents;

    // Idempotente: o prebuild pode rodar várias vezes sobre o mesmo android/.
    if (contents.includes(DUPLICATE_RESOURCE_EXCLUDE)) {
      return configWithGradle;
    }

    const anchor = '    packagingOptions {\n';
    const anchorIndex = contents.indexOf(anchor);
    if (anchorIndex === -1) {
      throw new Error(
        '[with-sr-marechal-vpn] Bloco `packagingOptions` não encontrado em android/app/build.gradle; ' +
          'não foi possível excluir o recurso duplicado ' + DUPLICATE_RESOURCE_EXCLUDE + '.',
      );
    }

    const insertion =
      '        resources {\n' +
      '            // OkHttp 5.x (logging-interceptor) e jspecify embarcam o mesmo\n' +
      "            // META-INF/versions/9/OSGI-INF/MANIFEST.MF; sem esta exclusão o\n" +
      '            // :app:mergeReleaseJavaResource falha com "2 files found with path ...".\n' +
      "            excludes += '" + DUPLICATE_RESOURCE_EXCLUDE + "'\n" +
      '        }\n';
    const insertAt = anchorIndex + anchor.length;
    configWithGradle.modResults.contents =
      contents.slice(0, insertAt) + insertion + contents.slice(insertAt);
    return configWithGradle;
  });
};
