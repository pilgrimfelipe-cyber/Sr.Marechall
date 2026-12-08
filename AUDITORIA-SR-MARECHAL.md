# Sr.Marechal — Auditoria (leitura apenas) e plano de VPN local

Data: 2026-12-08
Origem: `workspace/user/files/Mind-Organizer_79_2lmb.zip` (6,7 MB)
Destino da cópia extraída: `workspace/projects/sr-marechal/`
Status: **AUDITORIA PARCIAL POR LEITURA APENAS — NADA FOI RENOMEADO, NENHUM CÓDIGO DE VPN FOI APLICADO AO PROJETO E NENHUM APK FOI GERADO.**

## Por que parou aqui

O conteúdo extraído falhou numa verificação de risco de execução: arquivos de projeto
podem executar código durante o processamento comum (hooks do `.git`, `scripts/build.js`,
`server/serve.js`, `preinstall` do `package.json` raiz, etc.).
Por isso, nesta sessão eu **não** executei nenhum script, comando git, `pnpm install`,
`expo prebuild`, `eas build`, teste ou build dentro do conteúdo extraído.
A extração foi feita com `unzip` excluindo `*/.git/*`, e a auditoria abaixo foi feita
apenas por leitura de texto dos arquivos.

**Para continuar, o Felipe precisa confirmar, em palavras claras, depois de saber
desse risco, que autoriza abrir/editar/buildar o projeto.** Sem essa confirmação
explícita, não se deve prosseguir com renomeação, implementação da VPN nem build.

## 1. Auditoria — o que foi confirmado por leitura

### Estrutura real (diferente do resumo do dossiê)
- Raiz `workspace/projects/sr-marechal/` é um monorepo pnpm, não o app em si.
  `package.json` raiz: `"name": "workspace"`, script `preinstall` que exige pnpm e
  apaga `package-lock.json`/`yarn.lock`.
- App móvel: `artifacts/mobile/` — Expo SDK 54 (`expo ~54.0.37`, CLI 54.0.23),
  React Native 0.81.5, React 19.1.0, Expo Router 6, TypeScript.
  `artifacts/mobile/package.json` confirma `@clerk/expo ^4.10.1`,
  `@react-native-async-storage/async-storage 2.2.0`, `expo-file-system`,
  `expo-document-picker`. Não há `expo-notifications`, não há módulo VPN,
  não há `android/` nem `ios/` nativos, não há `eas.json`.
- API: `artifacts/api-server/` — Express 5.3.0, `@clerk/express`, `openai ^4.104.0`,
  Drizzle. Rotas em `artifacts/api-server/src/routes/`: `health.ts`, `ai.ts`,
  `records.ts`, `admin.ts`, `index.ts`.
- Banco: `lib/db/src/schema/personal-records.ts` — tabela `personal_records`
  (`id`, `user_id`, `kind`, `title`, `description`, `record_date`, `amount`,
  `category`, `status`, `parent_id`, `goal_id`, `habit_id`, `tags`).
  O schema do dossiê estava descrito como vazio na auditoria de 04/11/2026;
  nesta leitura a tabela `personal_records` existe. Não foi encontrado, nos
  arquivos lidos, nenhum campo com o nome literal `finance_income` /
  `finance_expense` — a busca completa por esses termos ficou pendente e
  depende da autorização para processar o restante do código.
- Rotas do app (`artifacts/mobile/app/`): `(auth)/`, `(tabs)/` (index, ai,
  habits, journal, more), `comodoro.tsx`, `organizer.tsx`, `knowledge.tsx`,
  `protection.tsx`, `reports.tsx`, `search.tsx`, `timeline.tsx`, `admin/`,
  `index.tsx`. Confirma as abas Início, IA, Hábitos, Diário e Mais.
- Auditoria interna já presente: `docs/puremind-auditoria-parte-1.md`
  (04/11/2026). Conclusão dela: base funcional, não pronta para lançamento;
  Expo Doctor 18/18, typecheck passou, mas sem teste autenticado em aparelho,
  sem sincronização em nuvem, sem tarefas/projetos, sem calendário, sem
  notificações, sem VPN/bloqueio real.

