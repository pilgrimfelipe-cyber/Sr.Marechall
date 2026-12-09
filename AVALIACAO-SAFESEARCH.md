# Avaliação — SafeSearch do Sr.Marechal

**Data:** 09/12/2026
**Projeto:** `~/workspace/projects/sr-marechal/` (app em `artifacts/mobile/`)
**Objetivo:** avaliar o que pode ser integrado à função SafeSearch e registrar as limitações da VPN DNS-only.
**Nota de atualização:** o texto abaixo foi originalmente escrito como avaliação anterior às correções desta auditoria. Para o estado atual do código, leia primeiro a atualização a seguir; as seções antigas que mencionam fallback irrestrito, rotas de IP de resolvedores ou whitelist apenas visual são um retrato histórico e não descrevem a cópia corrigida.

## Atualização de auditoria — 09/12/2026

Na cópia de trabalho corrigida:

1. **Fallback DNS:** Mid/Hard agora falham fechados e não recorrem ao DNS da operadora. Low ainda pode usar o DNS da rede como reserva, com aviso explícito na interface de que o filtro de família pode não ser aplicado.
2. **Rotas de resolvedores:** foram removidas as rotas `/32` de IPs públicos de DNS. Elas capturavam todo o tráfego para aqueles IPs, não apenas DoH/DoT, e poderiam quebrar serviços legítimos. DoH/DoT por IP literal permanece uma limitação conhecida.
3. **Whitelist essencial:** os domínios de emergência, bancos, e-mail, mapas, WhatsApp e Google Play agora são respeitados pelo Kotlin, inclusive contra palavras-chave personalizadas. Hosts DoH/DoT conhecidos continuam bloqueados mesmo se forem subdomínios de um domínio amplo da whitelist.
4. **Ciclo de vida:** o serviço usa `startForegroundService` nas versões Android compatíveis, encerra instâncias criadas apenas para `ACTION_STOP`, não fica sticky após falha de inicialização e emite estado explícito de falha.
5. **Pacotes DNS:** validação de cabeçalhos IPv4/UDP, tamanhos declarados, fragmentação, opcode, classe IN, rótulos e respostas truncadas foi reforçada.
6. **Manifest:** o plugin registra a classe Kotlin completa, declara `specialUse` e sua propriedade obrigatória, remove o registro antigo e é idempotente.
7. **Estado JS:** o app não considera `startService` como prova de que a TUN foi estabelecida; mudanças de nível, SafeSearch e palavras-chave reiniciam o serviço com os parâmetros atuais. A transição Hard → Low pelo contato de confiança foi corrigida.

**Testes executados na cópia:** compilação Kotlin/JVM de `Dns.kt` e `Blocklist.kt` com testes de fumaça; compilação TypeScript estrita dos helpers de whitelist/blocklist; teste do plugin com stubs; verificação sintática de 144 arquivos TS/TSX, JavaScript e JSON. Todos passaram.

**Ainda não validado:** compilação Kotlin Android/Expo completa, `pnpm install --frozen-lockfile`, `expo config`, `expo prebuild`, Gradle, EAS e testes em aparelho. O ambiente de auditoria não tem pnpm/Android SDK/Gradle disponíveis e a tentativa de obter pnpm falhou por indisponibilidade de DNS. Nenhum build EAS foi iniciado.

**Pendências principais:** IPv6; DoH/DoT por IP literal e DNS-over-TCP; SafeSearch para `google.com.br` e YouTube Restricted Mode; ampliação da lista local; testes reais em Wi-Fi e dados móveis. O restante deste documento deve ser lido como pesquisa histórica e backlog, não como estado atual do código.

> Nota de leitura: este relatório trabalha por **categorias e nomes de domínio** (o que um filtro de DNS enxerga). Não detalha conteúdo de sites. Quando um domínio é citado como exemplo, é só para identificar o que deve ser bloqueado — nunca para descrever o que há nele.

---

## 1. Resumo executivo

O SafeSearch v1 **já existe no código** (implementado antes desta avaliação): com ele ligado (padrão), as consultas vão para DNS de família (Cloudflare 1.1.1.3 / OpenDNS FamilyShield) e Google, Bing e DuckDuckGo são forçados para a busca segura por CNAME local. Isso já é o maior salto possível dentro de uma VPN só de DNS — o bloqueio passa de "lista fixa de ~58 domínios" para "categoria mantida por um provedor grande".

