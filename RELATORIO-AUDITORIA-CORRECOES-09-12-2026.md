# Sr.Marechal — relatório de auditoria e correções

**Data:** 09/12/2026  
**Escopo:** reconciliação das fontes, revisão do módulo VPN Android, configuração Expo/Manifest, estado JS, bloqueio DNS e revisão estática do backend.  
**Estado:** correções aplicadas somente na cópia de trabalho; nenhum commit, push, EAS build ou publicação foi realizado.

## 1. Fontes consolidadas

Os arquivos enviados não representavam uma única versão:

- o ZIP `sr-marechal-para-expo (2).zip` continha uma versão anterior do plugin Android e do módulo VPN;
- `SR_MARECHAL_CODIGO_COMPLETO (1).txt` continha uma exportação de código mais recente, com mudanças em telas, contextos, API e configurações;
- `sr-marechal-modulo-vpn-android.txt` continha a exportação Kotlin mais recente do módulo nativo.

A cópia de trabalho foi montada usando a exportação completa mais recente como base sobre o ZIP e sincronizando os cinco arquivos do módulo Kotlin/Gradle da exportação nativa. As correções abaixo foram aplicadas nessa cópia, sem alterar o ZIP original nem o repositório remoto.

## 2. Correções aplicadas

### Android / Expo / Manifest

1. O plugin agora registra `expo.modules.srmarechalvpn.SrMarechalVpnService`, que corresponde ao pacote Kotlin. O nome relativo antigo apontava para uma classe inexistente dentro de `com.srmarechal.app.vpn`.
2. O serviço declara `android:permission="android.permission.BIND_VPN_SERVICE"`, `android:exported="true"` e `android:foregroundServiceType="specialUse"`, com `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`.
3. O plugin remove o registro antigo, atualiza o registro canônico e evita duplicatas em prebuilds repetidos.
4. Foram removidas permissões sem uso comprovado (`RECEIVE_BOOT_COMPLETED` e `BIND_VPN_SERVICE` como `uses-permission`). A permissão BIND permanece no atributo do serviço, onde é necessária.
5. O módulo nativo foi declarado Android-only.
6. O início do serviço usa `startForegroundService()` a partir do Android 8; falhas de inicialização limpam o estado e não deixam o serviço em estado parcial.
7. `ACTION_STOP` encerra também uma instância criada apenas para receber a ordem de parada. Falhas de inicialização não deixam o serviço em `START_STICKY`.
8. O evento nativo diferencia falha de inicialização (`startFailed`) de parada solicitada pelo app, para o JS não confundir um reinício intencional com falha.

### DNS / VPN

1. **Mid/Hard fail-closed:** não recorrem ao DNS da operadora quando os resolvedores configurados falham. A consulta fica sem resposta em vez de contornar silenciosamente o filtro.
2. **Low:** mantém fallback para DNS das redes físicas não-VPN. A leitura foi corrigida para filtrar `TRANSPORT_VPN` e consultar `LinkProperties` das redes físicas; usar apenas `activeNetwork` poderia devolver o DNS virtual `10.8.0.1` e não o DNS real da operadora/Wi-Fi.
3. Se `protect(socket)` falhar, o serviço encerra a VPN em vez de continuar com o socket upstream potencialmente roteado para dentro do próprio TUN.
4. Removidas as rotas `/32` para IPs públicos de resolvedores. Uma rota por IP capturava todas as portas e protocolos daquele endereço, não apenas DoH/DoT, podendo quebrar conexões legítimas. **DoH/DoT por IP literal continua sendo uma limitação explícita.**
5. A validação de pacotes agora verifica versão/IHL IPv4, comprimento IP declarado, comprimento UDP, fragmentação e porta UDP 53 antes de interpretar a consulta.
6. O parser DNS rejeita opcode não suportado, pergunta diferente de uma, classe diferente de IN, rótulos inválidos, nomes excessivamente longos e bytes não imprimíveis.
7. Respostas upstream truncadas (`TC=1`) são rejeitadas porque o serviço não implementa DNS-over-TCP; tenta-se o próximo upstream.
8. `buildUdpReply()` valida comprimentos IPv4/UDP e fragmentação e reconstrói a resposta com cabeçalho IPv4 válido.
9. A whitelist essencial agora é aplicada também no Kotlin. Domínios de emergência, bancos, e-mail, mapas, WhatsApp e Google Play não são bloqueados por palavras-chave personalizadas. Hosts DoH/DoT conhecidos têm precedência sobre domínios amplos da whitelist (ex.: `dns.google.com`).
10. A lista nativa e a cópia JS foram comparadas: 58 domínios adultos, 19 hosts DoH/DoT e 22 palavras-chave coincidem; os 29 domínios essenciais também coincidem.