### O que estava pronto (segundo dossiê + leitura)
- Comodoro: `app/comodoro.tsx` existe — Dias Protegidos, sequência, tempo
  recuperado estimado, missões, conquistas, histórico, consentimento de
  compartilhar resumo com a IA. Texto na tela: "Este painel não bloqueia
  aplicativos ou sites."
- Hábitos, metas, diário/humor, base de conhecimento, relatórios, linha do
  tempo, organizador: rotas presentes; persistência local via AsyncStorage
  (conforme dossiê e auditoria interna).
- IA: rota `/api/ai/chat` com streaming e `gpt-4o-mini`; análise de imagem.
  Chave OpenAI lida no servidor, não no app.
- Proteção hoje: `app/protection.tsx` — **apenas filtro de conteúdo nas
  respostas da IA + contato de confiança (nome/e-mail local)**. O próprio
  texto da tela diz: "Bloqueio de sites e VPN não estão ativos nesta versão."
  E: "VPN e bloqueio a nível de sistema operacional não estão disponíveis
  nesta versão." Envio automático de e-mail ao contato **não** configurado.

### O que faltava (confirmado)
- VPN / bloqueio de sites adultos: inexistente. É o item 3 deste trabalho.
- Mapa de Gatilhos: tela dedicada não encontrada na listagem de `app/`.
- Temporizador do Escudo 15/30/60/180 min: não confirmado; `EmergencyModeModal.tsx`
  existe, mas o temporizador não foi verificado por leitura.
- Formulários TCC e A-B-C: não confirmados.
- Sincronização em nuvem de hábitos/diário/Comodoro: não — dados locais.
- `eas.json`, pacote Android, APK/AAB: inexistentes. `app.json` tem
  `"android": {}` vazio, sem `package`.
- Notificações (`expo-notifications`): ausentes.

## 2. Renomeação para Sr.Marechal — PLANO, não aplicado

Nenhum arquivo foi alterado. Quando autorizado, alterar:

| Arquivo | De | Para |
|---|---|---|
| `artifacts/mobile/app.json` — `expo.name` | `PureMind` | `Sr.Marechal` |
| `artifacts/mobile/app.json` — `expo.slug` | `mobile` | `sr-marechal` |
| `artifacts/mobile/app.json` — `expo.scheme` | `mobile` | `srmarechal` |
| `artifacts/mobile/app.json` — `expo.android.package` | (vazio) | `com.srmarechal.app` |
| `artifacts/mobile/app.json` — `expo.ios.bundleIdentifier` | (ausente) | `com.srmarechal.app` |
| `artifacts/mobile/app.json` — `expo-router.origin` | `https://replit.com/` | remover / trocar pelo domínio de produção |
| `artifacts/mobile/package.json` — `name` | `@workspace/mobile` | `@srmarechal/mobile` |
| `artifacts/api-server/package.json` — `name` | `@workspace/api-server` | `@srmarechal/api-server` |
| Textos visíveis nas telas | `PureMind` / `THEClearMind` | `Sr.Marechal` |
| Assistente de IA | `PureMind IA` | manter `PureMind` só como nome histórico do assistente se o Felipe quiser; caso contrário, `Assistente Sr.Marechal` |
| Variável de admin | `PUREMIND_ADMIN_EMAIL` | `SRMARECHAL_ADMIN_EMAIL` (com compatibilidade temporária) |
| `.replit`, `replit.md`, `EXPO_PUBLIC_DOMAIN` / Replit | referências Replit | remover na migração de infra |

Também trocar ícone/splash em `artifacts/mobile/assets/images/icon.png`
e revisar `docs/`, `.agents/memory/` e `attached_assets/` (são histórico;
não apagar, apenas anotar a mudança de nome).

## 3. VPN local para bloquear sites adultos — PROJETO, não implementado

### Princípio (sem servidor externo, sem MITM, sem log)
- VPN **local, no aparelho**: um `VpnService` Android cria uma interface TUN
  local. O serviço intercepta **apenas consultas DNS (UDP/53)** e responde
  NXDOMAIN / 0.0.0.0 para domínios bloqueados. O tráfego HTTP/HTTPS **não**
  é descriptografado, não é inspecionado e não sai do aparelho.