Mas há **três buracos que enfraquecem o v1 e precisam ser fechados antes de qualquer novidade**:

1. **A reserva do DNS da rede fura o filtro por categoria.** Se os DNS de família não responderem, o serviço tenta o DNS da operadora/Wi-Fi — que **não filtra nada**. Um domínio adulto fora da lista local resolve por ele.
2. **IPv6 não é interceptado.** O serviço só trata IPv4. Se o aparelho resolver por IPv6, o bloqueio é contornado sem tocar na VPN.
3. **Os domínios brasileiros não estão no SafeSearch forçado.** Só `google.com`/`www.google.com` são forçados — no Brasil o uso real é `google.com.br`, `www.google.com.br`, `youtube.com` etc. O YouTube nem está forçado ainda.

Depois desses três, o próximo maior ganho é **ampliar a lista local por categorias** (com fonte pública atualizável) e **fechar os contornos de DNS** (DoH/DoT, Private DNS do Android, DNS do Chrome). O resto — relatório de tentativas, horário de bloqueio, lista personalizada — é útil, mas secundário.

**As 5 funcionalidades mais importantes (resumo):**

| # | Funcionalidade | Por quê |
|---|---|---|
| 1 | Fechar a fuga da reserva de DNS (SafeSearch ligado = nunca resolver por DNS sem filtro) | Hoje o filtro por categoria é anulado quando os DNS de família falham |
| 2 | Cobrir IPv6 (ou bloquear o caminho IPv6) | Hoje o bloqueio pode ser contornado por IPv6 sem tocar na VPN |
| 3 | SafeSearch forçado ampliado: YouTube Restricted + domínios brasileiros (`google.com.br`) + Brave | O v1 só cobre Google/Bing/DuckDuckGo `.com` — fora do uso real no Brasil |
| 4 | Ampliar a lista local por categorias, com fonte pública atualizável | A lista de ~58 domínios é o teto do bloqueio sem o DNS de família; categorias fecham os "principais" que faltam |
| 5 | Anti-contorno de DNS: ampliar hosts/IPs de DoH/DoT + orientar desligar o Private DNS do Android e o DNS seguro do Chrome | Sem isso, navegador e sistema contornam o DNS local com um toque |

---

## 2. O que a VPN já faz hoje (lido no código)

Arquivos lidos: `SrMarechalVpnService.kt`, `Dns.kt`, `Blocklist.kt`, `SrMarechalVpnModule.kt`, `context/VpnContext.tsx`, `app/protection-vpn.tsx`, `modules/sr-marechal-vpn/README.md`.

### 2.1 Arquitetura (só DNS, sem MITM)

- Interface TUN `10.8.0.2/32`, DNS virtual `10.8.0.1`, **só a rota `/32` para o DNS virtual** — não há `0.0.0.0/0`. O tráfego HTTP/HTTPS nunca passa pelo túnel; nada é inspecionado nem descriptografado.
- Loop lê pacotes IPv4/UDP da porta 53, extrai a consulta (`Dns.parseQuery`, só 1 pergunta, sem compressão), decide e responde.
- Resposta a domínio bloqueado: **NXDOMAIN** (o site "não existe").
- Resposta permitida: encaminhada por socket UDP **protegido** (fora da VPN) a um resolvedor, com validação da resposta (origem, porta 53, transaction ID, bit QR, pergunta idêntica).
- Contador agregado de bloqueios em `SharedPreferences` — só a quantidade, nenhum histórico de navegação.
- Níveis Low/Mid/Hard, SafeSearch como opção persistida (`AsyncStorage` + `SharedPreferences`), reinício do serviço ao trocar a opção, notificação "VPN Sr.Marechal ativada" ao conectar.

### 2.2 O que já existe de bloqueio

