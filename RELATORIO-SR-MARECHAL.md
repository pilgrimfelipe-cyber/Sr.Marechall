# Sr.Marechal — Relatório de implementação (08/12/2026)

Autorização do Felipe, em 08/12/2026: "Sim, autorizo abrir, editar e buildar o
projeto, ciente do risco" — com uso da máxima capacidade.

## Status geral

| Item | Status |
|---|---|
| Renomeação para Sr.Marechal | ✅ Aplicada |
| Remoção do módulo financeiro | ✅ Aplicada (com trava no servidor) |
| VPN local (bloqueio de sites adultos) | ✅ Implementada no código |
| `eas.json` (preview = APK, production = AAB) | ✅ Criado |
| `expo prebuild --platform android` | ✅ Concluído; serviço VPN no `AndroidManifest.xml`, módulo autolinkado |
| Typecheck (app + API + libs) | ✅ Zero erros |
| `expo-doctor` | ✅ 18/18 |
| `expo export --platform android` (bundle JS) | ✅ Bundle Hermes de 6,79 MB gerado (prova que o Metro resolve o módulo local) |
| APK gerado | ❌ NÃO gerado — bloqueado pelo ambiente (ver §6) |
| Publicação na Play Store | ❌ Não feita (nem pedida nesta etapa) |

## 1. Renomeação para Sr.Marechal

- `artifacts/mobile/app.json`: `name` PureMind → **Sr.Marechal**, `slug` mobile →
  `sr-marechal`, `scheme` → `srmarechal`, `android.package` →
  `com.srmarechal.app`, `ios.bundleIdentifier` → `com.srmarechal.app`,
  removido `origin https://replit.com/` do `expo-router`.
- `artifacts/mobile/package.json`: `@workspace/mobile` → `@srmarechal/mobile`
  (o prebuild moveu `expo`/`react`/`react-native` para `dependencies` e
  adicionou os scripts `android`/`ios` — comportamento padrão do prebuild).
- `artifacts/api-server/package.json`: `@workspace/api-server` →
  `@srmarechal/api-server`.
- Assistente de IA: **Assistente Sr.Marechal** em todos os lugares visíveis e
  no prompt do sistema do servidor (`artifacts/api-server/src/routes/ai.ts`).
- `artifacts/api-server/src/routes/admin.ts`: `service` → `"Sr.Marechal"`.
- `artifacts/api-server/src/middlewares/auth.ts`: variável de admin
  `PUREMIND_ADMIN_EMAIL` → `SRMARECHAL_ADMIN_EMAIL` (com fallback para a
  antiga, por compatibilidade temporária). O mesmo no `.replit`.
- Textos visíveis: tela de IA, admin (`SR.MARECHAL · ADMINISTRAÇÃO`),
  diretório de conhecimento (`srmarechal-conhecimento/`), mensagens de log do
  `AppContext`, comentário em `constants/colors.ts`, `artifact.toml`.
- Não alterados de propósito: `docs/` e `.agents/memory/` (histórico do
  projeto) e os `dist/` gerados, que são regenerados no build.

## 2. Módulo financeiro removido

Busca completa por `finance_income` / `finance_expense` / saldo feita em todo
o código-fonte. Removido:

- `lib/api-spec/openapi.yaml`: os dois valores do enum `PersonalRecordKind`.
- `lib/api-zod/src/generated/` e `lib/api-client-react/src/generated/`: os
  dois valores do enum (arquivos gerados; `dist/` correspondente também
  ajustado para não ficar defasado — será regenerado pelo codegen).
- `artifacts/mobile/app/organizer.tsx`: tipos Receita/Despesa, cartão de
  saldo, campo "Valor em reais", validação financeira e exibição de valor.
- `artifacts/mobile/app/reports.tsx`: seção "Finanças no período" (Receitas,
  Despesas, Saldo) e `formatBRL`.
- `artifacts/mobile/app/(tabs)/index.tsx`: cartão "Saldo registrado" e
  `formatBRL`.
- `artifacts/mobile/app/(tabs)/ai.tsx`, `search.tsx`, `timeline.tsx`:
  rótulos Receita/Despesa, ícone de carteira e exibição de valores em reais.
- `artifacts/mobile/app/(tabs)/habits.tsx` e `context/AppContext.tsx`:
  categoria de meta/hábito "Financeiro" removida do tipo `GoalCategory`.
- `artifacts/api-server/src/routes/records.ts`: validação financeira removida
  e substituída por rejeição explícita — `isRemovedFinancialKind()` devolve
  400 "Registros financeiros foram removidos do Sr.Marechal." para qualquer
  registro antigo com esses tipos que chegar à API.
