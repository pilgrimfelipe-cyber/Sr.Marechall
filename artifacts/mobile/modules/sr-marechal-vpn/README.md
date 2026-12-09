# sr-marechal-vpn — módulo Expo local (Android)

VPN **local, só de DNS**, do Sr.Marechal. Não há servidor VPN remoto, não há
MITM, nada é inspecionado nem descriptografado (o tráfego HTTP/HTTPS nunca
passa pelo TUN).

## Como funciona

- O serviço (`SrMarechalVpnService`, Kotlin) cria uma interface TUN com
  `addAddress("10.8.0.2", 32)` e `addDnsServer("10.8.0.1")`, mais uma rota
  restrita `addRoute("10.8.0.1", 32)`. Não há rota `0.0.0.0/0`: só o
  tráfego destinado ao DNS virtual entra no TUN; todo o resto segue o
  caminho normal do aparelho.
- O descritor TUN é lido em modo bloqueante (`Builder.setBlocking(true)`)
  por um loop que trata pacotes IPv4/UDP destinados à porta 53.
- Consultas a domínios bloqueados (`Blocklist.kt`) recebem NXDOMAIN.
- As demais consultas são encaminhadas por um socket UDP protegido (fora
  da VPN) a um resolvedor upstream e a resposta é devolvida ao solicitante
  — depois de validada (origem/porta do upstream esperado, transaction ID,
  bit de resposta e pergunta idêntica à enviada; ver `Dns.kt`).
- Uma notificação persistente de foreground indica que a proteção está
  ativa. Se o loop de leitura encerrar de forma inesperada, o serviço
  derruba tudo de forma limpa (redefine o estado, fecha o TUN, remove a
  notificação, envia o evento de status e para o serviço) em vez de ficar
  "meio ligado".
- O `Notification.Builder` com canal só é usado a partir da API 26; abaixo
  disso usa o construtor sem canal. O minSdk do módulo é 24 e não foi
  elevado.

## Resolvedores externos — leitura honesta do "sem servidor externo" (item 2.11)

"Sem servidor VPN remoto" **não** significa "sem resolvedor externo".
As consultas permitidas são encaminhadas para resolvedores DNS externos:

- `1.1.1.1` (Cloudflare) e `8.8.8.8` (Google), nesta ordem de tentativa.

Ou seja: o conteúdo da navegação não passa por servidor nosso, mas os
nomes de domínio consultados (e apenas eles — não URLs, não conteúdo) são
vistos pelo resolvedor upstream escolhido, como em qualquer DNS público.
A descrição antiga do `package.json` ("sem servidor externo") é imprecisa
nesse ponto e deve ser lida com esta ressalva.

## Limitações honestas de DoH/DoT (itens 2.7 e 2.8)

Uma VPN só de DNS não consegue bloquear tudo que contorna o DNS do
sistema. O que o módulo faz — e o que ele não faz:

- **Bloqueio por nome (funciona):** os hosts conhecidos de DoH/DoT
  (`Blocklist.DOH_HOSTS`, ex.: `dns.google`, `cloudflare-dns.com`) são
  bloqueados no DNS como qualquer outro domínio da lista.
- **Bloqueio por IP literal (mitigação parcial):** o serviço adiciona
  rotas `/32` para os IPs conhecidos dos principais resolvedores
  (`Blocklist.KNOWN_RESOLVER_IPS`) e descarta pacotes TCP para eles nas
  portas 443 (DoH) e 853 (DoT). Isso cobre os resolvedores listados, mas
  a lista não é exaustiva: resolvedores menos conhecidos, IPs novos,
  endereços em cache no aparelho e DoH servido por IP de CDN continuam
  fora de alcance. Bloquear esses casos exigiria túnel total com
  inspeção TLS (MITM) — fora do desenho do projeto.
- **DNS-over-TCP para o DNS virtual (não encaminhado):** pacotes TCP
  destinados a `10.8.0.1:53` são descartados, não encaminhados ao
  upstream. Encaminhar DNS-over-TCP exigiria implementar uma pilha/proxy
  TCP dentro do serviço; a decisão foi descartar explicitamente e
  documentar, em vez de implementar um proxy frágil. Na prática o
  resolvedor do sistema usa UDP; o fallback para TCP só ocorre em
  respostas truncadas, que ficam sem resposta neste desenho.
- **DoT direto para IP externo não listado:** sem rota para esse IP, o
  tráfego nem entra no TUN — não há como interceptá-lo sem rota
  `0.0.0.0/0`.

## iOS — não implementado (item 5.5)

Este módulo é **Android apenas**. Não existe diretório `ios/` nem código
nativo iOS aqui (`expo-module.config.json` declara `"apple": {"modules": []}`).

No iOS, uma VPN local de DNS exigiria uma Network Extension
(`NEDNSProxyProvider` / `NETunnelProvider`), conta Apple Developer paga e
entitlements específicos, além de revisão própria da App Store — nada
disso existe neste projeto. Não foi implementada nenhuma VPN iOS; no iOS
o módulo expõe apenas a ponte JS sem o serviço nativo por trás.

## Arquivos

- `android/src/main/java/expo/modules/srmarechalvpn/SrMarechalVpnService.kt` — serviço VPN, loop TUN, encaminhamento e bloqueio.
- `android/src/main/java/expo/modules/srmarechalvpn/Dns.kt` — parsing de consultas, NXDOMAIN, validação de respostas upstream e montagem de pacotes IPv4/UDP.
- `android/src/main/java/expo/modules/srmarechalvpn/Blocklist.kt` — domínios adultos, hosts DoH/DoT e IPs conhecidos de resolvedores.
- `android/src/main/java/expo/modules/srmarechalvpn/SrMarechalVpnModule.kt` — ponte React Native (start/stop/status/eventos).
- `src/index.ts`, `src/blocklist.ts`, `src/whitelist.ts` — lado JS (fora do escopo desta documentação nativa).

## Correções aplicadas (auditoria — itens 1.7 a 2.11)

- **1.7** — adicionada `addRoute("10.8.0.1", 32)` (rota restrita ao DNS virtual); continua sem `0.0.0.0/0`.
- **1.8** — `Builder.setBlocking(true)` antes de `establish()`.
- **1.9** — encerramento inesperado do loop agora chama `stopVpn()` (redefine estado, fecha o TUN, remove a notificação, envia evento de status e para o serviço); `read()` retornando `-1` também encerra o loop em vez de girar em falso.
- **1.11** — `Notification.Builder` protegido por versão (com canal na API 26+, sem canal abaixo); minSdk continua 24.
- **2.7/2.8** — bloqueio de DoH/DoT por IP literal para resolvedores conhecidos (rotas `/32` + descarte de TCP :443/:853); DNS-over-TCP descartado explicitamente; limitações documentadas aqui e no código.
- **2.9** — respostas upstream validadas (origem, porta 53, transaction ID, bit QR, pergunta idêntica); inválidas são descartadas.
- **2.10** — `buildUdpReply()` rejeita `IHL != 5` (20 bytes) e calcula o comprimento total com o tamanho real do cabeçalho de saída (20 bytes).
- **2.11/5.5** — documentado: resolvedores externos (Cloudflare/Google) e ausência de VPN iOS.

> Não há como compilar Kotlin nesta VM: a validação feita foi leitura
> estrutural/sintática do código final. O build EAS continua sendo o
> passo que prova a compilação.