| Camada | Estado |
|---|---|
| Lista local de domínios adultos | ~58 domínios em `Blocklist.ADULT_DOMAINS`, casamento exato ou por sufixo (`x.exemplo.com` casa; `naoexemplo.com` não casa). Categorias cobertas: grandes portais de vídeo, cams ao vivo, plataformas de criadores, namoro adulto. Faltam muitos "principais" — ver §4. |
| DNS de família (SafeSearch ligado, padrão) | Cloudflare for Families `1.1.1.3` / `1.0.0.3` (adulto + malware) e OpenDNS FamilyShield `208.67.222.123` / `208.67.220.123` como reserva. Desligado: `1.1.1.1` / `8.8.8.8`. |
| SafeSearch forçado por CNAME local | `google.com` e `www.google.com` → `forcesafesearch.google.com`; `bing.com`/`www.bing.com` → `strict.bing.com`; `duckduckgo.com`/`www.duckduckgo.com` → `safe.duckduckgo.com`. Só consultas A/AAAA. Implementado em `Blocklist.safeSearchTarget` + `Dns.buildCnameResponse`. |
| Bloqueio de DoH/DoT por nome | 19 hosts em `Blocklist.DOH_HOSTS` (ex.: `dns.google`, `cloudflare-dns.com`, `dns.quad9.net`, `doh.opendns.com`, `dns.adguard-dns.com`, `doh.cleanbrowsing.org`). |
| Bloqueio de DoH/DoT por IP literal (parcial) | 14 IPs em `Blocklist.KNOWN_RESOLVER_IPS` com rota `/32` para dentro do TUN + descarte de TCP :443/:853 para eles. |
| DNS-over-TCP | Descartado, não encaminhado (não há pilha TCP no serviço). |
| Reserva de DNS da rede (dados móveis) | Se os resolvedores de terceiros não responderem, tenta os DNS da rede ativa (operadora/Wi-Fi, cache 30 s), timeout 1,5 s por resolvedor, `protect()` verificado. |
| Whitelist essencial | Emergências, ligações, bancos, e-mail, mapas, Play Store nunca bloqueados. |

### 2.3 Limites honestos da VPN só de DNS (já documentados no README do módulo)

- **Não vê URL nem conteúdo.** Só o nome de domínio da consulta. Um site adulto num domínio genérico (ex.: conteúdo adulto dentro de rede social, fórum ou plataforma de vídeo) não é bloqueado por DNS — só o SafeSearch do buscador e o modo restrito do YouTube mitigam isso.
- **DoH/DoT por IP literal, IP novo, IP em cache ou IP de CDN** não passa pelo DNS e escapa da lista de IPs conhecidos.
- **DNS-over-TCP** para o DNS virtual é descartado (respostas truncadas ficam sem resposta).
- **Cache de DNS** no sistema/navegador: um domínio resolvido antes de ligar a VPN continua acessível até o TTL expirar.
- **O usuário pode desligar a VPN** nas Configurações do Android ou desinstalar o app. Sem gerenciamento corporativo (MDM), nenhum bloqueio é à prova de desinstalação.
- **iOS não tem VPN** neste projeto (só Android).
- **IPv6 não é tratado** (só pacotes IPv4 são lidos; `handlePacket` descarta o resto).

---

## 3. Funcionalidades avaliadas

Para cada uma: **funciona numa VPN só de DNS? / o que precisa mudar / limite / prioridade**.

Prioridades: **Essencial** (fecha buraco ou é o núcleo do SafeSearch), **Útil** (ganho real, depois do essencial), **Não vale a pena** (fora do desenho ou custo maior que o ganho).

### 3.1 DNS de família por categoria — ESSENCIAL (já parcial no v1)

**O que é:** trocar o resolvedor por um que bloqueia por categoria mantida pelo provedor, em vez de uma lista fixa no app.

| Provedor | IPv4 | O que bloqueia | SafeSearch/YouTube forçado pelo provedor? |
|---|---|---|---|
| Cloudflare for Families (adulto + malware) | `1.1.1.3`, `1.0.0.3` | Adulto + malware/phishing | Não (o app força por CNAME local) |
| Cloudflare for Families (só malware) | `1.1.1.2`, `1.0.0.2` | Só malware/phishing | Não |
| OpenDNS FamilyShield | `208.67.222.123`, `208.67.220.123` | Adulto (+ phishing/malware); bloqueia também proxy/anonymizer | Não declarado |
| CleanBrowsing Family | `185.228.168.168`, `185.228.169.168` | Adulto, proxy/VPN, sites de conteúdo misto, malware | Sim — Google, Bing e YouTube |
| CleanBrowsing Adult | `185.228.168.10`, `185.228.169.11` | Adulto + malware; permite proxy e conteúdo misto | Google e Bing (YouTube livre) |
| AdGuard Family | `94.140.14.15`, `94.140.15.16` | Adulto + anúncios, rastreadores, malware | Sim |
| Control D Family Friendly | `76.76.2.4`, `76.76.10.4` | Adulto e conteúdo impróprio | Não confirmado |