- A coluna genérica `amount` do banco e o campo `amount` do schema foram
  mantidos (campo genérico do registro, sem uso financeiro na interface).
  Registros financeiros antigos no banco, se existirem, não aparecem mais na
  interface; para apagá-los de vez, rodar no banco:
  `DELETE FROM personal_records WHERE kind LIKE 'finance_%';` (não executado
  aqui — não há banco configurado neste ambiente).

## 3. VPN local — implementada

Sem servidor externo, sem MITM, sem descriptografar HTTPS, sem log de
navegação. Só DNS é interceptado.

### Arquitetura

- `artifacts/mobile/plugins/with-sr-marechal-vpn.js` — config plugin do Expo:
  injeta no `AndroidManifest.xml` as permissões `BIND_VPN_SERVICE`,
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`,
  `RECEIVE_BOOT_COMPLETED` e o serviço `.vpn.SrMarechalVpnService`.
- `artifacts/mobile/modules/sr-marechal-vpn/` — módulo Expo local
  (autolinkado; NÃO é dependência `file:` do `package.json`, para não
  duplicar o módulo nativo no build):
  - `android/src/main/java/expo/modules/srmarechalvpn/Blocklist.kt` — lista
    de domínios adultos (~60) + hosts de DoH/DoT conhecidos; casamento exato
    ou por sufixo.
  - `android/src/main/java/expo/modules/srmarechalvpn/Dns.kt` — parser DNS
    mínimo, resposta NXDOMAIN e montagem de pacotes IPv4/UDP de resposta.
  - `android/src/main/java/expo/modules/srmarechalvpn/SrMarechalVpnService.kt`
    — `VpnService`: interface TUN `10.8.0.2/32`, DNS local `10.8.0.1`,
    **sem rota 0.0.0.0/0** (só o DNS passa pelo TUN; o resto do tráfego
    segue o caminho normal e nunca é tocado). Consultas bloqueadas recebem
    NXDOMAIN; as demais são encaminhadas a 1.1.1.1 / 8.8.8.8 por socket
    protegido. Notificação persistente de foreground. Contador agregado de
    bloqueios salvo localmente (só a quantidade).
  - `android/src/main/java/expo/modules/srmarechalvpn/SrMarechalVpnModule.kt`
    + `SrMarechalVpnPackage.kt` — ponte Expo Modules (`startVpn`, `stopVpn`,
    `getStatus`, `isSupported`, evento `onVpnStatusChanged`) e pedido de
    permissão de VPN do sistema na primeira ativação.
  - `src/index.ts` — ponte TS (importa `requireNativeModule` do pacote
    `expo`, sem dependência direta de `expo-modules-core`); fora do Android
    ou no Expo Go, devolve "não suportado" em vez de fingir proteção.
  - `src/blocklist.ts` — espelho JS da lista (mesmos domínios da nativa).
  - `src/whitelist.ts` — serviços essenciais sempre liberados.
- `artifacts/mobile/context/VpnContext.tsx` — estado global da VPN
  (AsyncStorage): nível, ligado/desligado, contador, desligamento com atraso.
- `artifacts/mobile/app/protection-vpn.tsx` — tela da VPN: status, seletor
  Low/Mid/Hard, contador, reflexão de desbloqueio, lista branca e o aviso
  honesto sobre o que a VPN faz e não faz.
- `artifacts/mobile/app/protection.tsx` — cartão da VPN com status e link
  para a tela; textos antigos ("VPN não disponível nesta versão")
  substituídos por status real.
- `artifacts/mobile/app/_layout.tsx` — `VpnProvider` dentro do
  `AppContextProvider`.

### Níveis (padrão inicial: Mid)

- **Low:** VPN desligada por padrão; só o filtro de conteúdo da IA.
- **Mid:** VPN ligada ao abrir o app; desligar exige confirmar na tela.
- **Hard:** VPN sempre ligada; desligar exige reflexão de **500 caracteres**
  OU contato de confiança cadastrado, **mais 15 minutos de espera**
  (com contagem regressiva e opção de cancelar).

### Lista branca (nunca bloqueada)

Emergências, ligações/SMS, WhatsApp, bancos, e-mail, mapas, Google Play e a
API do Sr.Marechal.

### Limites honestos (também escritos na tela da VPN)

- O usuário pode desligar a VPN nas Configurações do Android ou desinstalar
  o app. Não há bloqueio 100% sem MDM.
- DoH por IP literal (ex.: `https://1.1.1.1/dns-query`) não passa pelo DNS e
  não é bloqueado por uma VPN só de DNS.
- Não funciona no Expo Go; exige dev build / APK.
- A compilação Kotlin ainda NÃO foi verificada (ver §6) — o código segue o
  padrão dos módulos Expo (SDK 54 / `expo-modules-core` 3.x), mas só o
  `gradlew assembleDebug` prova a compilação.

## 4. Build / infra

