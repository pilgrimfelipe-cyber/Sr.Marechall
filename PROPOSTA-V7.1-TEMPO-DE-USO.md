# Proposta v7.1 — Tempo de Uso de Aplicativos + Bloqueador por Limite

Pesquisa feita em 09/12/2026. Nada implementado — só pesquisa e proposta.

## 1. O que a Motorola já tem (o celular do Felipe)

A Motorola não tem um app próprio de controle de tempo de tela. O que vem no celular é o **Bem-estar Digital do Google** (Digital Wellbeing), em Configurações > Bem-estar Digital e controles parentais. Ele mostra:

- Tempo de uso do celular hoje, por aplicativo e por quanto tempo cada um ficou na tela
- Quantas vezes o celular foi desbloqueado e quantas notificações chegaram
- Gráfico da semana (tocando no dia de hoje)
- Temporizador por aplicativo: limite diário; quando acaba, o app fecha, o ícone escurece e não abre mais até meia-noite (dá para estender ou apagar o limite)
- Modo Foco: pausa os apps escolhidos, agora ou por horário/dias da semana
- Modo de dormir (Bedtime mode)

Limites dele: o temporizador é fácil de furar (basta apagar ou estender), não mostra uso por hora do dia nem por mês de forma detalhada, e o visual é simples, de configurações do sistema.

## 2. Comparação dos principais aplicativos

### Google Digital Wellbeing (Bem-estar Digital) — grátis, já vem no celular
- **O que mostra:** tempo por app por dia e por semana, desbloqueios, notificações.
- **Limite/bloqueio:** temporizador diário por app; Modo Foco; Modo de dormir; PIN para limites.
- **Melhor:** grátis, já instalado, sem anúncio, sem mandar dados para fora.
- **Pior:** fácil de furar, visual frio e burocrático, sem uso por hora nem mensal detalhado, sem gamificação.

### StayFree — melhor custo-benefício geral (4,6 estrelas, 10M+ downloads)
- **O que mostra:** gráficos por dia e por hora, por aplicativo, site e categoria; total do celular, computador e navegador quando pareados.
- **Limite/bloqueio:** 4 tipos — limite diário, bloqueio por horário, bloqueio permanente e limite por sessão com pausa depois. Bloqueia até funções dentro dos apps (Shorts do YouTube, Reels e Explorar do Instagram).
- **Melhor:** o mais completo de graça; o diagnóstico ("4h38 no Instagram essa semana") já muda o comportamento.
- **Pior:** o bloqueio é fácil de desativar em momento de fraqueza; o dono (Sensor Tower) pede para coletar os dados de uso.

### AppBlock — o bloqueador mais completo (4,7 estrelas, 10M+ downloads)
- **O que mostra:** estatísticas de uso e insights.
- **Limite/bloqueio:** bloquear por horário/dias, limite diário por app, limite de vezes que abre o app (ex.: Instagram 5 vezes por dia — só ele faz isso), bloqueio por local, e Modo Estrito difícil de sair.
- **Melhor:** configuração mais profunda; ótimo para quem abre o app toda hora.
- **Pior:** plano grátis apertado, timer e Pomodoro pagos, empurra o teste Premium.

### ActionDash — melhor para quem ama dados (irmão do StayFree)
- **O que mostra:** o painel mais bonito e detalhado: uso por app, notificações, desbloqueios, por dia e por semana.
- **Limite/bloqueio:** Modo Foco, Modo de dormir e limite diário — mas **não bloqueia de verdade**, só mostra os dados.
- **Melhor:** visual e relatórios; quase tudo grátis.
- **Pior:** não bloqueia; às vezes trava e conta errado; também coleta dados (Sensor Tower).

### Forest — o mais divertido (gamificado)
- **O que mostra:** estatísticas de foco por dia, semana, mês e ano, por tipo de atividade.
- **Limite/bloqueio:** você planta uma árvore virtual e ela cresce enquanto você foca; se abrir outro app, a árvore morre. Modo Foco Profundo bloqueia apps; Time Guard bloqueia por horário.
- **Melhor:** a gamificação funciona de verdade (medo de perder a árvore); visual único; moedas e árvores reais plantadas.
- **Pior:** o bloqueio é só durante a sessão de foco, não é um limite diário geral; não mostra uso detalhado por aplicativo.

### ScreenZen / one sec — a pausa antes de abrir
- **O que mostra:** pouco — o foco é a intervenção.
- **Limite/bloqueio:** tela de espera de alguns segundos antes do app abrir, com respiração; você decide se realmente quer entrar.
- **Melhor:** quebra o reflexo de abrir o app no automático; grátis (ScreenZen).
- **Pior:** não bloqueia de verdade; no Android o bloqueio pode falhar.

### YourHour — consciência simples
- **O que mostra:** tempo por app com cronômetro flutuante sobre os apps, pontuação de vício.
- **Limite/bloqueio:** trava apps, bloqueia Reels/Shorts, desafios.
- **Melhor:** tudo fica no celular, funciona offline.
- **Pior:** anúncios insistentes; os totais podem contar a mais.

## 3. Como os bloqueadores funcionam no Android (a verdade técnica)

O Android **não tem** uma função "não deixe esse app abrir". O que os apps fazem é:

1. **Descobrir qual app está na frente** — de dois jeitos:
   - `UsageStatsManager` (acesso a dados de uso): lê os eventos de uso e os totais por dia. É a fonte oficial dos números de tempo de tela. Precisa da permissão especial **Acesso a dados de uso** (`PACKAGE_USAGE_STATS`), que só se concede em Configurações, não por janela do app.
   - Serviço de Acessibilidade: sabe na hora quando um app abre, mas a permissão assusta (o Android avisa que o app pode ler tudo na tela, até o banco) e o Google pode barrar na Play Store.