- Sem log de histórico de navegação: o serviço só conta bloqueios
  (quantidade, sem domínio/hora associados ao usuário) se o usuário ativar
  estatísticas; por padrão, nem isso.
- Bloqueio de desvio: bloquear também os domínios/IPs conhecidos de
  DNS-over-HTTPS (DoH) e DNS-over-TLS (DoT) — `dns.google`, `cloudflare-dns.com`,
  `dns.quad9.net`, `doh.opendns.com`, `one.one.one.one`, `8.8.8.8`, `1.1.1.1`
  como resolvedores externos — para que o Chrome/Android não contorne o DNS local.
  Listas de DoH devem ser mantidas num arquivo atualizável.

### Arquivos a criar (quando autorizado)
1. `artifacts/mobile/plugins/with-sr-marechal-vpn.js` — Expo config plugin
   que injeta no `AndroidManifest.xml`: `BIND_VPN_SERVICE`, `FOREGROUND_SERVICE`,
   `FOREGROUND_SERVICE_SPECIAL_USE`, `RECEIVE_BOOT_COMPLETED`, serviço e
   `android:permission="android.permission.BIND_VPN_SERVICE"`.
2. `artifacts/mobile/android/app/src/main/java/com/srmarechal/app/vpn/Blocklist.kt`
   — lista local de domínios adultos (base inicial: listas públicas de hosts
   para bloqueio adulto, ex. StevenBlack porn; manter apenas domínios, sem
   conteúdo), normalização (subdomínios), lista branca e cache.
3. `artifacts/mobile/android/app/src/main/java/com/srmarechal/app/vpn/SrMarechalVpnService.kt`
   — `VpnService`, interface TUN `10.8.0.2/32`, rota `0.0.0.0/0`, DNS do
   resolvedor local `10.8.0.1`, loop de leitura/escrita, parser DNS mínimo,
   resposta de bloqueio, encaminhamento das demais consultas para o DNS
   configurado (ou 1.1.1.1/8.8.8.8 apenas como resolvedor upstream, sem
   enviar histórico). Notificação persistente de foreground, `START_STICKY`,
   reinício após boot se o nível for Hard e o usuário tiver ativado.
4. `artifacts/mobile/android/app/src/main/java/com/srmarechal/app/vpn/VpnModule.kt`
   + `VpnPackage.kt` — módulo React Native (bridge) com métodos:
   `startVpn(level)`, `stopVpn()`, `getStatus()`, `isSupported()`,
   eventos `onVpnStatusChanged`.
5. `artifacts/mobile/modules/sr-marechal-vpn/` — ponte JS/TS:
   `src/index.ts` (tipos `VpnLevel = 'low'|'mid'|'hard'`, `VpnStatus`),
   `src/blocklist.ts` (lista base + atualizações locais),
   `src/whitelist.ts` (serviços essenciais).
6. `artifacts/mobile/app/protection-vpn.tsx` — tela da VPN (ver §4).
7. `artifacts/mobile/context/VpnContext.tsx` — estado global da VPN,
   persistido em AsyncStorage (nível, whitelist, estatísticas agregadas).
8. `artifacts/mobile/eas.json` — perfis `development`, `preview` (APK),
   `production` (AAB). `app.json` — plugin do item 1 + `android.package`.

### Níveis Low / Mid / Hard
- **Low:** VPN desligada por padrão; só filtro de IA. Usuário pode ligar a VPN manualmente.
- **Mid:** VPN ligada ao abrir o app; desligar exige confirmar na tela (sem reflexão).
- **Hard:** VPN sempre ligada + `Always-on VPN` solicitado ao sistema; desligar exige
  (a) escrever uma reflexão (mínimo sugerido: 500 caracteres, não 500 palavras,
  para não travar em situação de urgência) **ou** (b) aprovação do contato de
  confiança; e há um atraso de 15 minutos antes do desligamento valer.
  Em Hard, o app **nunca** bloqueia: ligações de emergência, SMS, WhatsApp,
  bancos, mapas, e-mail e o próprio app Sr.Marechal.

