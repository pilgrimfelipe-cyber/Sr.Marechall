# PureMind — Auditoria técnica da Parte 1

**Data da auditoria:** 04/11/2026  
**Conclusão:** o projeto tem uma base funcional em Expo, mas não está pronto para lançamento nem para ser considerado a versão final.  
**Escopo:** código-fonte próprio, rotas, configurações, dependências, persistência, contratos de API e estado de publicação. Não foi feita leitura linha a linha de `node_modules` ou de código gerado.

## 1. Diagnóstico geral

O PureMind já tem uma experiência móvel real, com autenticação, painel, hábitos, metas, diário, IA, evidências, linha do tempo, relatórios, pesquisa, base de conhecimento, proteção e área administrativa. A interface preserva o tema escuro premium e tem suporte a tema claro e ao tema do sistema.

O produto ainda é um conjunto de módulos locais, e não um segundo cérebro integrado de ponta a ponta. A maioria dos dados fica no aparelho; não há modelo de dados de produto no PostgreSQL, sincronização entre dispositivos, busca sobre todo o conteúdo ou recuperação semântica da memória. Tarefas, projetos, agenda, finanças e notificações não existem como módulos completos.

Não encontrei uma falha geral de compilação: o typecheck do workspace passou, o Expo Doctor passou em 18/18 verificações e a API reiniciou corretamente. Ainda não foram executados testes de interface autenticada em aparelho nem testes automatizados de funcionalidades.

## 2. Arquitetura atual

- **Workspace:** monorepo pnpm com artefatos independentes para PureMind Mobile, API Express e sandbox de componentes, além de bibliotecas compartilhadas para contratos e cliente de API.
- **Aplicativo:** Expo Router, React Native 0.81.5, React 19.1.0 e Expo SDK 54 (`expo ~54.0.37`, CLI 54.0.23). É um aplicativo React Native gerenciado pelo Expo; não é um projeto exclusivamente web.
- **Navegação:** rotas por arquivos. As abas principais são Início, IA, Hábitos, Diário e Mais; rotas adicionais cobrem autenticação, pesquisa, linha do tempo, relatórios, conhecimento, proteção, Comodoro e manutenção.
- **API:** Express 5.3.0, TypeScript, Clerk e OpenAI. Há rotas de saúde, administração e IA; a conversa usa streaming.
- **Estado do app:** `AppContext` centraliza estado compartilhado. `AsyncStorage` guarda os dados por conta no dispositivo; arquivos ficam no armazenamento local do aplicativo.
- **Banco:** há um cliente Drizzle/PostgreSQL preparado, mas o schema está vazio e as rotas de produto não usam esse banco.
- **Contratos:** existe especificação OpenAPI e clientes/schemas gerados para as rotas documentadas. A tela de chat usa `expo/fetch` diretamente para suportar streaming.

## 3. Estado dos módulos solicitados