2. **Decidir** se o app está na lista ou passou do limite.
3. **Fazer cumprir** desenhando uma tela por cima do app bloqueado — precisa da permissão **Exibir sobre outros apps** (`SYSTEM_ALERT_WINDOW`) — e de um serviço em primeiro plano (`FOREGROUND_SERVICE_SPECIAL_USE`) para ficar vigiando.

A recomendação da pesquisa atual é: usar `UsageStatsManager` + overlay, sem Acessibilidade — bloqueio um pouco mais suave (o app pisca por um instante antes da trava aparecer), mas a instalação é menos assustadora e a Play Store aceita melhor. O estado do bloqueio tem que viver no lado nativo (SharedPreferences), não no JavaScript, porque o bloqueio precisa funcionar mesmo com o app fechado.

## 4. Proposta da v7.1 para o Sr.Marechal — "Tempo de Tela do Marechal"

Visual próprio, seguindo a Gamer Discipline UI da 7.0: fundo azul-marinho #0D1021, roxo #6C5CE7, ciano #00D2FF, Marechal Queque reagindo a tudo. Nada copiado — o que se aproveita dos outros é a ideia, não a cara.

### Tela nova 1: "Tempo de Tela" (dentro de Ferramentas e na home)
- **Topo:** total de hoje em destaque (ex.: "3h 42min hoje"), com o Marechal reagindo — feliz se abaixo da meta, sério se perto do limite, bravo se estourou.
- **Gráfico por hora do dia:** barras por hora (0h–23h), mostrando em que horas o uso explode. Nenhum concorrente mostra isso bem — é o diferencial.
- **Ranking por aplicativo:** lista com ícone, nome e tempo de cada app, com barra de progresso ciano. Toque no app para ver o detalhe.
- **Abas Hoje / Semana / Mês:** troca o período; o mensal mostra totais por app e por dia, com média diária.
- **Também mostra:** quantas vezes o celular foi desbloqueado e quantas notificações chegaram (como o Bem-estar Digital).

### Tela nova 2: detalhe de um aplicativo
- Tempo hoje, ontem, média da semana e total do mês; gráfico por hora só daquele app; quantas vezes foi aberto.
- Botão "Definir limite" direto ali.

### Tela nova 3: "Limites e Bloqueios"
- **Por aplicativo:** escolher o app e o limite diário (15min, 30min, 1h, 2h ou personalizado).
- **Limite total do dia:** um teto para todos os apps de distração juntos (ideia do Mindova — um limite só para o grupo, não app por app).
- **Limite por sessão:** quanto tempo seguido pode ficar (ex.: 20 min por vez) + pausa obrigatória depois (ideia do StayFree).
- **Horários de bloqueio:** bloquear redes sociais em horário de trabalho ou antes de dormir (ideia do AppBlock e do Forest Time Guard).
- **Limite de aberturas:** quantas vezes por dia pode abrir o app (ideia só do AppBlock).
- **Desbloqueio com fricção:** quando estourar, só libera com código do contato de confiança ou reflexão de 500 caracteres + 15 minutos — igual ao Hard da VPN, para não furar no impulso (ideia do ScreenZen/one sec, mas com a trava do Marechal).

### O que acontece quando extrapola
1. Aviso aos 5 minutos antes: notificação "Faltam 5 min no Instagram".
2. No limite: o app é coberto pela tela do Marechal bravo/sério — "Agora o negócio é sério. Você estourou o limite do Instagram hoje." — com duas opções: "Voltar" (fecha o app) ou "Pedir liberação" (código do contato de confiança).
3. Depois do bloqueio, o Marechal triste aparece se a pessoa tentar de novo: "Tropeçar faz parte, mas o limite é o limite."
4. Cada bloqueio conta no relatório e soma XP quando a pessoa respeita o limite o dia todo (gamificação estilo Forest: em vez de árvore, o Marechal ganha patente/XP).

### Permissões do Android necessárias
- **Acesso a dados de uso** (`PACKAGE_USAGE_STATS`) — para ler quanto tempo cada app ficou na tela. Concede-se em Configurações > Acesso especial. É a permissão mais importante.
- **Exibir sobre outros apps** (`SYSTEM_ALERT_WINDOW`) — para mostrar a tela de bloqueio por cima do app.
- **Serviço em primeiro plano** (`FOREGROUND_SERVICE_SPECIAL_USE`) — para vigiar e bloquear mesmo com o Sr.Marechal fechado, igual ao serviço da VPN.
- Não usar Serviço de Acessibilidade na primeira versão (assusta o usuário e a Play Store pode barrar).

### Ordem de implementação sugerida
1. **Fase 1 — Só mostrar:** ler os dados de uso e exibir Hoje/Semana/Mês + por hora + por app (sem bloquear nada). Valida a permissão e os números.
2. **Fase 2 — Limite diário por app + tela de bloqueio** com o Marechal e liberação pelo contato de confiança.
3. **Fase 3 — Limite por sessão, por horário e por aberturas**, e o teto total do dia.

### Riscos honestos
- O bloqueio no Android é melhor esforço: o app pode piscar por um instante antes da trava; desinstalar o Sr.Marechal ou tirar as permissões derruba o bloqueio (só MDM/administrador de dispositivo impede isso de verdade).
- Os números de uso só começam a existir depois que a permissão é concedida — não há histórico retroativo.
- A bateria pode gastar um pouco mais por causa do serviço de vigilância; o serviço só precisa rodar quando há limite ativo e a tela ligada.