### Estado JS / interface

1. O app não trata o retorno de `startService` como prova de que `Builder.establish()` criou a TUN; o estado `running` é atualizado pelo evento nativo/status.
2. Mudanças de nível, SafeSearch e palavras-chave reiniciam o serviço com os parâmetros atuais, em vez de enviar um novo `ACTION_START` que o serviço já ativo ignoraria.
3. Corrigido o fluxo de contato de confiança para a mudança Hard → Low: agora agenda a mudança de nível em vez de cair no fluxo de desligamento.
4. Falhas síncronas de início/reinício desfazem o estado JS `enabled`.
5. A interface explica que consultas DNS permitidas são encaminhadas a resolvedores externos, que Mid/Hard falham fechados, que Low pode usar DNS da rede e que IPv6/DoH por IP literal não são filtrados.

### Configuração e segurança do repositório

1. `@expo/config-plugins` continua como dependência direta; não foi removido nem substituído.
2. `.gitignore` agora ignora `.env`, variantes `.env.*` (mantendo exemplos), arquivos de assinatura e chaves locais.
3. O exemplo de ambiente documenta `CLERK_PUBLISHABLE_KEY` como fallback público opcional do servidor.
4. Os comandos Android/iOS do `package.json` raiz agora delegam ao pacote real `@srmarechal/mobile`, evitando executar Expo contra o `app.json` genérico da raiz.

## 3. Validações executadas

| Verificação | Resultado |
|---|---|
| Sintaxe JavaScript/CJS/MJS | Passou |
| Parse de JSON | 24 arquivos passaram |
| Sintaxe TypeScript/TSX via `transpileModule` | 144 arquivos, 0 erros sintáticos |
| Compilação Kotlin/JVM de `Dns.kt` e `Blocklist.kt` | Passou |
| Testes de fumaça DNS | Passou: parser, consultas malformadas, blocklist, whitelist, NXDOMAIN, CNAME, validação upstream, TC=1 e resposta IPv4/UDP |
| Compilação TypeScript estrita dos helpers JS de blocklist/whitelist | Passou |
| Testes JS de blocklist/whitelist | Passou |
| Teste do config plugin com stubs | Passou: classe, `specialUse`, limpeza de registro antigo, exclusão Gradle e idempotência |
| Invariantes de pacote/Manifest | Passou: package ID, dependência direta, módulo Android-only, `specialUse`, política fail-closed e ausência das rotas `/32` |
| Comparação de listas Kotlin/JS | Passou: domínios adultos, DoH/DoT, palavras-chave e whitelist coincidem |

**O que não foi validado:**

- O Kotlin completo de Android/Expo não foi compilado. A tentativa local encontrou 139 referências Android/Expo ausentes no classpath; não apareceram marcadores de erro sintático, mas isso **não substitui** a compilação real.
- `pnpm install --frozen-lockfile` e o typecheck completo do monorepo não foram executados: pnpm não estava instalado e a tentativa de obtê-lo pelo Corepack falhou por indisponibilidade de DNS (`EAI_AGAIN registry.npmjs.org`).
- Não foi possível executar `expo config`, `expo prebuild`, Gradle ou `expo doctor`: não há dependências instaladas, Android SDK ou Gradle neste ambiente.
- Nenhum EAS build foi iniciado e nenhum APK/AAB foi produzido nesta auditoria.
- Não houve teste em aparelho real (Wi-Fi, 4G/5G, Android 14+), portanto a VPN ainda não pode ser declarada pronta para produção.