| Módulo | Estado | Evidência e lacunas |
|---|---|---|
| Dashboard e organização pessoal | **PARCIALMENTE IMPLEMENTADO** | Mostra hábitos, metas, humor, XP, prioridade derivada do próximo hábito/meta e metas próximas do prazo. Não tem os resumos de finanças/estudos nem conselho contextual da IA. |
| Tarefas e projetos | **PENDENTE** | Não há entidades nem rotas próprias para tarefas e projetos. Metas não substituem esses módulos. |
| Hábitos e disciplina | **PARCIALMENTE IMPLEMENTADO** | Cadastro, conclusão, sequência e histórico existem. Evidências e o núcleo do Comodoro também existem, mas não há bloqueio técnico nem integração com projetos/tarefas. |
| Calendário e compromissos | **PENDENTE** | Não há agenda, calendário regional ou feriados brasileiros integrados. |
| Memória pessoal / segundo cérebro | **PARCIALMENTE IMPLEMENTADO** | A base de conhecimento aceita notas, links e arquivos. Arquivos brutos não são indexados automaticamente; não há recuperação semântica nem memória persistida no servidor. |
| IA contextual | **PARCIALMENTE IMPLEMENTADO** | A API usa OpenAI `gpt-4o-mini`, recebe histórico local e contexto de hábitos, metas, diário, evidências e conhecimento. Não foi possível confirmar uma conversa autenticada ponta a ponta nesta auditoria. |
| Estudos e aprendizagem | **PARCIALMENTE IMPLEMENTADO** | Existem metas com categoria acadêmica e conteúdo na base de conhecimento, sem plano de estudos, sessões, revisão ou acompanhamento específico. |
| Saúde e bem-estar | **PARCIALMENTE IMPLEMENTADO** | Há hábitos e metas de saúde, sem registro estruturado de sono, atividade ou outros indicadores de saúde. |
| Finanças pessoais | **PENDENTE** | Existe categoria de meta financeira, mas não há contas, transações, orçamento ou resumo financeiro. |
| Inteligência emocional e diário | **PARCIALMENTE IMPLEMENTADO** | Diário e seleção de humor estão presentes; não há acompanhamento mais amplo de emoções nem integração com outros registros. |
| Linha do tempo e histórico | **PARCIALMENTE IMPLEMENTADO** | A linha do tempo é derivada de dados locais existentes; não representa todos os eventos da vida nem inclui todos os módulos previstos. |
| Relatórios e estatísticas | **PARCIALMENTE IMPLEMENTADO** | Relatórios de hábitos, metas, diário, evidências e Comodoro, com períodos selecionáveis. Não cobre saúde, finanças, estudos ou relatórios programados completos. |
| Evidências por foto e arquivo | **PARCIALMENTE IMPLEMENTADO** | Fotos, vídeos, arquivos e observações podem ser anexados a hábitos. A análise da IA é só para imagens; os arquivos ficam no aparelho. |
| Modo de Emergência | **PARCIALMENTE IMPLEMENTADO** | Oferece conversa com a IA, respiração, pausa, caminhada, oração configurável e metas/hábitos. Não tem temporizador, encaminhamento de crise ou contato de emergência. |
| Proteção contra conteúdo adulto | **PARCIALMENTE IMPLEMENTADO** | É uma instrução de filtragem para respostas da IA. Não bloqueia sites/aplicativos nem oferece VPN; a filtragem não é uma barreira determinística. |
| Contato de confiança | **PARCIALMENTE IMPLEMENTADO** | Nome e e-mail podem ser guardados localmente. O app informa que o envio automático ainda não está configurado e não envia mensagem. |
| Proteção contra decisões impulsivas | **PENDENTE** | Não há fluxo dedicado além das sugestões básicas do Modo de Emergência. |
| Notificações e lembretes | **PENDENTE** | Não há integração com `expo-notifications` nem agendamento de lembretes. |
| Configurações e personalização | **PARCIALMENTE IMPLEMENTADO** | Tema escuro, claro ou do sistema e cores de destaque violeta, azul, ciano e rosa. Papéis de parede e widgets não estão implementados. |

## 4. Idioma e interface

As funções de formatação usam `pt-BR`, fuso `America/Sao_Paulo`, data brasileira, horário de 24 horas, separadores brasileiros e Real (`BRL`). O padrão do perfil é o tema escuro; tema claro e automático por configuração do sistema também existem.

A interface do app é majoritariamente em português. A tela auxiliar de abertura pelo Expo Go estava em inglês e foi traduzida nesta etapa sem alteração de layout. Ainda não existe catálogo de traduções ou arquitetura de localização completa para ativar outros idiomas no futuro. Como não há calendário, a configuração de feriados brasileiros ainda não se aplica.

## 5. Auditoria da IA

**O que existe**

- Endpoint autenticado `POST /api/ai/chat`, streaming de resposta e modelo `gpt-4o-mini`.
- Chave da OpenAI lida no servidor (`OPENAI_API_KEY`), não embutida no app.
- A tela mantém até 100 mensagens localmente por usuário autenticado e envia até 40 mensagens recentes por requisição.
- Contexto contextualizado é montado no app. O resumo do Comodoro é enviado somente quando a opção específica está ativada.
- Análise de imagens autenticada, com limite de entrada e resposta em português.