**Funciona em DNS só?** Sim — é o mecanismo que mais funciona nesse desenho. É só trocar o IP do resolvedor.

**O que precisa mudar:** hoje o v1 já usa Cloudflare 1.1.1.3 + FamilyShield. O que falta:
- **Permitir trocar o provedor de família** (opção na tela: Cloudflare, FamilyShield, CleanBrowsing Family, AdGuard Family). Cada um tem lista e falsos positivos diferentes; dar escolha aumenta a cobertura e deixa trocar quando um falha ou bloqueia demais.
- **Não misturar resolvedores de categorias diferentes na mesma lista de tentativas** sem ordem: se o primeiro (família) não responder e o segundo for o DNS da operadora (sem filtro), o filtro some — ver §3.2.
- **IPv6 dos mesmos provedores** (ex.: Cloudflare `2606:4700:4700::1113`/`::1003`, FamilyShield `2620:119:35::123`/`2620:119:53::123`) — só vale se o §3.3 for feito.

**Limite:** o provedor decide a categoria; não há lista personalizada, horário nem relatório nesses endereços gratuitos. Falso positivo (ex.: site de saúde, loja, fórum) só se resolve trocando de provedor ou liberando o domínio localmente. O provedor vê os nomes de domínio consultados (como qualquer DNS público).

### 3.2 Fechar a fuga da reserva de DNS da rede — ESSENCIAL (buraco do v1)

**O problema:** `resolveUpstreams()` soma `(família) + DNS do sistema`. Se os 4 resolvedores de família falharem (timeout 1,5 s cada), o serviço tenta o DNS da operadora/Wi-Fi — **sem filtro nenhum**. Um domínio adulto fora da lista local resolve por ele e abre. A correção dos dados móveis (v7) criou essa fuga: sem ela, os dados móveis morriam; com ela, o filtro por categoria morre quando a rede está ruim.

**Funciona em DNS só?** Sim.

**O que precisa mudar (em `SrMarechalVpnService.kt`):**
- Com SafeSearch **ligado**: tentar os resolvedores de família com mais persistência (ex.: 2 passadas só entre eles) e **não** cair para o DNS do sistema para domínios que o filtro de família deveria decidir. Opções, em ordem de rigor:
  1. *Rigoroso (recomendado):* SafeSearch ligado = DNS do sistema **nunca** é usado; se nenhum resolvedor de família responder, a consulta fica sem resposta (o site não abre — falha fechada, não aberta).
  2. *Intermediário:* DNS do sistema só depois de esgotar a família **e** com aviso na tela ("SafeSearch enfraquecido: rede sem filtro").
- Com SafeSearch **desligado**: manter a reserva como está (é ela que salva os dados móveis).
- Documentar a troca na tela: "com SafeSearch ligado, se a rede bloquear o DNS de família, alguns sites podem não abrir — é o preço do filtro".

**Limite:** falha fechada pode deixar sites legítimos sem abrir numa rede ruim. É uma troca consciente: proteção primeiro.

### 3.3 Cobrir IPv6 — ESSENCIAL (buraco atual)

**O problema:** o serviço só lê IPv4 (`handlePacket` descarta o resto; `systemDnsServers` ignora endereços com `:`). Se o aparelho ou o app resolver por IPv6, a consulta nunca entra no TUN e o bloqueio não existe para aquele caminho.

**Funciona em DNS só?** Parcialmente — exige trabalho nativo maior que os outros itens.

**O que precisa mudar:**
- Opção A (mais simples, recomendada primeiro): **bloquear o caminho IPv6** — `Builder` sem endereço IPv6 e, se a API permitir, sem rota IPv6, de forma que o sistema caia para IPv4 (onde o filtro atua). Validar no aparelho se o Android respeita isso sem quebrar os dados móveis.
- Opção B (completa): tratar pacotes IPv6 no TUN (parse do cabeçalho IPv6, consultas DNS sobre IPv6, respostas) e usar os resolvedores IPv6 de família. É bem mais código e teste.

**Limite:** a opção A depende do comportamento do Android por versão/fabricante; a B é o caminho correto, mas é o item mais trabalhoso desta lista.

### 3.4 SafeSearch forçado ampliado — ESSENCIAL (v1 incompleto)

**O que falta no v1:** só Google/Bing/DuckDuckGo `.com`. No Brasil, o uso real passa por outros domínios — e o YouTube, maior fonte de conteúdo impróprio em busca/vídeo, não está forçado.

