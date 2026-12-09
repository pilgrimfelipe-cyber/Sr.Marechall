/**
 * Config plugin do Sr.Marechal — VPN local (Android).
 *
 * Injeta no AndroidManifest.xml gerado pelo `expo prebuild`:
 * - permissões de serviço em primeiro plano e acesso à rede
 * - o serviço SrMarechalVpnService (o código Kotlin vive no módulo local
 *   `modules/sr-marechal-vpn`, autolinkado pelo Expo).
 *
 * Injeta também no app/build.gradle gerado:
 * - exclusão de 'META-INF/versions/9/OSGI-INF/MANIFEST.MF' no bloco
 *   packagingOptions.resources — OkHttp 5.x (logging-interceptor) e jspecify
 *   embarcam o mesmo arquivo e, sem a exclusão, o
 *   :app:mergeReleaseJavaResource falha com "2 files found with path ...".
 *
 * A VPN é LOCAL: intercepta apenas DNS (UDP/53) no aparelho. Não existe
 * servidor VPN remoto nem descriptografia HTTPS; consultas permitidas são
 * encaminhadas a resolvedores DNS externos, conforme README do módulo.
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

    ensureUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE');
    ensureUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE');
    ensureUsesPermission(manifest, 'android.permission.INTERNET');
    ensureUsesPermission(manifest, 'android.permission.ACCESS_NETWORK_STATE');
    ensureUsesFeature(manifest, 'android.software.vpn', false);

    const application = manifest.manifest.application && manifest.manifest.application[0];
    if (!application) {
      throw new Error('[with-sr-marechal-vpn] <application> não encontrado no AndroidManifest.');
    }
    application.service = application.service || [];

    // Remove o registro antigo, que usava um nome relativo ao applicationId
    // e apontava para uma classe inexistente. Também evita duplicatas após
    // prebuilds feitos sem --clean.
    const staleNames = new Set([
      '.vpn.SrMarechalVpnService',
      'com.srmarechal.app.vpn.SrMarechalVpnService',
    ]);
    application.service = application.service.filter(
      (service) => !service.$ || !staleNames.has(service.$['android:name']),
    );

    const serviceDeclaration = {
      $: {
        'android:name': VPN_SERVICE_NAME,
        'android:permission': 'android.permission.BIND_VPN_SERVICE',
        // O sistema precisa fazer bind ao VpnService; BIND_VPN_SERVICE
        // restringe o acesso ao próprio sistema.
        'android:exported': 'true',
        'android:foregroundServiceType': 'specialUse',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.net.VpnService' } }],
        },
      ],
      // Obrigatório no Android 14+ para foregroundServiceType="specialUse".
      property: [
        {
          $: {
            'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
            'android:value': 'Local DNS filtering for adult-content protection',
          },
        },
      ],
    };

    const existingIndex = application.service.findIndex(
      (service) => service.$ && service.$['android:name'] === VPN_SERVICE_NAME,
    );
    if (existingIndex >= 0) {
      // Atualiza os atributos mesmo se o serviço já existir no Manifest.
      application.service[existingIndex] = serviceDeclaration;
    } else {
      application.service.push(serviceDeclaration);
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