**Lacunas e riscos**

- O histórico não é persistido no servidor nem sincronizado entre dispositivos.
- O contexto de hábitos, metas, diário, evidências e conhecimento é enviado automaticamente à IA; não há consentimento geral por módulo. A opção de consentimento existe somente para o resumo do Comodoro.
- A base de conhecimento usa o texto digitado pelo usuário; o conteúdo bruto de PDFs/arquivos não é indexado nem consultado automaticamente.
- A filtragem de conteúdo é instrução de prompt, não moderação garantida.
- Não há limite de uso/custo por usuário na rota de IA. As respostas de erro são genéricas e não permitem distinguir falha de autenticação, configuração, limite do provedor ou rede.
- Não foi feito teste autenticado do chat porque o navegador de verificação não tem sessão e o app publicado não está disponível. Portanto, não há evidência suficiente para afirmar que a IA está respondendo corretamente em produção nem para afirmar que está quebrada.

## 6. Banco de dados, persistência e privacidade

O schema Drizzle está vazio; a aplicação usa `AsyncStorage` e arquivos locais. Isso preserva dados ao reabrir o app no mesmo aparelho, mas não fornece sincronização, recuperação em outro dispositivo ou backup central. `AsyncStorage` não é armazenamento criptografado. A autenticação usa o Clerk e seu cache de sessão seguro; isso não criptografa automaticamente os registros do app.

Não há rotas para exportar ou excluir todos os dados do usuário. Não foram feitas consultas nem migrações, e nenhum dado foi apagado. A futura migração para o banco deve ser aditiva, ter cópia de segurança e plano de retorno, mantendo os dados locais até verificar a importação.

## 7. Segurança

**Verificações automatizadas, após a correção do Express:** 0 críticas, 60 altas, 29 moderadas e 9 baixas na auditoria de dependências; 1 alerta alto de SAST; 0 achados no HoundDog. Os totais de dependências incluem vários avisos para pacotes transitivos e não equivalem ao mesmo número de vulnerabilidades únicas.

**Correções aplicadas**

- Express foi atualizado de 5.2.1 para 5.3.0 dentro da faixa compatível do projeto; isso atualizou `proxy-addr` de 2.0.7 para 2.0.8 e removeu o achado crítico.
- O servidor de arquivos agora decodifica e valida caminhos, confere a permanência dentro da pasta estática e verifica o caminho real para bloquear saída por travessia ou link simbólico. Os manifests iOS/Android usam seleção explícita de plataforma.
- Teste local: a página inicial respondeu `200`; uma tentativa codificada de acessar `../../etc/passwd` respondeu `403` sem conteúdo externo.
- A tela pública de instruções do Expo Go foi traduzida para pt-BR.

**Itens ainda por tratar**

- O SAST mantém um alerta alto no `readFileSync` do servidor estático. A validação de contenção e `realpath` foi testada; o alerta parece conservador, mas deve ser reavaliado com o build estático real.
- Permanecem 60 alertas altos de dependências; não foi feito upgrade em massa para evitar regressões. Devem ser triados por pacote, caminho de dependência e exposição em produção.
- O CORS da API aceita origem refletida junto a credenciais; revisar para limitar domínios confiáveis.
- Não há rate limit nas rotas de IA.
- O acesso administrativo depende de `PUREMIND_ADMIN_EMAIL` no servidor e de e-mail verificado no Clerk. O código aplica a restrição no backend; a configuração ativa do ambiente e o acesso autenticado do administrador não foram verificados nesta auditoria.
- O `pnpm` reporta um aviso de peer dependency: Clerk espera versões de React 19.1.4 ou posteriores da linha correspondente, enquanto o projeto está preso a React 19.1.0 para o SDK 54. Expo Doctor passou; esse alinhamento deve ser tratado junto com a atualização de SDK, não isoladamente.

## 8. Situação do Expo Go e Android