**Funciona em DNS só?** Sim — o mecanismo (CNAME local via `Dns.buildCnameResponse`) já existe; é só ampliar o mapa `SAFESEARCH_TARGETS`.

**O que precisa mudar (em `Blocklist.kt`):**

| Serviço | Adicionar (CNAME local) | Destino |
|---|---|---|
| Google Brasil e outros países | `google.com.br`, `www.google.com.br` (e, se aparecer no uso, `google.co.uk`, `google.ca` etc.) | `forcesafesearch.google.com` |
| YouTube (modo restrito estrito) | `www.youtube.com`, `m.youtube.com`, `youtubei.googleapis.com`, `youtube.googleapis.com`, `www.youtube-nocookie.com` | `restrict.youtube.com` (estrito; esconde comentários) |
| YouTube (alternativa moderada) | os mesmos acima | `restrictmoderate.youtube.com` — opção na tela: restrito vs. moderado |
| Bing | `edgeservices.bing.com` (além de `bing.com`/`www.bing.com`) | `strict.bing.com` |
| Brave Search | `search.brave.com` | `forcesafe.search.brave.com` |
| Yandex | `yandex.ru` | Resposta A `213.180.193.56` (o Yandex documenta um IP, não um nome) — exige resposta A, não CNAME |

**Limite:** o CNAME só vale para consultas A/AAAA; o app do YouTube pode usar outros domínios/endpoints (ex.: `*.googlevideo.com` entrega o vídeo, não a busca — o filtro atua na busca e na página, não dentro do vídeo já carregado). O modo restrito do YouTube é do Google, não do app: ele filtra busca e recomendações, não é bloqueio por domínio.

### 3.5 Ampliar a lista local por categorias — ESSENCIAL

**O problema:** ~58 domínios. Os "principais" que o usuário sente falta estão fora dela porque a lista foi escrita à mão, uma vez, sem fonte de atualização.

**Funciona em DNS só?** Sim — é a camada que funciona mesmo quando o DNS de família falha ou está desligado.

**O que precisa mudar:**
- **Organizar por categorias** (sem detalhar conteúdo): portais de vídeo adulto; cams ao vivo; plataformas de criadores/assinatura; namoro e encontros adultos; lojas e revistas adultas; agregadores e buscadores adultos; proxies e anonimizadores que servem para contornar filtro.
- **Fonte pública atualizável:** adotar uma lista comunitária mantida (ex.: listas de bloqueio de conteúdo adulto usadas por Pi-hole/AdGuard Home, como as compilações de domínios adultos de listas públicas) e gerar `Blocklist.kt` + `src/blocklist.ts` a partir dela a cada release, em vez de editar à mão. Manter a lista no repositório, versionada, com a data da sincronização.
- **Regra de casamento mantida:** exato ou sufixo — já existe e evita bloquear domínios que só contêm o nome.
- **Cuidado com falsos positivos:** categorias de "conteúdo misto" (redes sociais, fóruns, plataformas de vídeo) **não** entram na lista local — bloquear o domínio inteiro quebraria o uso legítimo. Para esses, o caminho é o SafeSearch/modo restrito, não o NXDOMAIN.

**Limite:** lista local nunca cobre tudo — domínio novo surge todo dia. Ela é a rede de segurança, não o filtro principal; o filtro principal é o DNS de família (§3.1).

### 3.6 Lista personalizada do usuário + "testar se está bloqueado" — ÚTIL (quase essencial)

**O que é:** o usuário digita um domínio e o app passa a bloqueá-lo (ou liberá-lo), sem esperar a próxima release.

**Funciona em DNS só?** Sim.

**O que precisa mudar:**
- Nova tabela local (AsyncStorage + `SharedPreferences`, ou arquivo no app) de domínios adicionados pelo usuário, checada em `Blocklist.isBlocked` **antes** da lista fixa — e uma lista de exceções (liberados) checada antes de tudo, para corrigir falso positivo sem desligar o SafeSearch.
- Tela simples: campo "bloquear este site", lista dos adicionados, remover; e um **teste**: digitar um domínio e ver "bloqueado" / "liberado" e por qual camada (lista local, DNS de família, SafeSearch).
- Sincronizar a lista personalizada para o Kotlin (o serviço lê `SharedPreferences` ao iniciar; hoje só lê nível e SafeSearch).