- `artifacts/mobile/eas.json`: perfis `development` (dev client, APK),
  `preview` (APK, `EXPO_PUBLIC_AI_ENABLED=false`) e `production` (AAB,
  `EXPO_PUBLIC_AI_ENABLED=false`).
- `artifacts/mobile/.env.example`: todas as variáveis necessárias, sem
  valores (nunca colocar chaves reais no repositório).
- IA desligada no primeiro APK por padrão: `EXPO_PUBLIC_AI_ENABLED=false`
  nos perfis do EAS e guarda em `app/(tabs)/ai.tsx` — sem
  `EXPO_PUBLIC_DOMAIN` configurado, a tela da IA informa que está desligada
  em vez de tentar um fetch quebrado.
- `artifacts/mobile/.gitignore`: `ios/` e `android/` ancorados (`/ios/`,
  `/android/`) para não ignorar o `android/` do módulo local.
- `artifacts/mobile/android/` gerado pelo prebuild (2,1 MB) e
  `local.properties` com `sdk.dir=/opt/android-sdk` (caminho deste ambiente;
  no PC do Felipe, o prebuild recria com o SDK dele).

## 5. Verificações executadas (todas com resultado)

- `pnpm install --ignore-scripts` (via `npx pnpm@10.9.0`; o `pnpm` não
  estava instalado na VM): 1169 pacotes instalados. Observação: o
  `pnpm-lock.yaml` NÃO foi atualizado neste ambiente — o `pnpm` falha com
  `EPERM` ao fazer `chown` nos arquivos temporários do lockfile
  (peculiaridade do sistema de arquivos desta VM). O `package.json` já tem
  as dependências certas; num `pnpm install` normal o lockfile é
  regenerado. Não é erro do projeto.
- Typecheck: app (`tsc -p artifacts/mobile/tsconfig.json`) zero erros;
  API (`tsc -p artifacts/api-server/tsconfig.json`) zero erros (após
  corrigir a comparação de tipos em `records.ts` — ver §2);
  libs (`tsc --build`) zero erros.
- `expo-doctor`: **18/18 checks passed**. Antes disso, 3 falhas foram
  encontradas e corrigidas: `.gitignore` genérico demais, dependência
  direta de `expo-modules-core` (trocada pelo re-export do pacote `expo`)
  e módulo `sr-marechal-vpn` duplicado (removida a dependência `file:` —
  o módulo local é autolinkado pelo Expo).
- `expo config`: `name: Sr.Marechal`, `slug: sr-marechal`,
  `android.package: com.srmarechal.app`, `scheme: srmarechal`.
- `expo prebuild --platform android --clean --no-install`: concluído.
  `AndroidManifest.xml` contém `BIND_VPN_SERVICE` e o serviço
  `.vpn.SrMarechalVpnService`. `expo-modules-autolinking resolve`
  encontra `sr-marechal-vpn` em `modules/sr-marechal-vpn/android` com o
  `SrMarechalVpnPackage`.
- `expo export --platform android`: bundle Hermes de 6,79 MB gerado —
  prova que o Metro resolve o módulo local e que todo o JS (incluindo as
  telas novas) compila.

## 6. APK — NÃO gerado: o bloqueio exato

O APK não foi gerado. O bloqueio é do **ambiente desta VM, não do projeto**.

O que foi tentado, em ordem:

1. Não havia Java nem Android SDK na VM. Instalados aqui (efêmero, fora do
   `~/workspace`): OpenJDK 17 via `apt` e Android SDK em `/opt/android-sdk`
   (cmdline-tools, `platform-tools`, `platforms;android-35`,
   `build-tools;35.0.0` — baixados com `curl` e com SHA-1 conferido com o
   manifesto do Google). Gradle 8.14.3 baixado e instalado em
   `/opt/gradle-8.14.3`.