### Lista branca (serviços essenciais, sempre liberados)
WhatsApp, ligações/SMS, bancos (domínios bancários brasileiros genéricos por
categoria, não lista fechada de bancos), Google Play, e-mail, mapas, serviços
de emergência e o domínio da API do Sr.Marechal. A lista branca é editável
pelo usuário, mas em Hard a remoção de um item essencial exige a mesma
fricção do desligamento.

### Limites honestos
- O usuário pode desligar a VPN nas Configurações do Android ou desinstalar
  o app. Não existe bloqueio 100% à prova de desinstalação sem MDM/conta
  gerenciada — e isso não é o objetivo deste app.
- Não funciona no Expo Go. Exige dev build (`expo prebuild` + EAS/local).
- Play Store exige declaração de uso da permissão VPN e política de privacidade.
- iOS não está incluído: exigiria Network Extension e conta Apple Developer.

## 4. Tela da VPN (React Native) — a criar
`app/protection-vpn.tsx`, ligada a partir de `app/protection.tsx`:
- Status grande: Protegido / Desligado / Erro, com o nível atual.
- Botão ligar/desligar (com o fluxo de fricção conforme o nível).
- Seletor Low / Mid / Hard, com explicação do que cada um realmente faz.
- Contador de bloqueios (apenas quantidade, sem histórico).
- Lista branca: ver/adicionar/remover domínios essenciais.
- Desbloqueio por reflexão: campo de texto + envio ao contato de confiança
  (o envio por e-mail continua pendente de serviço externo — não prometer).
- Aviso claro: "A VPN é local, não envia sua navegação para nenhum servidor."

## 5. O que falta de chaves / contas (nada foi criado, nada foi gasto)
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` — Clerk (conta do Felipe)
- `OPENAI_API_KEY` — OpenAI, no servidor, com limite de gasto definido pelo Felipe
- `DATABASE_URL` — PostgreSQL (Neon/Supabase, plano gratuito)
- Conta Expo + EAS (conta do Felipe) para o build
- Conta Google Play Developer (US$ 25, única vez) — só se for publicar; não
  é necessária para o APK de teste instalado direto no celular

## 6. Passo a passo exato para o APK de teste — NÃO EXECUTADO
Executar somente após a confirmação explícita do Felipe, no computador dele
ou num ambiente autorizado, com as chaves acima em `.env` (nunca no chat):

1. `cd workspace/projects/sr-marechal/artifacts/mobile`
2. `pnpm install`
3. Criar `eas.json` (perfis development/preview/production) e ajustar
   `app.json` (nome Sr.Marechal, `android.package: com.srmarechal.app`).
4. `npx expo prebuild --platform android --clean` (gera `android/` nativo;
   é aqui que o plugin da VPN injeta o `VpnService`).
5. `npx expo-doctor` e `pnpm run typecheck` — corrigir o que falhar.
6. Opção A (EAS, recomendada): `eas login` (conta do Felipe)
   `eas build -p android --profile preview` → baixa o APK gerado.
7. Opção B (local, grátis, sem limite EAS): Android Studio + SDK instalados,
   `cd android && ./gradlew assembleRelease` (exige keystore para release;
   para teste, `assembleDebug` gera APK debug instalável).
8. Instalar no Android: permitir "instalar apps desconhecidos", abrir o APK,
   aprovar a solicitação de VPN do sistema, testar login, Comodoro, hábitos,
   diário, proteção/VPN e Escudo.

## 7. O que ficou pendente para o Felipe decidir
1. Confirmar, em palavras claras e ciente do risco de execução de código,
   se autoriza editar/buildar este projeto.
2. Nome do assistente de IA: manter `PureMind` como histórico ou trocar para
   `Assistente Sr.Marechal`?
3. Nível padrão da VPN no primeiro APK: Low, Mid ou Hard?
4. IA ligada ou desligada no primeiro APK de teste?
5. Publicar na Play Store agora ou só APK direto?
6. Limite de gasto da OpenAI (sugestão inicial: US$ 5–10).
7. Contato de confiança: nome/e-mail e se o desbloqueio por reflexão
   (500 caracteres) está ok, ou prefere outro mecanismo.