**Limite:** exige validação do que o usuário digita (só domínio, sem `http://`, sem caminho) e cuidado para não deixar a lista de exceções virar atalho para desligar o filtro — no nível Hard, mudar a lista deve exigir o mesmo desbloqueio do Hard (reflexão/contato + 15 min), como já acontece com a troca de nível.

### 3.7 Anti-contorno de DNS (DoH/DoT, Private DNS, DNS do navegador) — ESSENCIAL (parcial hoje)

**O problema:** o contorno mais fácil do filtro não é outro site — é outro DNS. Chrome (DNS seguro), Firefox (DoH), Android (Private DNS / DNS privado) e apps com DoH embutido resolvem por fora do DNS do sistema e a VPN nunca vê a consulta.

**Funciona em DNS só?** Parcialmente — dá para fechar boa parte, não tudo.

**O que precisa mudar:**
- **Ampliar `DOH_HOSTS`** com os hosts atuais dos principais provedores (ex.: `dns.cloudflare.com`, `mozilla.cloudflare-dns.com`, `doh.opendns.com` já está, `dns.nextdns.io` já está, `doh.dns.sb` já está) e **ampliar `KNOWN_RESOLVER_IPS`** com os IPs atuais desses provedores (Cloudflare, Google, Quad9, AdGuard, CleanBrowsing, Control D, NextDNS).
- **Detectar e avisar:** na tela de Proteção, mostrar se o "DNS privado" do Android está ativo e orientar desligá-lo (o app não pode desligar sozinho — é configuração do sistema). O mesmo para o "DNS seguro" do Chrome: orientação passo a passo dentro do app.
- **Bloquear DoH por nome de app conhecido** não é possível por DNS — o que dá é bloquear o domínio do serviço DoH, que já é o mecanismo atual.

**Limite:** DoH por IP literal de provedor não listado, IP novo, IP em cache e DoH por IP de CDN continuam fora de alcance. Fechar 100% exigiria túnel total com inspeção TLS (MITM) — ver §3.12, não recomendado.

### 3.8 Relatório de tentativas bloqueadas — ÚTIL

**O que é:** hoje só existe um contador agregado (`blockedCount`). O usuário quer saber **o que** foi tentado bloquear — sem virar vigilância.

**Funciona em DNS só?** Sim — o serviço já sabe o domínio de cada consulta bloqueada; só não guarda.

**O que precisa mudar:**
- Guardar localmente (só no aparelho, sem enviar a lugar nenhum) um registro agregado por domínio: domínio, quantidade de tentativas, última tentativa — **sem URL, sem horário exato de navegação, sem histórico de sites permitidos**.
- Mostrar na tela de Proteção: "tentativas bloqueadas hoje / nesta semana, por domínio", com botão de limpar.
- Regra de privacidade: o registro é do próprio aparelho, para o próprio usuário; nada sai do aparelho (o app já promete isso).

**Limite:** guardar domínios bloqueados é guardar um indício do que foi tentado — é preciso deixar claro na tela que o registro existe, que é local e que pode ser apagado. Não registrar domínios permitidos.

### 3.9 Horário de bloqueio (agenda) — ÚTIL

**O que é:** SafeSearch e/ou VPN mais rígidos em certos horários (ex.: à noite, horário de estudo/trabalho), mais leves em outros.

**Funciona em DNS só?** Sim — é só trocar o resolvedor / ligar o SafeSearch por horário.

**O que precisa mudar:**
- Configuração de janelas (ex.: 22h–07h) em `VpnContext`, com o serviço relendo a opção; hoje o Kotlin só lê SafeSearch ao iniciar, então a troca por horário precisa parar e reiniciar o serviço (mesmo padrão do `setSafeSearch`) ou o Kotlin precisa receber o horário.
- **Não** usar o temporizador só em JS (o problema já conhecido do item 2.2 da auditoria: com o app fechado, o prazo em JS não vale). A agenda precisa viver no nativo ou ser rearmada ao abrir o app — documentar essa limitação.

**Limite:** agenda é fricção, não bloqueio: quem quer contornar desliga a VPN. No nível Hard, mudar a agenda deve exigir o desbloqueio do Hard.

### 3.10 Bloqueio por palavra-chave no DNS — ÚTIL (com ressalvas)

**O que é:** bloquear qualquer domínio que contenha certas palavras (ex.: termos associados a conteúdo adulto), em vez de só domínios listados.

**Funciona em DNS só?** Sim — é uma comparação de string no nome consultado, antes do encaminhamento.

