import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ScrollView,
  Switch,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useApp, Goal, Habit } from '@/context/AppContext';
import { useVpn, VPN_DURATIONS } from '@/context/VpnContext';
import { VpnDurationPicker } from '@/components/VpnDurationPicker';
import type { VpnDurationKey } from '@/context/VpnContext';
import { formatDateBR } from '@/utils/locale';
import { ProgressRing } from '@/components/ProgressRing';
import { EmergencyModeModal } from '@/components/EmergencyModeModal';
import { MarechalImage, marechalPoseForVpn, type MarechalPose } from '@/components/MarechalImage';
import { useRouter } from 'expo-router';
import { useListPersonalRecords } from '@workspace/api-client-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const INSIGHTS = [
  'Pequenas ações consistentes se transformam em resultados extraordinários.',
  'Seus hábitos de hoje estão construindo o seu futuro.',
  'O objetivo é o progresso, não a perfeição.',
  'O segredo da mudança é concentrar toda a energia em construir o novo.',
  'Você não sobe ao nível das suas metas, você cai ao nível dos seus sistemas.',
  'Disciplina é escolher entre o que você quer agora e o que você mais quer.',
  'O melhor momento para começar foi ontem. O segundo melhor momento é agora.',
  'Todo mestre já foi um iniciante que se recusou a desistir.',
];

function getDayInsight() {
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000,
  );
  return INSIGHTS[dayOfYear % INSIGHTS.length];
}

function formatRemaining(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}min restantes`;
  if (minutes > 0) return `${minutes}min ${String(seconds).padStart(2, '0')}s restantes`;
  return `${seconds}s restantes`;
}

function formatRemainingShort(until: number, now: number): string {
  const remaining = Math.max(0, until - now);
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}min`;
  if (minutes > 0) return `${minutes}min`;
  return `${Math.floor((remaining % 60000) / 1000)}s`;
}

// Próximo passo de uma meta, derivado dos dados reais dela: usa a
// descrição quando existe; senão, o que falta para concluir (e o prazo,
// quando houver). Não inventa metas nem passos.
function getGoalNextStep(goal: Goal): string {
  if (goal.description?.trim()) return goal.description.trim();
  const remaining = 100 - goal.progress;
  if (goal.deadline) return `Faltam ${remaining}% — prazo ${formatDateBR(goal.deadline)}`;
  return `Faltam ${remaining}% para concluir esta meta.`;
}

// Ferramentas da home — mesmas rotas da tela "Mais" (não inventar rotas).
type ToolColorKey = 'primary' | 'accent' | 'success' | 'warning' | 'destructive';
const TOOL_CATEGORIES: { label: string; items: { title: string; icon: string; path: string; colorKey: ToolColorKey }[] }[] = [
  {
    label: 'Organizar',
    items: [
      { title: 'Organização pessoal', icon: 'list-outline', path: '/organizer', colorKey: 'primary' },
      { title: 'Linha do tempo', icon: 'time-outline', path: '/timeline', colorKey: 'accent' },
    ],
  },
  {
    label: 'Acompanhar',
    items: [
      { title: 'Relatórios', icon: 'bar-chart-outline', path: '/reports', colorKey: 'success' },
      { title: 'Sistema Comodoro', icon: 'shield-checkmark-outline', path: '/comodoro', colorKey: 'warning' },
    ],
  },
  {
    label: 'Conhecimento',
    items: [
      { title: 'Pesquisa universal', icon: 'search', path: '/search', colorKey: 'primary' },
      { title: 'Base de conhecimento', icon: 'library-outline', path: '/knowledge', colorKey: 'accent' },
    ],
  },
  {
    label: 'Proteção',
    items: [
      { title: 'Proteção digital', icon: 'shield-outline', path: '/protection', colorKey: 'success' },
    ],
  },
];

function getToolColor(colorKey: ToolColorKey, colors: ReturnType<typeof useColors>): string {
  const map: Record<ToolColorKey, string> = {
    primary: colors.primary,
    accent: colors.accent,
    success: colors.success,
    warning: colors.warning,
    destructive: colors.destructive,
  };
  return map[colorKey];
}

function getHabitColor(colorKey: string, colors: ReturnType<typeof useColors>): string {
  const map: Record<string, string> = {
    primary: colors.primary,
    accent: colors.accent,
    success: colors.success,
    warning: colors.warning,
    destructive: colors.destructive,
  };
  return map[colorKey] ?? colors.primary;
}

const CATEGORY_LABELS: Record<string, string> = {
  personal: 'Pessoal',
  professional: 'Profissional',
  health: 'Saúde',
  academic: 'Acadêmico',
};

