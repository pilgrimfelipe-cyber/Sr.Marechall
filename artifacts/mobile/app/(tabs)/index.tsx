import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useApp, Habit } from '@/context/AppContext';
import { formatDateBR } from '@/utils/locale';
import { ProgressRing } from '@/components/ProgressRing';
import { EmergencyModeModal } from '@/components/EmergencyModeModal';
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

function getSaudacao() {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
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
    getTodayString,
  } = useApp();
  const personalRecordsQuery = useListPersonalRecords();
  const [showEmergency, setShowEmergency] = useState(false);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const saudacao = getSaudacao();
  const todayMood = getTodayMood();
  const habitsCompleted = getHabitsCompletedToday();
  const activeGoals = goals.filter((g) => !g.completed);
  const level = getLevel();
  const xp = getTotalXP();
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
      {/* Cabeçalho com gradiente */}
      <LinearGradient
        colors={[colors.primary + '28', colors.background]}
        style={[s.gradientHeader, { paddingTop: topPad + 12 }]}
      >
        <View style={s.headerRow}>
          <View style={s.headerLeft}>
            <Text style={[s.greeting, { color: colors.mutedForeground }]}>{saudacao},</Text>
            <Text style={[s.name, { color: colors.foreground }]}>{profile.name}</Text>
            <Text style={[s.date, { color: colors.mutedForeground }]}>{hoje}</Text>
          </View>
          <View style={[s.levelBadge, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '50' }]}>
            <Text style={[s.levelNum, { color: colors.primary }]}>{level}</Text>
            <Text style={[s.levelLabel, { color: colors.primary }]}>NÍV</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Mascote Sr.Marechal */}
        <Animated.View style={[s.mascotWrap, { opacity: mascotOpacity, transform: [{ scale: mascotScale }] }]}>
          <View style={[s.mascotBadge, { backgroundColor: colors.card, borderColor: colors.primary + '40' }]}>
            <Image
              source={require('@/assets/images/mascote-sr-marechal.webp')}
              style={s.mascotImage}
              resizeMode="contain"
              accessibilityLabel="Mascote Sr.Marechal"
            />
          </View>
          <Text style={[s.mascotCaption, { color: colors.foreground }]}>Sr.Marechal</Text>
          <Text style={[s.mascotSub, { color: colors.mutedForeground }]}>Seu companheiro de jornada</Text>
        </Animated.View>
        <View style={s.actionRow}>
          <TouchableOpacity style={[s.emergencyButton, { backgroundColor: colors.destructive + '18', borderColor: colors.destructive + '50' }]} onPress={() => setShowEmergency(true)}>
            <Ionicons name="heart" size={17} color={colors.destructive} />
            <Text style={[s.emergencyText, { color: colors.destructive }]}>Modo Emergência</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.searchButton, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => router.push('/search' as any)}>
            <Ionicons name="search" size={17} color={colors.primary} />
            <Text style={[s.searchText, { color: colors.foreground }]}>Pesquisar</Text>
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
                  toggleHabitToday(habit.id);
                }}
              />
            ))
          )}
        </View>

        {/* Metas ativas */}
        {activeGoals.length > 0 && (
          <>
            <SectionTitle title="Metas Ativas" colors={colors} />
            <View style={s.goalsWrap}>
              {activeGoals.slice(0, 3).map((goal) => (
                <View key={goal.id} style={[s.goalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
              ))}
            </View>
          </>
        )}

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
  onToggle,
}: {
  habit: Habit;
  completed: boolean;
  color: string;
  colors: ReturnType<typeof useColors>;
  isLast: boolean;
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
  gradientHeader: { paddingHorizontal: 20, paddingBottom: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerLeft: { flex: 1 },
  greeting: { fontSize: 14, fontFamily: 'Inter_400Regular' },
  name: { fontSize: 26, fontFamily: 'Inter_700Bold', marginTop: 2 },
  date: { fontSize: 13, fontFamily: 'Inter_400Regular', marginTop: 2 },
  levelBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginLeft: 12,
  },
  levelNum: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  levelLabel: { fontSize: 9, fontFamily: 'Inter_600SemiBold', letterSpacing: 1 },
  actionRow: { flexDirection: 'row', gap: 9, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 2 },
  mascotWrap: { alignItems: 'center', paddingTop: 18, paddingBottom: 2, gap: 8 },
  mascotBadge: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mascotImage: { width: 132, height: 132 },
  mascotCaption: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  mascotSub: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  emergencyButton: { flex: 1, minHeight: 42, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  emergencyText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  searchButton: { minHeight: 42, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  searchText: { fontSize: 12, fontFamily: 'Inter_500Medium' },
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
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, padding: 24 },
  emptyText: { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  goalsWrap: { marginHorizontal: 16, gap: 10 },
  goalCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 16, borderWidth: 1 },
  goalInfo: { flex: 1, gap: 6 },
  goalTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold', lineHeight: 20 },
  goalPct: { fontSize: 11, fontFamily: 'Inter_700Bold' },
  categoryBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  categoryText: { fontSize: 11, fontFamily: 'Inter_500Medium' },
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