**O que precisa mudar:** lista de palavras em `Blocklist.kt`, checagem por rótulo do domínio (não por substring solta no meio de palavra).

**Limite (importante):** é a funcionalidade com mais **falsos positivos** desta lista — palavras comuns aparecem dentro de palavras legítimas (o exemplo clássico é "sex" dentro de "Sussex", "Essex", "sexta"). Regras para não quebrar a internet do usuário:
- só casar por **rótulo inteiro** do domínio (ex.: o rótulo `sex` em `sex.exemplo.com`), nunca por substring;
- lista curta e revisada, não genérica;
- exceções locais (§3.6) para corrigir quando errar.
- Prioridade menor que a lista por categorias (§3.5), que é mais precisa.

### 3.11 Bloqueio de apps de VPN, proxy e anonimizador — ÚTIL

**O que é:** impedir que outro app de VPN/proxy contorne o filtro — bloqueando os domínios desses serviços no DNS.

**Funciona em DNS só?** Parcialmente.

**O que precisa mudar:**
- Adicionar à lista local os domínios dos principais serviços de VPN/proxy gratuitos e anonimizadores (categoria própria, separada da lista adulta). O CleanBrowsing Family já faz isso no lado do resolvedor (§3.1).
- **Limite real:** o Android só permite **uma VPN ativa por vez** — se outro app de VPN ligar, ele toma o lugar do Sr.Marechal (o sistema revoga a nossa). O app já detecta revogação (`onRevoke` → `stopVpn`) e marca `enabled: false`; o que falta é **avisar** o usuário ("outra VPN assumiu — a proteção está desligada") e orientar a remover o outro app. Bloquear por DNS não impede outro app de VPN de ligar.

### 3.12 Guia de SafeSearch no roteador Wi-Fi (casa toda) — ÚTIL (fora do app)

**O que é:** o que o usuário descreveu — colocar o DNS de família **no roteador**, para valer em todos os aparelhos da casa, sem app em cada um.

**Funciona em DNS só?** Sim, mas **não é função do app** — é configuração do roteador.

**O que precisa mudar:** nada no código da VPN. O que dá para integrar é um **guia dentro do app** ("Proteger a casa toda"): passo a passo para trocar o DNS do roteador para `1.1.1.3`/`1.0.0.3` (ou FamilyShield `208.67.222.123`/`208.67.220.123`), com o aviso honesto de que isso só vale no Wi-Fi de casa — no 4G/5G, só o app protege — e que é preciso desligar o DNS seguro do navegador e o Private DNS em cada aparelho, senão o filtro do roteador é contornado.

**Limite:** cada roteador tem um painel diferente; o guia precisa ser genérico (acessar `192.168.1.1` ou `192.168.0.1`, procurar DNS/WAN/DHCP). Não dá para o app configurar o roteador sozinho.

### 3.13 O que NÃO vale a pena (não recomendado)

| Ideia | Por que não |
|---|---|
| **MITM / túnel total com inspeção TLS** (ler o conteúdo HTTPS para classificar) | Exigiria instalar certificado no aparelho, quebrar o TLS de todos os apps, virar "homem no meio" — fora do desenho do projeto, risco de segurança e privacidade, e muitos apps (bancos, WhatsApp) recusam certificado próprio. O projeto promete explicitamente não descriptografar nada. |
| **IA classificando conteúdo de página** | Não há conteúdo para classificar numa VPN só de DNS — só o nome de domínio. Classificar por domínio é o que o DNS de família já faz, mantido por quem tem a base de dados. |
| **Bloqueio por URL/caminho** (ex.: só a parte adulta de um site) | DNS não vê URL, só domínio. Impossível sem proxy/MITM. |
| **DNS de família com conta e painel personalizado** (ex.: NextDNS, Control D com conta, OpenDNS Home) | Dá mais controle (categorias, listas, relatório), mas exige conta, cadastro de IP e, no caso do NextDNS gratuito, limite de 300 mil consultas/mês — depois disso o filtro para silenciosamente. Para um v2, avaliar como opção avançada; não como padrão. |
| **Bloquear redes sociais inteiras** para tirar conteúdo adulto de dentro delas | Quebra o uso legítimo e o usuário desliga a VPN. O caminho para conteúdo misto é SafeSearch + modo restrito, não NXDOMAIN no domínio inteiro. |

---

## 4. Ordem de prioridade recomendada

### Fase 1 — fechar os buracos do v1 (antes de qualquer novidade)