**Versão real do app:** Expo SDK 54, React Native 0.81.5, React 19.1.0. `expo install --check` informou dependências alinhadas e `expo-doctor` passou em 18/18.

O usuário informou que o Expo Go instalado está no SDK 58. A documentação oficial do Expo diz que projeto e Expo Go precisam usar o mesmo SDK; portanto, essa combinação é **INCOMPATÍVEL COM EXPO GO**. Para testar sem alterar o projeto, instale uma versão compatível com SDK 54 (no Android, pela seleção de SDK do Expo Go) ou use um development build. Para migrar o SDK, seguir o processo oficial completo, incluindo versões correspondentes de React Native e bibliotecas — não trocar apenas o número.

**Estratégia Android recomendada:** manter o projeto Expo/React Native existente, resolver primeiro o teste com um Expo Go compatível ou development build, definir o identificador Android e validar autenticação, permissões e links de retorno. Depois, produzir e testar um pacote nativo assinado para distribuição. O build atual `scripts/build.js` produz bundles e manifests Expo para iOS/Android, não APK/AAB. Não há pastas nativas `android/`/`ios/`, `eas.json`, identificador de pacote Android nem arquivo `.apk`, `.aab` ou `.ipa` nesta árvore. A geração de instaladores aparece como concluída no painel de tarefas, mas os binários não foram encontrados para verificação. O fluxo Expo Launch do Replit cobre publicação iOS; Google Play requer um processo de build e publicação Android separado.

## 9. Comparação com a versão publicada

O serviço de implantação informa uma implantação pública, mas sem build atual bem-sucedido. A captura da URL publicada mostrou a página do Replit “This app isn't live yet”, não o PureMind. Assim, **não foi possível comparar a interface publicada com o código nem confirmar que estejam sincronizados**.

## 10. Verificações executadas

- `pnpm run typecheck`: passou no workspace inteiro.
- `CI=1 pnpm exec expo install --check` (no pacote mobile): dependências atualizadas.
- `pnpm dlx expo-doctor@latest` (no pacote mobile): 18/18 verificações passaram.
- Reinício da API após atualizar o Express: build e início passaram.
- API de saúde no ambiente de desenvolvimento: `200 {"status":"ok"}`.
- IA e manutenção sem autenticação: `401`, como esperado.
- Servidor estático: página `200`; tentativa de travessia de caminho `403`.
- Não há arquivos de teste automatizado no projeto. Não foram executados fluxos de login Google, recuperação de senha, chat autenticado ou instalação em dispositivo.

## 11. Plano recomendado para a Parte 2

1. **Confirmar publicação e pacote instalável:** recuperar um build válido, definir identificadores nativos e verificar artefatos realmente baixáveis antes de divulgar.
2. **Concluir segurança e privacidade:** triagem dos alertas altos, CORS restrito, rate limit, configuração do administrador e consentimento claro para cada grupo de dados enviado à IA.
3. **Persistência integrada:** desenhar schema PostgreSQL por usuário e relações entre tarefas, projetos, metas, hábitos e eventos; criar backup e importação dos dados locais antes de qualquer migração. Manter arquivos em armazenamento apropriado e implementar exportação/exclusão.
4. **IA contextual confiável:** corrigir/confirmar streaming autenticado em Android, iOS e web; adicionar recuperação controlada da base de conhecimento, histórico conforme consentimento e tratamento observável de erros.
5. **Completar módulos ausentes:** tarefas/projetos, calendário brasileiro, finanças, estudos, registros de saúde, notificações e proteção contra decisões impulsivas.
6. **Fechar os módulos parciais:** emergência com limites claros, proteção sem alegar bloqueios não existentes, contato de confiança com autorização e busca universal sobre todos os tipos de conteúdo.
7. **Testar o lançamento:** criar testes automatizados para autenticação, persistência, permissões e IA; testar em aparelhos Android/iOS e validar acessibilidade, recuperação de dados e fluxos de erro.

**Recomendação:** não publicar como versão final até a URL pública voltar a servir um build válido, o fluxo nativo Android ser comprovado e os riscos de privacidade/segurança acima serem tratados.
