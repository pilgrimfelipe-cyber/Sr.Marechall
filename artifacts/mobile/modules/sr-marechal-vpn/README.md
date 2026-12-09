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
- **Palavras-chave bloqueadas:** o usuário cadastra palavras na tela de
  Proteção/VPN (ex.: "mulheres nuas"). Toda consulta DNS cujo domínio
  contenha uma palavra cadastrada recebe NXDOMAIN e conta no contador de
  bloqueios. Palavras com 4+ letras casam como parte do domínio; palavras
  curtas só casam com um rótulo inteiro (para não travar site inocente).
  Limite honesto: a VPN é só DNS e não lê o texto digitado dentro de uma
  busca HTTPS — a palavra trava o ENDEREÇO do site, não a busca em si;
  os resultados de busca são cobertos pelo SafeSearch forçado.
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

- **SafeSearch desligado:** `1.1.1.1` (Cloudflare) e `8.8.8.8` (Google), nesta ordem de tentativa.
- **SafeSearch ligado (padrão):** resolvedores de família — Cloudflare for
  Families `1.1.1.3` / `1.0.0.3` (bloqueia adulto + malware) e OpenDNS
  FamilyShield `208.67.222.123` / `208.67.220.123` — nesta ordem. Além
  disso, Google, Bing e DuckDuckGo são respondidos localmente com um CNAME
  para o endereço de busca segura (`forcesafesearch.google.com`,
  `strict.bing.com`, `safe.duckduckgo.com`), sem passar pelo resolvedor.
- **Fail-closed em Mid/Hard:** nesses níveis, o serviço tenta apenas os
  resolvedores configurados (DNS de família com SafeSearch ligado; Cloudflare/
  Google com SafeSearch desligado). Se todos falharem, a consulta não recebe
  resposta — a proteção não troca silenciosamente para o DNS da operadora.
- **Reserva no Low:** no nível Low, o serviço pode recorrer aos DNS das
  redes físicas não-VPN (operadora/Wi-Fi), lidos de `LinkProperties` e
  filtrados para não usar o DNS virtual `10.8.0.1`, quando os resolvedores
  externos falharem. Isso pode manter a conectividade, mas, com SafeSearch ligado, a reserva não garante
  o filtro de família do resolvedor. É uma concessão de disponibilidade e
  deve ser entendida como tal.

Ou seja: o conteúdo da navegação não passa por servidor nosso, mas os
nomes de domínio consultados (e apenas eles — não URLs, não conteúdo) são
vistos pelo resolvedor upstream escolhido, como em qualquer DNS público.
A descrição do módulo diferencia servidor VPN remoto de resolvedor DNS
externo; ambos não devem ser confundidos.

## Limitações honestas de DoH/DoT (itens 2.7 e 2.8)

Uma VPN só de DNS não consegue bloquear tudo que contorna o DNS do
sistema. O que o módulo faz — e o que ele não faz:

- **Bloqueio por nome (funciona):** os hosts conhecidos de DoH/DoT
  (`Blocklist.DOH_HOSTS`, ex.: `dns.google`, `cloudflare-dns.com`) são
  bloqueados no DNS como qualquer outro domínio da lista.
- **DoH/DoT por IP literal (não bloqueado):** o serviço não adiciona rotas
  `/32` para IPs públicos de resolvedores. Uma rota por IP capturaria todas
  as portas e protocolos daquele endereço — não apenas DoH :443/DoT :853 —
  e poderia quebrar serviços legítimos que compartilham esses IPs. Assim,
  conexões diretas por IP literal podem contornar o filtro. Bloqueá-las de
  forma seletiva exigiria um túnel/proxy de transporte mais amplo; este
  projeto não faz MITM nem descriptografa HTTPS.
- **DNS-over-TCP para o DNS virtual (não encaminhado):** pacotes TCP
  destinados a `10.8.0.1:53` são descartados, não encaminhados ao
  upstream. Encaminhar DNS-over-TCP exigiria implementar uma pilha/proxy
  TCP dentro do serviço. Respostas DNS truncadas também são descartadas e
  o próximo upstream é tentado; se todos responderem truncado, a consulta
  fica sem resposta.
- **IPv6 (não filtrado):** esta versão configura endereço e rota DNS apenas
  para IPv4. Consultas DNS ou conexões que usem IPv6 podem contornar o filtro;
  bloquear toda a rota IPv6 sem implementar um encaminhamento completo
  interromperia conectividade legítima, então não é feito.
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
- `android/src/main/java/expo/modules/srmarechalvpn/Blocklist.kt` — domínios adultos, hosts DoH/DoT e destinos de SafeSearch.
- `android/src/main/java/expo/modules/srmarechalvpn/SrMarechalVpnModule.kt` — ponte React Native (start/stop/status/eventos).
- `src/index.ts`, `src/blocklist.ts`, `src/whitelist.ts` — lado JS (fora do escopo desta documentação nativa).

## Correções aplicadas (auditoria — itens 1.7 a 2.11)

- **1.7** — adicionada `addRoute("10.8.0.1", 32)` (rota restrita ao DNS virtual); continua sem `0.0.0.0/0`.
- **1.8** — `Builder.setBlocking(true)` antes de `establish()`.
- **1.9** — encerramento inesperado do loop agora chama `stopVpn()` (redefine estado, fecha o TUN, remove a notificação, envia evento de status e para o serviço); `read()` retornando `-1` também encerra o loop em vez de girar em falso.
- **1.11** — `Notification.Builder` protegido por versão (com canal na API 26+, sem canal abaixo); minSdk continua 24.
- **2.7/2.8** — hosts DoH/DoT conhecidos bloqueados por nome; DoH/DoT por IP literal permanece fora do alcance para evitar rotas `/32` que bloqueariam também tráfego legítimo para os mesmos IPs. DNS-over-TCP continua não encaminhado e a limitação está documentada.
- **2.9** — respostas upstream validadas (origem, porta 53, transaction ID, bit QR, pergunta idêntica); inválidas são descartadas.
- **2.10** — `buildUdpReply()` valida comprimentos IPv4/UDP e fragmentação; reconstrói a resposta com cabeçalho IPv4 de 20 bytes, aceitando opções válidas no pacote de entrada.
- **2.11/5.5** — documentado: resolvedores externos (Cloudflare/Google) e ausência de VPN iOS.

> Não há como compilar Kotlin nesta VM: a validação feita foi leitura
> estrutural/sintática do código final. O build EAS continua sendo o
> passo que prova a compilação.