1. **§3.2 — Fuga da reserva de DNS** (SafeSearch ligado = nunca resolver por DNS sem filtro).
2. **§3.3 — IPv6** (opção A: forçar o caminho para IPv4; depois opção B, completa).
3. **§3.4 — SafeSearch forçado ampliado** (YouTube restrito + `google.com.br` + Brave + `edgeservices.bing.com`).

### Fase 2 — o filtro principal fica forte

4. **§3.1 — Escolha do provedor de família** (Cloudflare / FamilyShield / CleanBrowsing Family / AdGuard Family) na tela.
5. **§3.5 — Lista local ampliada por categorias**, com fonte pública atualizável por release.
6. **§3.7 — Anti-contorno de DNS** (ampliar DoH/DoT + avisar sobre Private DNS e DNS seguro do Chrome).

### Fase 3 — controle do usuário

7. **§3.6 — Lista personalizada + teste de bloqueio** (com trava do Hard).
8. **§3.8 — Relatório de tentativas bloqueadas** (agregado, local, apagável).
9. **§3.9 — Horário de bloqueio** (com a ressalva do temporizador nativo).
10. **§3.10 — Palavra-chave por rótulo** (lista curta, com exceções).
11. **§3.11 — Aviso quando outra VPN assume** + categoria de proxy/VPN na lista.
12. **§3.12 — Guia do roteador** dentro do app (fora do código da VPN).

### Não fazer

- MITM/inspeção TLS, IA de conteúdo, bloqueio por URL, bloqueio de redes sociais inteiras (§3.13).

---

## 5. Como testar se o SafeSearch está funcionando (para validar no aparelho)

1. Com SafeSearch **ligado** e VPN ligada, abrir o buscador e confirmar que a busca segura aparece travada (Google mostra o SafeSearch ativo sem poder desligar).
2. Testar um domínio da lista local (ex.: um dos ~58) — deve dar "site não encontrado" (NXDOMAIN), e o contador de bloqueios deve subir.
3. Testar um domínio adulto **fora** da lista local — deve ser bloqueado pelo DNS de família (1.1.1.3) e não abrir.
4. Desligar o Wi-Fi e testar no 4G/5G — o bloqueio deve continuar (a VPN é do aparelho, não da rede).
5. Testar com o DNS privado do Android ligado — o teste deve mostrar que ele contorna o filtro (é o comportamento esperado; o app deve avisar para desligar).
6. Testar o YouTube com o modo restrito forçado (após §3.4) — busca e recomendações filtradas, comentários escondidos no modo estrito.
7. Conferir os falsos positivos: abrir banco, e-mail, mapas e Play Store (whitelist) e um site de saúde/educação — nenhum pode ser bloqueado.

---

## 6. Fontes consultadas

- Cloudflare — "Introducing 1.1.1.1 for Families" (blog.cloudflare.com): `1.1.1.2` (malware) e `1.1.1.3` (malware + adulto); IPv6 `2606:4700:4700::1113`/`::1003`; DoH `family.cloudflare-dns.com`.
- Cisco/OpenDNS — "Understand OpenDNS FamilyShield": `208.67.222.123` / `208.67.220.123`; filtro por categoria de adulto; contornável por DoH/VPN/troca de DNS.
- CleanBrowsing — Family Filter `185.228.168.168` / `185.228.169.168` (adulto, proxy/VPN, conteúdo misto; SafeSearch em Google, Bing e YouTube); Adult Filter `185.228.168.10` / `185.228.169.11`.
- AdGuard DNS — Family Protection `94.140.14.15` / `94.140.15.16` (adulto + anúncios/rastreadores/malware, SafeSearch forçado); DoH `family.adguard-dns.com`.
- Control D — Family Friendly `76.76.2.4` / `76.76.10.4`.
- Google/Bing/DuckDuckGo/YouTube — SafeSearch forçado por DNS (CNAME): `forcesafesearch.google.com`, `strict.bing.com`, `safe.duckduckgo.com`, `restrict.youtube.com` (estrito) / `restrictmoderate.youtube.com` (moderado), `forcesafe.search.brave.com`.
- Código do projeto (lido em 09/12/2026): `SrMarechalVpnService.kt`, `Dns.kt`, `Blocklist.kt`, `SrMarechalVpnModule.kt`, `context/VpnContext.tsx`, `app/protection-vpn.tsx`, `modules/sr-marechal-vpn/README.md`.