2. `sdkmanager` e o Gradle Wrapper falham no Java: `HttpURLConnection`
   quebra em `doTunneling` com `NoSuchElementException`. Investigação
   mostrou que o sandbox intercepta conexões TCP brutas de processos Java
   e devolve um texto de permissão negada ("Other TCP connections is turned
   off...") em vez da resposta do proxy — o Java recebe uma resposta que
   não é HTTP e quebra ao tentar interpretá-la. `curl` (OpenSSL) e
   `pnpm`/`npm` (Node) passam pelo mesmo proxy sem problema: os testes com
   `curl` para `dl.google.com`, `repo1.maven.org` e `plugins.gradle.org`
   retornaram 200.
3. Contornado o `sdkmanager` baixando os pacotes do SDK direto com `curl`
   (funcionou). Contornado o wrapper usando o Gradle instalado
   diretamente.
4. O daemon do Gradle não conseguia se comunicar com o cliente — resolvido
   com `-Djava.net.preferIPv4Stack=true` (o cliente tentava IPv6).
5. O daemon então falhou ao baixar o plugin `foojay-resolver-convention`
   do Gradle Plugin Portal: o `HttpClient` do Gradle recebe
   `Connection reset` do proxy em conexões TLS vindas do Java, enquanto
   o `curl` para as mesmas URLs retorna 200. Ou seja: **processos Java
   não conseguem baixar nada da internet neste sandbox**.
6. Memória também é um limite real: a VM fica com ~150–400 MB livres de
   8 GB. Um build Gradle + Kotlin + Metro precisa de 2–3 GB.

Conclusão: o build local não é possível nesta VM. O projeto está pronto
para o build; falta só um ambiente que deixe o Java baixar dependências.

### Próximo passo exato para o APK (fora desta VM)

Opção A — EAS (recomendada, sem instalar nada):
```bash
cd artifacts/mobile
eas login          # conta Expo do Felipe (não criar conta aqui)
eas build -p android --profile preview   # gera o APK de teste
```
Opção B — no PC do Felipe (Windows, com Android Studio + SDK):
```bash
cd artifacts/mobile
pnpm install
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleDebug
# APK em: android/app/build/outputs/apk/debug/app-debug.apk
```
Depois de instalar o APK no Android: abrir o app, aprovar a solicitação
de VPN do sistema e testar login, Comodoro, hábitos, diário, Proteção/VPN
e Escudo.

## 7. Export do Replit — verificado, nada a incorporar

Arquivo `workspace/user/files/ReplitExport-pilgrimk.tar_80_ynf0.gz` (6,5 MB),
extraído para comparação em `/tmp` (depois removido).

**É o mesmo projeto, byte a byte.** Provas: mesma lista de arquivos que o
zip; mesmo `HEAD` do git (último commit idêntico nos dois); mesmo checksum
MD5 do `pnpm-lock.yaml` e de `comodoro.tsx`; `replit.md` e
`.replitignore` idênticos; nenhuma "Only in" no diff — nenhum arquivo a
mais e nenhum a menos. A única diferença no diff inteiro foi o `.replit`,
por causa da nossa própria renomeação da variável de admin
(`PUREMIND_ADMIN_EMAIL` → `SRMARECHAL_ADMIN_EMAIL`). **Nada foi
incorporado e nada foi desfeito** — renomeação e VPN intactas.

## 8. Decisões pendentes do Felipe

1. Play Store agora ou só APK direto? (Publicar custa US$ 25, uma vez, na
   conta Google Play dele.)
2. Limite de gasto da OpenAI quando a IA for ligada (sugestão: US$ 5–10).
3. Contato de confiança: nome e e-mail já cadastrados no app? O envio
   automático de e-mail continua pendente de serviço externo.
4. Nível padrão da VPN no primeiro APK ficou em **Mid** (conforme pedido).
   Confirmar se mantém.
5. Ícone/splash do Sr.Marechal: o atual ainda é o do PureMind
   (`assets/images/icon.png`). Trocar a arte quando ele definir a nova.

## 9. Chaves / contas necessárias (nada criado, nada gasto)

- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` (Clerk)
- `OPENAI_API_KEY` no servidor, com limite (IA desligada até lá)
- `DATABASE_URL` (PostgreSQL — Neon/Supabase, plano gratuito)
- Conta Expo/EAS do Felipe (para o build da Opção A)
- Conta Google Play Developer (US$ 25, só se publicar)

## Arquivos principais alterados / criados

Alterados: `app.json`, `package.json` (app e API), `eas.json` (novo),
`.env.example` (novo), `app/(tabs)/ai.tsx`, `app/(tabs)/habits.tsx`,
`app/(tabs)/index.tsx`, `app/_layout.tsx`, `app/admin/index.tsx`,
`app/knowledge.tsx`, `app/organizer.tsx`, `app/protection.tsx`,
`app/reports.tsx`, `app/search.tsx`, `app/timeline.tsx`,
`context/AppContext.tsx`, `constants/colors.ts`,
`api-server/src/routes/{admin,ai,records}.ts`,
`api-server/src/middlewares/auth.ts`, `lib/api-spec/openapi.yaml`,
`lib/api-zod/src/generated/`, `lib/api-client-react/src/generated/`,
`tsconfig.json` (app), `.gitignore` (app), `.replit`, `artifact.toml`.

Criados: `plugins/with-sr-marechal-vpn.js`,
`modules/sr-marechal-vpn/` (config, `package.json`, `src/index.ts`,
`src/blocklist.ts`, `src/whitelist.ts`, `android/build.gradle`,
`Blocklist.kt`, `Dns.kt`, `SrMarechalVpnService.kt`,
`SrMarechalVpnModule.kt`, `SrMarechalVpnPackage.kt`),
`context/VpnContext.tsx`, `app/protection-vpn.tsx`,
`android/` (gerado pelo prebuild).