const MOOD_LABELS: Record<string, string> = {
  amazing: 'Ótimo',
  good: 'Bem',
  okay: 'Ok',
  bad: 'Mal',
  terrible: 'Péssimo',
};

const MOOD_ICONS: Record<string, string> = {
  amazing: 'sunny',
  good: 'partly-sunny',
  okay: 'cloud-outline',
  bad: 'rainy-outline',
  terrible: 'thunderstorm-outline',
};

// Pílulas de categorias da home — rolam até a seção correspondente.
// "Evidências" leva aos Hábitos de Hoje (é lá que as evidências vivem);
// "Relatórios" leva ao foco de hoje, que tem o link para os relatórios.
const HOME_PILLS: { key: string; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'escudo', label: 'Escudo DNS' },
  { key: 'comodoro', label: 'Comodoro' },
  { key: 'evidencias', label: 'Evidências' },
  { key: 'relatorios', label: 'Relatórios' },
];

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function DashboardScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    habits,
    goals,
    profile,
    isLoading,
    toggleHabitToday,
    isHabitCompletedToday,
    getHabitsCompletedToday,
    getTodayMood,
    getLevel,
    getTotalXP,
    getComodoroStats,
    getTodayString,
  } = useApp();
  // Rolagem das pílulas de categorias: cada seção registra sua posição
  // (onLayout) e a pílula rola o ScrollView até ela.
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({ todos: 0 });
  const [activePill, setActivePill] = useState('todos');
  const scrollToSection = (key: string) => {
    setActivePill(key);
    const y = key === 'todos' ? 0 : (sectionY.current[key] ?? 0);
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  };
  const personalRecordsQuery = useListPersonalRecords();
  const [showEmergency, setShowEmergency] = useState(false);
  // Proteção (VPN): nunca liga sozinha — só quando o usuário ativa aqui,
  // escolhendo por quanto tempo. Desativar antes do prazo só com a
  // aprovação do contato de confiança (na tela da VPN).
  const vpn = useVpn();
  const [showDurationPicker, setShowDurationPicker] = useState(false);
  // Celebração: quando um hábito é completado na home, o Marechal bate
  // continência por alguns segundos e depois volta à pose da VPN.
  const [celebration, setCelebration] = useState<string | null>(null);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebrateHabit = (habitName: string) => {
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    setCelebration(habitName);
    celebrationTimer.current = setTimeout(() => setCelebration(null), 5000);
  };
  useEffect(() => () => {
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
  }, []);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!vpn.running || !vpn.sessionEndsAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [vpn.running, vpn.sessionEndsAt]);
  const durationLabel =
    VPN_DURATIONS.find((item) => item.key === vpn.sessionDuration)?.label ?? 'Indefinido';

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const todayMood = getTodayMood();
  const habitsCompleted = getHabitsCompletedToday();
  const activeGoals = goals.filter((g) => !g.completed);
  const level = getLevel();
  const xp = getTotalXP();
  // Patente: o nível vem de getLevel() (nível = XP total / 100 + 1), então
  // dentro do nível atual sempre cabem 100 XP — nada inventado aqui.
  const xpInLevel = xp % 100;
  const xpToNextLevel = 100 - xpInLevel;
  const xpProgress = xpInLevel / 100;
  const comodoroStats = getComodoroStats();
  const insight = useMemo(getDayInsight, []);
  const successColor = colors.success;
  const warningColor = colors.warning;
  const nextHabit = habits.find((h) => !isHabitCompletedToday(h));
  const priority = nextHabit?.name ?? activeGoals[0]?.title ?? 'Reserve um momento para você';
  const productivity = habits.length ? Math.round((habitsCompleted / habits.length) * 100) : 0;
  const todayDate = new Date();
  const atRiskGoal = activeGoals.find((goal) => {
    if (!goal.deadline) return false;
    const remaining = Math.ceil((new Date(`${goal.deadline}T12:00:00`).getTime() - todayDate.getTime()) / 86400000);
    return remaining >= 0 && remaining <= 7 && goal.progress < 80;
  });
  const personalRecords = personalRecordsQuery.data?.records ?? [];
  const pendingTasks = personalRecords
    .filter((record) => record.kind === 'task' && record.status !== 'done' && record.status !== 'cancelled')
    .sort((a, b) => (a.date ?? '9999-12-31').localeCompare(b.date ?? '9999-12-31'));
  const nextEvent = personalRecords
    .filter((record) => record.kind === 'event' && record.status !== 'done' && record.status !== 'cancelled' && (!record.date || record.date >= getTodayString()))
    .sort((a, b) => (a.date ?? '9999-12-31').localeCompare(b.date ?? '9999-12-31'))[0];
  const studyCount = personalRecords.filter((record) => record.kind === 'study').length;

  const hoje = formatDateBR(getTodayString());

  // Mascote Sr.Marechal — animação leve de entrada (fade + escala).
  // O vídeo animado (assets/videos/mascote-sr-marechal-animado.mp4) está no
  // projeto para uso futuro; o projeto não tem expo-av/expo-video, então a
  // tela usa a imagem estática do mascote aprovado, sem dependência nova.
  const mascotOpacity = useRef(new Animated.Value(0)).current;
  const mascotScale = useRef(new Animated.Value(0.92)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(mascotOpacity, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(mascotScale, { toValue: 1, friction: 7, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [mascotOpacity, mascotScale]);

  if (isLoading) {
    return (
      <View style={[s.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      {/* Cabeçalho compacto — foto do usuário (o mascote Marechal continua
          como fallback quando não há foto), saudação, nome, LVL e S.O.S. */}
      <View style={[s.compactHeader, { paddingTop: topPad + 10, backgroundColor: colors.background, borderBottomColor: colors.border }]}>
        <Animated.View style={[s.headerAvatarWrap, { opacity: mascotOpacity, transform: [{ scale: mascotScale }] }]}>
          <View style={[s.headerAvatarBadge, { backgroundColor: colors.card, borderColor: colors.violet + '55' }]}>
            {profile.photoUri ? (
              <Image
                source={{ uri: profile.photoUri }}
                style={s.headerAvatarPhoto}
                resizeMode="cover"
                accessibilityLabel="Foto de perfil"
              />
            ) : (
              <MarechalImage
                pose={
                  (celebration
                    ? 'novoContinencia'
                    : marechalPoseForVpn(vpn.running, vpn.level)) as MarechalPose
                }
                size={52}
              />
            )}
          </View>
        </Animated.View>
        <View style={s.headerText}>
          <Text style={[s.headerWelcome, { color: colors.textSecondary }]}>Bem-vindo de volta</Text>
          <Text style={[s.headerName, { color: colors.foreground }]} numberOfLines={1}>{profile.name}</Text>
          <Text style={[s.headerDate, { color: colors.textDim }]}>{hoje}</Text>
        </View>
        <View style={[s.levelBadge, { backgroundColor: colors.violet + '20', borderColor: colors.violet + '55' }]}>
          <Text style={[s.levelNum, { color: colors.violet }]}>{level}</Text>
          <Text style={[s.levelLabel, { color: colors.violet }]}>LVL</Text>
        </View>
        <TouchableOpacity
          style={[s.sosButton, { backgroundColor: colors.destructive + '1E', borderColor: colors.destructive + '55' }]}
          onPress={() => setShowEmergency(true)}
          activeOpacity={0.8}
          accessibilityLabel="S.O.S — abrir o modo emergência"
        >
          <Ionicons name="heart" size={15} color={colors.destructive} />
          <Text style={[s.sosText, { color: colors.destructive }]}>S.O.S</Text>
        </TouchableOpacity>
      </View>

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false}>
        {/* Pílulas de categorias — rolam até a seção correspondente. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pillsScroll} contentContainerStyle={s.pillsRow}>
          {HOME_PILLS.map((pill) => {
            const active = activePill === pill.key;
            return (
              <TouchableOpacity
                key={pill.key}
                onPress={() => scrollToSection(pill.key)}
                style={[s.pill, { backgroundColor: active ? colors.violet : colors.card, borderColor: active ? colors.violet : colors.border }]}
                activeOpacity={0.8}
              >
                <Text style={[s.pillText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>{pill.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Patente — nível e XP reais do AppContext, barra em gradiente
            roxo-ciano. */}
        <View style={[s.rankCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.rankTopRow}>
            <View style={[s.rankIcon, { backgroundColor: colors.violet + '20' }]}>
              <Ionicons name="trophy" size={20} color={colors.violet} />
            </View>
            <View style={s.rankInfo}>
              <Text style={[s.rankLabel, { color: colors.textSecondary }]}>PATENTE</Text>
              <Text style={[s.rankLevel, { color: colors.foreground }]}>Nível {level}</Text>
            </View>
            <Text style={[s.rankXp, { color: colors.neon }]}>{xp} XP</Text>
          </View>
          <View style={[s.xpTrack, { backgroundColor: colors.cardElevated }]}>
            <LinearGradient
              colors={[colors.violet, colors.neon]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[s.xpFill, { width: `${Math.round(xpProgress * 100)}%` as any }]}
            />
          </View>
          <Text style={[s.xpCaption, { color: colors.textSecondary }]}>
            {xpInLevel} / 100 XP · faltam {xpToNextLevel} XP para o nível {level + 1}
          </Text>
        </View>

        <View style={s.actionRow}>
          {/* Botão da VPN — ao lado do Modo Emergência. Mostra o status e o
              tempo restante; tocar abre a tela da VPN (se ligada) ou o
              seletor de duração (se desligada). */}
          <TouchableOpacity
            style={[
              s.vpnButton,
              {
                backgroundColor: vpn.running ? colors.success + '18' : colors.card,
                borderColor: vpn.running ? colors.success + '50' : colors.border,
              },
            ]}
            onPress={() => {
              if (vpn.running) router.push('/protection-vpn' as any);
              else setShowDurationPicker(true);
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={vpn.running ? 'shield-checkmark' : 'shield-outline'}
              size={20}
              color={vpn.running ? colors.success : colors.primary}
            />
            <View style={s.vpnButtonText}>
              <Text style={[s.vpnButtonTitle, { color: colors.foreground }]}>VPN</Text>
              <Text style={[s.vpnButtonStatus, { color: colors.mutedForeground }]} numberOfLines={1}>
                {vpn.running
                  ? vpn.sessionEndsAt
                    ? `Protegida · ${formatRemainingShort(vpn.sessionEndsAt, now)}`
                    : 'Protegida · sem prazo'
                  : 'Desligada'}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={[s.emergencyButton, { backgroundColor: colors.destructive + '18', borderColor: colors.destructive + '50' }]} onPress={() => setShowEmergency(true)}>
            <Ionicons name="heart" size={17} color={colors.destructive} />
            <Text style={[s.emergencyText, { color: colors.destructive }]} numberOfLines={1}>Modo Emergência</Text>
          </TouchableOpacity>
        </View>
        {/* Escudo DNS — cartão em destaque. O switch usa o VpnContext
            existente: ligar abre o seletor de duração (a VPN nunca liga
            sozinha); desligar vai para a tela da VPN, onde o desligamento
            antes do prazo exige a aprovação do contato de confiança. O
            contador é o blockedCount real do VpnContext. */}
        <View
          style={[s.shieldCard, { backgroundColor: colors.card, borderColor: vpn.running ? colors.success + '55' : colors.border }]}
          onLayout={(e) => { sectionY.current.escudo = e.nativeEvent.layout.y; }}
        >
          <View style={s.protectionRow}>
            <View style={[s.protectionIcon, { backgroundColor: vpn.running ? colors.success + '20' : colors.cardElevated }]}>
              <Ionicons
                name={vpn.running ? 'shield-checkmark' : 'shield-outline'}
                size={24}
                color={vpn.running ? colors.success : colors.textSecondary}
              />
            </View>
            <View style={s.protectionInfo}>
              <Text style={[s.protectionTitle, { color: colors.foreground }]}>Escudo DNS</Text>
              <Text style={[s.protectionSubtitle, { color: colors.textSecondary }]}>
                {vpn.running
                  ? vpn.sessionEndsAt
                    ? `${durationLabel} · ${formatRemaining(vpn.sessionEndsAt, now)}`
                    : `${durationLabel} · sem prazo para acabar`
                  : 'Proteção desligada — ative escolhendo por quanto tempo.'}
              </Text>
              <Text style={[s.blockCount, { color: vpn.running ? colors.success : colors.textDim }]}>
                {vpn.blockedCount === 1
                  ? '1 bloqueio registrado'
                  : `${vpn.blockedCount} bloqueios registrados`}
              </Text>
            </View>
            <Switch
              value={vpn.running}
              onValueChange={(next) => {
                if (next) setShowDurationPicker(true);
                else router.push('/protection-vpn' as any);
              }}
              trackColor={{ false: colors.cardElevated, true: colors.success + '66' }}
              thumbColor={vpn.running ? colors.success : colors.textDim}
              accessibilityLabel="Escudo DNS — ligar ou desligar a proteção"
            />
          </View>
          {vpn.running ? (
            <TouchableOpacity
              style={[s.protectionButton, { backgroundColor: colors.cardElevated }]}
              onPress={() => router.push('/protection-vpn' as any)}
            >
              <Text style={[s.protectionButtonText, { color: colors.foreground }]}>Gerenciar proteção</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[s.protectionButton, { backgroundColor: colors.violet }]}
              onPress={() => setShowDurationPicker(true)}
            >
              <Text style={[s.protectionButtonText, { color: '#FFFFFF' }]}>Ativar proteção</Text>
            </TouchableOpacity>
          )}
          {vpn.running && (
            <Text style={[s.protectionHint, { color: colors.mutedForeground }]}>
              Para desativar antes do prazo, só com a aprovação do contato de confiança.
            </Text>
          )}
        </View>
        {/* Sistema Comodoro — cartão em destaque, atalho para a tela do
            Comodoro, com os números reais do AppContext. */}
        <View
          style={[s.comodoroCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onLayout={(e) => { sectionY.current.comodoro = e.nativeEvent.layout.y; }}
        >
          <TouchableOpacity onPress={() => router.push('/comodoro' as any)} activeOpacity={0.85}>
            <View style={s.protectionRow}>
              <View style={[s.protectionIcon, { backgroundColor: colors.warning + '20' }]}>
                <Ionicons name="shield-checkmark-outline" size={24} color={colors.warning} />
              </View>
              <View style={s.protectionInfo}>
                <Text style={[s.protectionTitle, { color: colors.foreground }]}>Comodoro</Text>
                <Text style={[s.protectionSubtitle, { color: colors.textSecondary }]}>
                  {comodoroStats.protectedDays > 0
                    ? `${comodoroStats.protectedDays} ${comodoroStats.protectedDays === 1 ? 'dia protegido' : 'dias protegidos'} · sequência de ${comodoroStats.currentStreak} ${comodoroStats.currentStreak === 1 ? 'dia' : 'dias'}`
                    : 'Registre seus dias protegidos e acompanhe sua sequência.'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
            </View>
          </TouchableOpacity>
        </View>
        {/* Cards de estatísticas */}
        <View style={s.statsRow}>
          <StatCard icon="checkmark-circle" label="Hábitos" value={`${habitsCompleted}/${habits.length}`} color={successColor} colors={colors} />
          <StatCard icon="flag" label="Metas" value={String(activeGoals.length)} color={colors.primary} colors={colors} />
          <StatCard
            icon={MOOD_ICONS[todayMood ?? 'okay'] as any}
            label="Humor"
            value={todayMood ? MOOD_LABELS[todayMood] : '—'}
            color={warningColor}
            colors={colors}
          />
          <StatCard icon="star" label="XP" value={String(xp)} color={warningColor} colors={colors} />
        </View>

        {/* Missões Diárias — os hábitos reais de hoje, cada um valendo
            10 XP (a mesma conta do AppContext: cada hábito concluído
            soma 10 XP no total). Tocar conclui a missão, como em Hábitos. */}
        <SectionTitle title="Missões Diárias" colors={colors} />
        <Text style={[s.missionSubtitle, { color: colors.textSecondary }]}>Cada missão concluída vale 10 XP.</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {habits.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="trophy-outline" size={28} color={colors.mutedForeground} />
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
                Adicione hábitos na aba Hábitos para gerar suas missões diárias.
              </Text>
            </View>
          ) : (
            habits.slice(0, 5).map((habit, idx) => (
              <HabitRow
                key={habit.id}
                habit={habit}
                completed={isHabitCompletedToday(habit)}
                color={getHabitColor(habit.colorKey, colors)}
                colors={colors}
                isLast={idx === Math.min(habits.length, 5) - 1}
                xpLabel="+10 XP"
                onToggle={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  const wasCompleted = isHabitCompletedToday(habit);
                  toggleHabitToday(habit.id);
                  if (!wasCompleted) celebrateHabit(habit.name);
                }}
              />
            ))
          )}
        </View>

        {/* Ferramentas — mesmas telas da aba "Mais", em grade com ícones
            grandes e coloridos, por categoria. */}
        <SectionTitle title="Ferramentas" colors={colors} />
        <View style={s.toolsWrap}>
          {TOOL_CATEGORIES.map((category) => (
            <View key={category.label}>
              <Text style={[s.toolCategory, { color: colors.mutedForeground }]}>{category.label.toUpperCase()}</Text>
              <View style={s.toolsGrid}>
                {category.items.map((tool) => {
                  const toolColor = getToolColor(tool.colorKey, colors);
                  return (
                    <TouchableOpacity
                      key={tool.path}
                      style={[s.toolCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => router.push(tool.path as any)}
                      activeOpacity={0.8}
                    >
                      <View style={[s.toolIcon, { backgroundColor: toolColor + '20' }]}>
                        <Ionicons name={tool.icon as any} size={26} color={toolColor} />
                      </View>
                      <Text style={[s.toolTitle, { color: colors.foreground }]} numberOfLines={2}>{tool.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))}
        </View>

        <SectionTitle title="Organização de Hoje" colors={colors} />
        <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 }}>
          {personalRecordsQuery.isError ? (
            <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_400Regular', fontSize: 13 }}>
              Não foi possível carregar tarefas e compromissos. Verifique sua conexão.
            </Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="checkbox-outline" size={18} color={colors.primary} />
                <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_500Medium', fontSize: 12, width: 112 }}>Tarefa em foco</Text>
                <Text numberOfLines={1} style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 13, flex: 1 }}>
                  {personalRecordsQuery.isLoading ? 'Carregando…' : pendingTasks[0]?.title ?? 'Nenhuma tarefa pendente'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="calendar-outline" size={18} color={colors.accent} />
                <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_500Medium', fontSize: 12, width: 112 }}>Próximo compromisso</Text>
                <Text numberOfLines={1} style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 13, flex: 1 }}>
                  {nextEvent ? `${nextEvent.title}${nextEvent.date ? ` · ${formatDateBR(nextEvent.date)}` : ''}` : 'Nenhum compromisso próximo'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="school-outline" size={18} color={colors.primary} />
                <Text style={{ color: colors.mutedForeground, fontFamily: 'Inter_500Medium', fontSize: 12, width: 112 }}>Estudos registrados</Text>
                <Text style={{ color: colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 13, flex: 1 }}>
                  {studyCount}
                </Text>
              </View>
            </>
          )}
        </View>

        {/* Hábitos de hoje */}
        <View onLayout={(e) => { sectionY.current.evidencias = e.nativeEvent.layout.y; }}>
        <SectionTitle title="Hábitos de Hoje" colors={colors} />
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {habits.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="checkmark-circle-outline" size={28} color={colors.mutedForeground} />
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
                Adicione hábitos na aba Hábitos para começar.
              </Text>
            </View>
          ) : (
            habits.slice(0, 5).map((habit, idx) => (
              <HabitRow
                key={habit.id}
                habit={habit}
                completed={isHabitCompletedToday(habit)}
                color={getHabitColor(habit.colorKey, colors)}
                colors={colors}
                isLast={idx === Math.min(habits.length, 5) - 1}
                onToggle={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  const wasCompleted = isHabitCompletedToday(habit);
                  toggleHabitToday(habit.id);
                  if (!wasCompleted) celebrateHabit(habit.name);
                }}
              />
            ))
          )}
        </View>
        </View>

        {/* Suas metas — dados reais do AppContext, com barra de progresso
            e próximo passo de cada uma. */}
        <SectionTitle title="Suas metas" colors={colors} />
        {activeGoals.length === 0 ? (
          <View style={[s.goalEmptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.goalEmptyIcon, { backgroundColor: colors.primary + '20' }]}>
              <Ionicons name="flag-outline" size={26} color={colors.primary} />
            </View>
            <Text style={[s.goalEmptyTitle, { color: colors.foreground }]}>Você ainda não tem metas</Text>
            <Text style={[s.goalEmptyText, { color: colors.mutedForeground }]}>
              Defina sua primeira meta para acompanhar o progresso aqui.
            </Text>
            <TouchableOpacity
              style={[s.goalEmptyButton, { backgroundColor: colors.primary }]}
              onPress={() => router.push({ pathname: '/(tabs)/habits', params: { tab: 'goals' } } as any)}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={17} color={colors.primaryForeground} />
              <Text style={[s.goalEmptyButtonText, { color: colors.primaryForeground }]}>Adicionar primeira meta</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.goalsWrap}>
            {activeGoals.slice(0, 3).map((goal) => (
              <View key={goal.id} style={[s.goalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={s.goalTopRow}>
                  <ProgressRing
                    size={52}
                    progress={goal.progress}
                    color={colors.primary}
                    trackColor={colors.muted}
                    strokeWidth={5}
                  >
                    <Text style={[s.goalPct, { color: colors.primary }]}>{goal.progress}%</Text>
                  </ProgressRing>
                  <View style={s.goalInfo}>
                    <Text style={[s.goalTitle, { color: colors.foreground }]} numberOfLines={2}>
                      {goal.title}
                    </Text>
                    <View style={[s.categoryBadge, { backgroundColor: colors.muted }]}>
                      <Text style={[s.categoryText, { color: colors.mutedForeground }]}>{CATEGORY_LABELS[goal.category] ?? goal.category}</Text>
                    </View>
                  </View>
                </View>
                <View style={[s.goalProgressTrack, { backgroundColor: colors.muted }]}>
                  <View style={[s.goalProgressFill, { backgroundColor: colors.primary, width: `${goal.progress}%` as any }]} />
                </View>
                <View style={s.goalNextRow}>
                  <Ionicons name="arrow-forward-circle-outline" size={15} color={colors.primary} />
                  <Text style={[s.goalNextText, { color: colors.mutedForeground }]} numberOfLines={2}>
                    Próximo passo: {getGoalNextStep(goal)}
                  </Text>
                </View>
              </View>
            ))}
            <TouchableOpacity
              style={s.goalsSeeAll}
              onPress={() => router.push({ pathname: '/(tabs)/habits', params: { tab: 'goals' } } as any)}
            >
              <Text style={[s.goalsSeeAllText, { color: colors.primary }]}>Ver todas as metas</Text>
              <Ionicons name="arrow-forward" size={15} color={colors.primary} />
            </TouchableOpacity>
          </View>
        )}

        <View onLayout={(e) => { sectionY.current.relatorios = e.nativeEvent.layout.y; }}>
        <SectionTitle title="Seu foco de hoje" colors={colors} />
        <View style={[s.focusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.focusLine}>
            <View style={[s.focusIcon, { backgroundColor: colors.primary + '20' }]}>
              <Ionicons name="flash-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.focusLabel, { color: colors.mutedForeground }]}>PRIORIDADE</Text>
              <Text style={[s.focusTitle, { color: colors.foreground }]} numberOfLines={2}>{priority}</Text>
            </View>
          </View>
          <View style={[s.focusProgressTrack, { backgroundColor: colors.muted }]}>
            <View style={[s.focusProgressFill, { backgroundColor: colors.primary, width: `${productivity}%` as any }]} />
          </View>
          <Text style={[s.focusHint, { color: colors.mutedForeground }]}>{productivity}% dos hábitos de hoje concluídos.</Text>
          {atRiskGoal && (
            <View style={[s.riskNotice, { backgroundColor: colors.warning + '18' }]}>
              <Ionicons name="alert-circle-outline" size={17} color={colors.warning} />
              <Text style={[s.riskText, { color: colors.foreground }]} numberOfLines={2}>Meta próxima do prazo: {atRiskGoal.title}</Text>
            </View>
          )}
          <TouchableOpacity onPress={() => router.push('/reports' as any)} style={s.reportLink}>
            <Text style={[s.reportText, { color: colors.primary }]}>Ver relatórios</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.primary} />
          </TouchableOpacity>
        </View>
        </View>

        {/* Reflexão do dia */}
        <SectionTitle title="Reflexão do Dia" colors={colors} />
        <LinearGradient
          colors={[colors.primary + '18', colors.primary + '06']}
          style={[s.insightCard, { borderColor: colors.primary + '30' }]}
        >
          <Ionicons name="sparkles" size={22} color={colors.primary} />
          <Text style={[s.insightText, { color: colors.foreground }]}>{insight}</Text>
        </LinearGradient>

        <View style={{ height: 110 }} />
      </ScrollView>
      <EmergencyModeModal visible={showEmergency} onClose={() => setShowEmergency(false)} />
      <VpnDurationPicker
        visible={showDurationPicker}
        onClose={() => setShowDurationPicker(false)}
        onSelect={(duration: VpnDurationKey) => {
          setShowDurationPicker(false);
          vpn.start(duration);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
      />
    </View>
  );
}

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function HabitRow({
  habit,
  completed,
  color,
  colors,
  isLast,
  xpLabel,
  onToggle,
}: {
  habit: Habit;
  completed: boolean;
  color: string;
  colors: ReturnType<typeof useColors>;
  isLast: boolean;
  xpLabel?: string;
  onToggle: () => void;
}) {
  return (
    <TouchableOpacity
      style={[s.habitRow, !isLast && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
      onPress={onToggle}
      activeOpacity={0.7}
    >
      <View style={[s.habitIcon, { backgroundColor: color + '20' }]}>
        <Ionicons name={habit.icon as any} size={18} color={color} />
      </View>
      <Text
        style={[
          s.habitName,
          {
            color: completed ? colors.mutedForeground : colors.foreground,
            textDecorationLine: completed ? 'line-through' : 'none',
          },
        ]}
        numberOfLines={1}
      >
        {habit.name}
      </Text>
      {habit.streak > 0 && (
        <View style={[s.streakBadge, { backgroundColor: color + '18' }]}>
          <Ionicons name="flame" size={11} color={color} />
          <Text style={[s.streakNum, { color }]}>{habit.streak}</Text>
        </View>
      )}
      {xpLabel && (
        <View style={[s.xpBadge, { backgroundColor: colors.violet + '18' }]}>
          <Text style={[s.xpBadgeText, { color: colors.violet }]}>{xpLabel}</Text>
        </View>
      )}
      <View style={[s.check, { borderColor: completed ? color : colors.border, backgroundColor: completed ? color : 'transparent' }]}>
        {completed && <Ionicons name="checkmark" size={13} color="#fff" />}
      </View>
    </TouchableOpacity>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
  colors,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={[s.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Ionicons name={icon as any} size={16} color={color} />
      <Text style={[s.statValue, { color: colors.foreground }]}>{value}</Text>
      <Text style={[s.statLabel, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

function SectionTitle({ title, colors }: { title: string; colors: ReturnType<typeof useColors> }) {
  return <Text style={[s.sectionTitle, { color: colors.foreground }]}>{title}</Text>;
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerAvatarWrap: { flexShrink: 0 },
  headerAvatarBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  /** Foto do usuário no cabeçalho: preenche o círculo; sem foto, o mascote aparece. */
  headerAvatarPhoto: {
    width: '100%',
    height: '100%',
  },
  headerText: { flex: 1, gap: 1 },
  headerWelcome: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  headerName: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  headerDate: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  sosButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  sosText: { fontSize: 12, fontFamily: 'Inter_700Bold' },
  levelBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  levelNum: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  levelLabel: { fontSize: 9, fontFamily: 'Inter_600SemiBold', letterSpacing: 1 },
  actionRow: { flexDirection: 'row', gap: 9, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 2 },
  pillsScroll: { marginTop: 14 },
  pillsRow: { gap: 8, paddingHorizontal: 16 },
  pill: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  pillText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  rankCard: { marginHorizontal: 16, marginTop: 12, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  rankTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rankIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rankInfo: { flex: 1, gap: 1 },
  rankLabel: { fontSize: 10, fontFamily: 'Inter_600SemiBold', letterSpacing: 1.5 },
  rankLevel: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  rankXp: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  xpTrack: { height: 10, borderRadius: 5, overflow: 'hidden' },
  xpFill: { height: 10, borderRadius: 5 },
  xpCaption: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  missionSubtitle: { fontSize: 12, fontFamily: 'Inter_400Regular', marginHorizontal: 16, marginTop: -4, marginBottom: 10 },
  emergencyButton: { flex: 1, minHeight: 52, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 8 },
  emergencyText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', flexShrink: 1 },
  vpnButton: { flex: 1, minHeight: 52, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12 },
  vpnButtonText: { flex: 1, gap: 1 },
  vpnButtonTitle: { fontSize: 13, fontFamily: 'Inter_700Bold' },
  vpnButtonStatus: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  shieldCard: { marginHorizontal: 16, marginTop: 12, borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  comodoroCard: { marginHorizontal: 16, marginTop: 10, borderRadius: 16, borderWidth: 1, padding: 14 },
  blockCount: { fontSize: 11, fontFamily: 'Inter_600SemiBold', marginTop: 2 },
  protectionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  protectionIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  protectionInfo: { flex: 1, gap: 2 },
  protectionTitle: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  protectionSubtitle: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  protectionButton: { borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  protectionButtonText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  protectionHint: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 16 },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 4 },
  statCard: {
    flex: 1,
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 3,
  },
  statValue: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  statLabel: { fontSize: 10, fontFamily: 'Inter_500Medium' },
  sectionTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', marginHorizontal: 16, marginTop: 20, marginBottom: 10 },
  card: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  habitRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  habitIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  habitName: { flex: 1, fontSize: 15, fontFamily: 'Inter_500Medium' },
  streakBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 20, gap: 3 },
  streakNum: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  xpBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  xpBadgeText: { fontSize: 11, fontFamily: 'Inter_700Bold' },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, padding: 24 },
  emptyText: { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  goalsWrap: { marginHorizontal: 16, gap: 10 },
  goalCard: { gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  goalTopRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  goalInfo: { flex: 1, gap: 6 },
  goalTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', lineHeight: 20 },
  goalPct: { fontSize: 11, fontFamily: 'Inter_700Bold' },
  categoryBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  categoryText: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  goalProgressTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  goalProgressFill: { height: 7, borderRadius: 4 },
  goalNextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  goalNextText: { flex: 1, fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  goalEmptyCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 20, alignItems: 'center', gap: 8 },
  goalEmptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  goalEmptyTitle: { fontSize: 15, fontFamily: 'Inter_700Bold', marginTop: 4 },
  goalEmptyText: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 19 },
  goalEmptyButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, marginTop: 6 },
  goalEmptyButtonText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  goalsSeeAll: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 },
  goalsSeeAllText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  toolsWrap: { marginHorizontal: 16, gap: 12 },
  toolCategory: { fontSize: 11, fontFamily: 'Inter_600SemiBold', letterSpacing: 1, marginBottom: 8 },
  toolsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  toolCard: {
    width: '48%',
    flexGrow: 1,
    minHeight: 96,
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 8,
  },
  toolIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toolTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold', lineHeight: 17 },
  focusCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  focusLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  focusIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  focusLabel: { fontSize: 9, letterSpacing: 1, fontFamily: 'Inter_600SemiBold' },
  focusTitle: { marginTop: 3, fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  focusProgressTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  focusProgressFill: { height: 7, borderRadius: 4 },
  focusHint: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  riskNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10 },
  riskText: { flex: 1, fontSize: 12, fontFamily: 'Inter_500Medium' },
  reportLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 },
  reportText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  insightCard: { marginHorizontal: 16, borderRadius: 16, padding: 16, flexDirection: 'row', gap: 12, borderWidth: 1, alignItems: 'flex-start' },
  insightText: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 22 },
});