## 4. Problemas confirmados que permanecem

1. **IPv6 não é filtrado.** O TUN e o DNS virtual desta versão são IPv4-only. Uma solução segura exige desenho próprio; bloquear toda a rota IPv6 sem encaminhamento completo poderia interromper conectividade legítima.
2. **DoH/DoT por IP literal, IP em cache e alguns caminhos de DNS privado/seguro podem contornar o filtro.** As rotas amplas foram removidas deliberadamente para evitar bloquear tráfego legítimo compartilhado nos mesmos IPs.
3. **DNS-over-TCP não é encaminhado.** Respostas truncadas podem falhar depois de tentar os upstreams disponíveis.
4. **SafeSearch é limitado a nomes exatos `.com`** para Google/Bing/DuckDuckGo. `google.com.br` e YouTube Restricted Mode ainda não estão forçados por esta implementação.
5. **A lista local adulta não é abrangente.** Há 58 domínios conhecidos; o filtro por categoria dos resolvedores externos amplia a cobertura, mas depende da disponibilidade e política do provedor.
6. **Low é menos restritivo:** quando os resolvedores de família falham, o DNS da rede pode resolver domínios sem filtro de família. O aviso foi colocado na interface.
7. **Contato de confiança é fricção local, não autenticação independente.** O código é gerado localmente, exibido ao usuário e não é enviado/verificado por e-mail ou push. A implementação usa `Math.random()` e o contato não confirma dentro de um canal autenticado.
8. **Dados pessoais locais:** hábitos, diário, evidências e configurações usam AsyncStorage, que não é armazenamento criptografado. Não foi encontrada política de privacidade, exportação geral ou exclusão integral de conta no projeto.
9. **Configuração EAS de produção não está pronta:** o perfil `production` ainda contém uma chave pública Clerk `pk_test_` e os perfis EAS não definem `EXPO_PUBLIC_DOMAIN`. Não inventei uma chave de produção nem um domínio.
10. **Backend:** o limite de IA é um `Map` em memória por processo (não distribuído); `GET /records` limita a 200 itens e não oferece paginação; `/healthz` informa liveness, mas não testa conexão com o banco. A IA está desativada nos perfis atuais.
11. **Migração de banco:** `lib/db/drizzle/0001_remove_personal_records_amount.sql` remove a coluna `amount` de forma irreversível. Fazer backup dos dados antes de aplicar a migração; ela não foi executada.
12. **Raiz do monorepo:** existe um `app.json` genérico com `com.anonymous.workspace`. Os scripts raiz foram direcionados ao pacote mobile, mas comandos Expo executados manualmente na raiz ainda podem usar esse arquivo genérico; executar comandos Expo a partir de `artifacts/mobile`.

## 5. Próximos passos antes de produção

1. Executar `pnpm install --frozen-lockfile` e o typecheck completo em uma máquina com rede.
2. Executar `npx expo config`, `npx expo prebuild --platform android --clean` e compilar Kotlin/Gradle; conferir o `AndroidManifest.xml` realmente gerado.
3. Só depois de autorização explícita, fazer um EAS build de teste. Não publicar nem subir para Play Store sem chave Clerk de produção, domínio da API, política de privacidade e validação do backend.
4. Testar no aparelho com Wi-Fi e dados móveis, verificando troca de rede, SafeSearch, falha de upstream, revogação da VPN, DNS privado, IPv6, bloqueios e whitelist.
5. Decidir o escopo de IPv6 e YouTube Restricted Mode sem recorrer a MITM/descriptografia HTTPS.
6. Se for aplicar a migração do banco, exportar primeiro os valores antigos de `amount`.

**Conclusão:** foram corrigidos defeitos concretos e os testes isolados disponíveis passaram. O código está mais consistente, mas ainda não existe prova de compilação Android completa nem de funcionamento em aparelho. Portanto, esta entrega é uma **cópia corrigida para validação**, não uma declaração de APK pronto para produção.
