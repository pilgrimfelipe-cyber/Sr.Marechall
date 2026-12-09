# Pente-fino do Sr.Marechal — prompt para outra IA

Use este prompt junto com o código completo do aplicativo (arquivo ZIP do projeto).
Cole o prompt abaixo na outra IA e anexe/envie o ZIP do código junto.

---

## Prompt para colar na outra IA

Você é um revisor sênior de aplicativos React Native / Expo. Faça um pente-fino
completo no projeto Sr.Marechal, que está no ZIP anexado, ANTES de ele ser
enviado para build no EAS / Expo Go. Não faça o build. Só revise, encontre
erros e diga exatamente o que corrigir, arquivo por arquivo.

### O que é o aplicativo

- Nome: Sr.Marechal. Slug: sr-marechal. Pacote Android: com.srmarechal.app.
- App pessoal de rotina, proteção e diário: Comodoro (progresso comportamental),
  hábitos, metas, diário/humor, base de conhecimento, relatórios, Assistente
  Sr.Marechal (IA, DESLIGADA neste APK de teste) e VPN local só DNS.
- A VPN local é um módulo nativo em Kotlin em
  `artifacts/mobile/modules/sr-marechal-vpn/` (VpnService, TUN 10.8.0.2/32,
  DNS 10.8.0.1, sem rota 0.0.0.0/0, sem MITM, sem descriptografia HTTPS, sem
  servidor externo). Níveis Low/Mid/Hard, padrão Mid. Lista de bloqueio com
  cerca de 60 domínios adultos + bloqueio de DNS-over-HTTPS.
- O módulo financeiro foi REMOVIDO do projeto — não deve existir nada de
  financeiro no app.
- Login com Clerk. Admin v1: histórico de acessos (quem entrou, data/hora,
  aparelho — SEM localização), usuários cadastrados, bloquear/liberar acesso
  e relatórios de uso. E-mail principal de administrador:
  corretorfelipeke@gmail.com. Nenhuma senha pode estar no código.
- Cores: tema escuro principal, fundo #07070F, violeta #7C5CFF, ciano #00C4FF.
- Mascote: pato azul estilo Carue, batendo continência, chapéu de marechal,
  na tela inicial.

### Stack e versões (não mude sem justificar)

- Expo SDK 54, React Native 0.81.5, React 19.1.0, Expo Router 6, Clerk,
  AsyncStorage, Expo FileSystem, pnpm monorepo.
- App em `artifacts/mobile/`, API em `artifacts/api-server/`, banco em `lib/db/`.
- `eas.json`: perfil `preview` gera APK, `production` gera AAB,
  `EXPO_PUBLIC_AI_ENABLED=false` em todos os perfis.
- Plugin de config da VPN: `artifacts/mobile/plugins/with-sr-marechal-vpn.js`,
  com `@expo/config-plugins` como dependência direta (54.0.5).

### Histórico de builds (para não repetir erro)

- Build v1 falhou em "Read app config": faltava `@expo/config-plugins`
  direto no package.json. Já corrigido.
- Build v2 falhou em "Run gradlew", tarefa
  `:sr-marechal-vpn:compileReleaseKotlin FAILED`, erros:
  - `SrMarechalVpnModule.kt:112:48 Return type mismatch: expected 'Any?',
    actual 'Unit'` (função stopVpn).
  - `SrMarechalVpnPackage.kt:10:1 Class 'SrMarechalVpnPackage' is not abstract
    and does not implement abstract member: fun getModulesList()`.
  - `SrMarechalVpnPackage.kt:11:3 'getModules' overrides nothing`.
  - Ou seja: o módulo usava a API antiga de Expo Modules; o SDK 54 exige
    `getModulesList()`. Isso já foi corrigido no código, mas CONFIRME se a
    correção está certa e se não há outro uso de API antiga no projeto.

### O que revisar (pente-fino)

1. Tudo contra o Expo SDK 54 e o EAS: app.json, eas.json, package.json
   (dependências e versões), plugin da VPN, expo-doctor, expo config,
   prebuild Android e bundle.
2. Todos os módulos e funcionalidades: login Clerk, Comodoro, hábitos,
   metas, diário, relatórios, IA desligada, VPN local, tela admin v1,
   navegação/rotas, assets, ícone, splash e permissões Android no manifesto.
3. Erros prováveis de build/compilação: APIs do Expo desatualizadas,
   tipos TypeScript, imports quebrados, arquivos faltando, permissões, e
   qualquer coisa que o EAS ou o Expo Go exigiria.
4. Coisas desatualizadas dentro do SDK 54 — aponte o que atualizar e por quê,
   sem mudar comportamento, cores, mascote, VPN só DNS, e sem ligar a IA.
5. Segurança e privacidade: nenhuma senha, chave, token ou segredo no código
   ou no ZIP; nada de .env com valores reais; nada de node_modules.
6. Liste também o que você NÃO conseguiu verificar só lendo o código
   (por exemplo, compilação Kotlin, que só o build EAS prova).

### Formato da resposta que eu quero

- Lista numerada de problemas encontrados, do mais grave ao menos grave.
- Para cada problema: arquivo e linha, o que está errado, por que quebra
  (ou pode quebrar) o build ou o app, e a correção exata sugerida.
- Depois, uma lista do que foi conferido e está certo.
- No fim, um veredito claro: o projeto está pronto para o build EAS?
  Sim ou não, e o que falta para ficar pronto.

---

## Como usar

1. Baixe o ZIP do código completo do projeto (link que o Chopper mandar).
2. Cole o prompt acima na outra IA.
3. Anexe/envie o ZIP junto com o prompt.
4. Compare a lista de erros dela com a revisão do Chopper antes de mandar
   o build v3 para a Expo.
