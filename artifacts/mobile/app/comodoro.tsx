import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import {
  ComodoroStatus,
  Goal,
  useApp,
} from '@/context/AppContext';
import { ProgressRing } from '@/components/ProgressRing';
import { formatDateBR, formatNumberBR } from '@/utils/locale';

function averageProgress(goals: Goal[]): number {
  if (goals.length === 0) return 0;
  return Math.round(goals.reduce((total, goal) => total + goal.progress, 0) / goals.length);
}

function formatEstimatedTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours > 0 && remainingMinutes > 0) {
    return `${formatNumberBR(hours)} h ${formatNumberBR(remainingMinutes)} min`;
  }
  if (hours > 0) return `${formatNumberBR(hours)} h`;
  return `${formatNumberBR(remainingMinutes)} min`;
}

export default function ComodoroScreen() {
  const colors = useColors();
  const {
    habits,
    goals,
    comodoroSettings,
    comodoroEntries,
    getTodayString,
    getComodoroStats,
    getWeeklyHabitStats,
    getAchievements,
    getLevel,
    getTotalXP,
    updateComodoroSettings,
    recordComodoroDay,
  } = useApp();

  const today = getTodayString();
  const todayEntry = comodoroEntries.find(entry => entry.date === today);
  const stats = getComodoroStats();
  const weeklyHabitStats = getWeeklyHabitStats();
  const academicGoals = goals.filter(goal => goal.category === 'academic');
  const healthGoals = goals.filter(goal => goal.category === 'health');
  const protectedAchievements = getAchievements().filter(item => item.id.startsWith('protected_'));
  const history = comodoroEntries.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const weeklyMissionTarget = 5;

  const requireBehavior = () => {
    if (comodoroSettings.trackedBehavior.trim()) return true;
    Alert.alert(
      'Defina seu objetivo',
      'Escreva primeiro qual comportamento deseja reduzir ou evitar. O registro é manual e privado neste aparelho.',
    );
    return false;
  };

  const saveDay = (status: ComodoroStatus) => {
    if (!requireBehavior()) return;
    recordComodoroDay(status);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleRelapse = () => {
    if (!requireBehavior()) return;
    Alert.alert(
      'Registrar uma recaída',
      'O registro de hoje reinicia a sequência atual, mas mantém os dias anteriores no histórico. Isso não apaga sua evolução.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Registrar', onPress: () => saveDay('relapse') },
      ],
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Sistema Comodoro',
          headerBackTitle: 'Voltar',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { color: colors.foreground },
          headerTintColor: colors.primary,
        }}
      />
      <ScrollView
        style={[s.root, { backgroundColor: colors.background }]}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[s.hero, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.heroHeader}>
            <View style={[s.heroIcon, { backgroundColor: colors.primary + '20' }]}>
              <Ionicons name="shield-checkmark" size={22} color={colors.primary} />
            </View>
            <View style={s.heroHeading}>
              <Text style={[s.eyebrow, { color: colors.primary }]}>SUA EVOLUÇÃO</Text>
              <Text style={[s.heroTitle, { color: colors.foreground }]}>Dias Protegidos</Text>
            </View>
          </View>
          <View style={s.heroStats}>
            <View style={s.heroPrimaryStat}>
              <Text style={[s.heroNumber, { color: colors.foreground }]}>{formatNumberBR(stats.currentStreak)}</Text>
              <Text style={[s.heroCaption, { color: colors.mutedForeground }]}>dias na sequência atual</Text>
            </View>
            <View style={[s.heroDivider, { backgroundColor: colors.border }]} />
            <View style={s.heroSecondaryStat}>
              <Text style={[s.totalNumber, { color: colors.foreground }]}>{formatNumberBR(stats.protectedDays)}</Text>
              <Text style={[s.heroCaption, { color: colors.mutedForeground }]}>dias protegidos registrados</Text>
            </View>
          </View>
          <Text style={[s.disclaimer, { color: colors.mutedForeground }]}>
            Registros feitos por você. Este painel não bloqueia aplicativos ou sites.
          </Text>
        </View>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <SectionTitle title="Seu objetivo" icon="flag-outline" color={colors.primary} />
          <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>
            Qual comportamento deseja reduzir ou evitar?
          </Text>
          <TextInput
            accessibilityLabel="Comportamento que deseja reduzir ou evitar"
            value={comodoroSettings.trackedBehavior}
            onChangeText={trackedBehavior => updateComodoroSettings({ trackedBehavior })}
            placeholder="Escreva um objetivo pessoal"
            placeholderTextColor={colors.mutedForeground}
            maxLength={120}
            returnKeyType="done"
            style={[s.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
          />
          <Text style={[s.fieldLabel, { color: colors.mutedForeground, marginTop: 14 }]}>
            Estimativa diária de tempo associada a esse comportamento, em minutos
          </Text>
          <TextInput
            accessibilityLabel="Estimativa diária de tempo em minutos"
            value={comodoroSettings.minutesPerDayEstimate ? String(comodoroSettings.minutesPerDayEstimate) : ''}
            onChangeText={value => updateComodoroSettings({
              minutesPerDayEstimate: value.trim() ? Number(value.replace(/\D/g, '')) : 0,
            })}
            placeholder="Opcional"
            placeholderTextColor={colors.mutedForeground}
            keyboardType="number-pad"
            maxLength={4}
            returnKeyType="done"
            style={[s.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
          />
          <Text style={[s.helper, { color: colors.mutedForeground }]}>
            O tempo recuperado é uma estimativa baseada no valor que você definir, não uma medição do aparelho.
          </Text>
        </View>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <SectionTitle title="Registro de hoje" icon="today-outline" color={colors.accent} />
          <Text style={[s.body, { color: colors.mutedForeground }]}>
            Marque seu dia com honestidade. Uma recaída não apaga os registros anteriores.
          </Text>
          {todayEntry && (
            <View style={[s.todayStatus, { backgroundColor: colors.muted }]}>
              <Ionicons
                name={todayEntry.status === 'protected' ? 'checkmark-circle' : 'refresh-circle'}
                size={18}
                color={todayEntry.status === 'protected' ? colors.success : colors.warning}
              />
              <Text style={[s.todayStatusText, { color: colors.foreground }]}>
                {todayEntry.status === 'protected' ? 'Dia protegido registrado' : 'Recaída registrada'}
              </Text>
            </View>
          )}
          <View style={s.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => saveDay('protected')}
              style={[s.primaryAction, { backgroundColor: colors.primary }]}
            >
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primaryForeground} />
              <Text style={[s.primaryActionText, { color: colors.primaryForeground }]}>
                {todayEntry?.status === 'protected' ? 'Atualizar dia protegido' : 'Registrar dia protegido'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleRelapse}
              style={[s.secondaryAction, { borderColor: colors.border }]}
            >
              <Ionicons name="refresh-outline" size={18} color={colors.mutedForeground} />
              <Text style={[s.secondaryActionText, { color: colors.foreground }]}>Registrar recaída</Text>
            </TouchableOpacity>
          </View>
          <Text style={[s.helper, { color: colors.mutedForeground }]}>
            Há apenas um registro por dia; corrigir o de hoje não cria uma contagem duplicada.
          </Text>
        </View>

        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Tempo e marcos</Text>
        <View style={s.metricsGrid}>
          <MetricCard
            icon="time-outline"
            label="Tempo recuperado (estimado)"
            value={comodoroSettings.minutesPerDayEstimate > 0
              ? formatEstimatedTime(stats.estimatedMinutesRecovered)
              : 'Defina uma estimativa'}
            color={colors.accent}
            colors={colors}
          />
          <MetricCard
            icon="trophy-outline"
            label="Melhor sequência"
            value={`${formatNumberBR(stats.bestStreak)} dias`}
            color={colors.warning}
            colors={colors}
          />
          <MetricCard
            icon="calendar-outline"
            label="Dias protegidos nesta semana"
            value={`${formatNumberBR(stats.protectedDaysThisWeek)} de ${weeklyMissionTarget}`}
            color={colors.success}
            colors={colors}
          />
          <MetricCard
            icon="star-outline"
            label="Nível e XP"
            value={`Nível ${formatNumberBR(getLevel())} · ${formatNumberBR(getTotalXP())} XP`}
            color={colors.primary}
            colors={colors}
          />
        </View>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <SectionTitle title="Missões" icon="flag-outline" color={colors.primary} />
          <MissionRow
            title="Registrar seu dia"
            detail="Faça um registro honesto para acompanhar sua evolução."
            progress={todayEntry ? 1 : 0}
            target={1}
            colors={colors}
          />
          <View style={[s.missionDivider, { backgroundColor: colors.border }]} />
          <MissionRow
            title={`Registrar ${weeklyMissionTarget} dias protegidos na semana`}
            detail="Uma meta de acompanhamento, sem punição se não for atingida."
            progress={Math.min(stats.protectedDaysThisWeek, weeklyMissionTarget)}
            target={weeklyMissionTarget}
            colors={colors}
          />
        </View>

        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Evolução baseada nas suas metas</Text>
        <View style={s.goalGrid}>
          <GoalProgressCard
            title="Intelectual"
            description="Metas acadêmicas"
            goals={academicGoals}
            color={colors.primary}
            colors={colors}
          />
          <GoalProgressCard
            title="Física"
            description="Metas de saúde"
            goals={healthGoals}
            color={colors.accent}
            colors={colors}
          />
        </View>
        <Text style={[s.helper, { color: colors.mutedForeground, marginTop: 8 }]}>
          Esses indicadores usam suas metas existentes; eles não registram atividades físicas ou estudos separadamente.
        </Text>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 20 }]}>
          <SectionTitle title="Consistência dos hábitos" icon="bar-chart-outline" color={colors.success} />
          {habits.length === 0 ? (
            <Text style={[s.body, { color: colors.mutedForeground }]}>
              Crie hábitos para acompanhar a consistência semanal.
            </Text>
          ) : (
            <>
              <View style={s.chart}>
                {weeklyHabitStats.map(day => (
                  <View key={day.date} style={s.chartColumn}>
                    <Text style={[s.chartValue, { color: colors.mutedForeground }]}>{day.rate}%</Text>
                    <View style={[s.chartTrack, { backgroundColor: colors.muted }]}>
                      <View
                        style={[
                          s.chartBar,
                          {
                            height: `${Math.max(day.rate, 4)}%` as `${number}%`,
                            backgroundColor: colors.primary,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[s.chartDate, { color: colors.mutedForeground }]}>{formatDateBR(day.date).slice(0, 5)}</Text>
                  </View>
                ))}
              </View>
              <Text style={[s.helper, { color: colors.mutedForeground }]}>
                {formatNumberBR(habits.length)} hábitos cadastrados; os valores vêm das conclusões registradas.
              </Text>
            </>
          )}
        </View>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 20 }]}>
          <SectionTitle title="Conquistas protegidas" icon="ribbon-outline" color={colors.warning} />
          <View style={s.achievementRow}>
            {protectedAchievements.map(item => (
              <View
                key={item.id}
                style={[
                  s.achievement,
                  { backgroundColor: item.unlocked ? colors.primary + '20' : colors.muted },
                ]}
              >
                <Ionicons
                  name={item.icon as any}
                  size={18}
                  color={item.unlocked ? colors.primary : colors.mutedForeground}
                />
                <Text style={[s.achievementText, { color: item.unlocked ? colors.foreground : colors.mutedForeground }]}>
                  {item.title}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 20 }]}>
          <SectionTitle title="Histórico" icon="time-outline" color={colors.primary} />
          {history.length === 0 ? (
            <Text style={[s.body, { color: colors.mutedForeground }]}>
              Seus registros aparecerão aqui. Nenhum dia foi presumido ou contado automaticamente.
            </Text>
          ) : history.map((entry, index) => (
            <View key={`${entry.date}-${index}`} style={s.historyRow}>
              <View style={[s.historyIcon, { backgroundColor: entry.status === 'protected' ? colors.success + '20' : colors.warning + '20' }]}>
                <Ionicons
                  name={entry.status === 'protected' ? 'shield-checkmark' : 'refresh'}
                  size={16}
                  color={entry.status === 'protected' ? colors.success : colors.warning}
                />
              </View>
              <View style={s.historyCopy}>
                <Text style={[s.historyTitle, { color: colors.foreground }]}>
                  {entry.status === 'protected' ? 'Dia protegido' : 'Recaída registrada'}
                </Text>
                <Text style={[s.historyDate, { color: colors.mutedForeground }]}>{formatDateBR(entry.date)}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={[s.aiConsent, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.aiConsentCopy}>
            <Text style={[s.aiConsentTitle, { color: colors.foreground }]}>Compartilhar resumo com a IA</Text>
            <Text style={[s.helper, { color: colors.mutedForeground }]}>
              Se ativado, o objetivo e o resumo do Comodoro serão enviados à IA nas conversas para personalizar respostas.
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="switch"
            accessibilityState={{ checked: comodoroSettings.shareSummaryWithAI }}
            accessibilityLabel="Permitir que a IA use o resumo do Sistema Comodoro"
            onPress={() => updateComodoroSettings({ shareSummaryWithAI: !comodoroSettings.shareSummaryWithAI })}
            style={[
              s.consentSwitch,
              { backgroundColor: comodoroSettings.shareSummaryWithAI ? colors.primary : colors.muted },
            ]}
          >
            <View
              style={[
                s.consentThumb,
                { alignSelf: comodoroSettings.shareSummaryWithAI ? 'flex-end' : 'flex-start', backgroundColor: colors.primaryForeground },
              ]}
            />
          </TouchableOpacity>
        </View>

        <View style={s.footerSpace} />
      </ScrollView>
    </>
  );
}

function SectionTitle({ title, icon, color }: { title: string; icon: string; color: string }) {
  return (
    <View style={s.sectionHeader}>
      <Ionicons name={icon as any} size={18} color={color} />
      <Text style={[s.sectionCardTitle, { color }]}>{title}</Text>
    </View>
  );
}

function MetricCard({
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
    <View style={[s.metricCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Ionicons name={icon as any} size={20} color={color} />
      <Text style={[s.metricValue, { color: colors.foreground }]}>{value}</Text>
      <Text style={[s.metricLabel, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

function MissionRow({
  title,
  detail,
  progress,
  target,
  colors,
}: {
  title: string;
  detail: string;
  progress: number;
  target: number;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={s.mission}>
      <View style={s.missionText}>
        <Text style={[s.missionTitle, { color: colors.foreground }]}>{title}</Text>
        <Text style={[s.helper, { color: colors.mutedForeground }]}>{detail}</Text>
      </View>
      <Text style={[s.missionProgress, { color: colors.primary }]}>{progress}/{target}</Text>
    </View>
  );
}

function GoalProgressCard({
  title,
  description,
  goals,
  color,
  colors,
}: {
  title: string;
  description: string;
  goals: Goal[];
  color: string;
  colors: ReturnType<typeof useColors>;
}) {
  const progress = averageProgress(goals);
  return (
    <View style={[s.goalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <ProgressRing size={70} progress={progress} color={color} trackColor={colors.muted} strokeWidth={6}>
        <Text style={[s.ringText, { color: colors.foreground }]}>{progress}%</Text>
      </ProgressRing>
      <Text style={[s.goalTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[s.goalDescription, { color: colors.mutedForeground }]}>{description}</Text>
      <Text style={[s.goalCount, { color: colors.mutedForeground }]}>
        {goals.length ? `${goals.length} ${goals.length === 1 ? 'meta' : 'metas'}` : 'Sem metas'}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, paddingBottom: 30 },
  hero: { borderRadius: 20, borderWidth: 1, padding: 18, marginBottom: 14 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  heroHeading: { flex: 1 },
  eyebrow: { fontSize: 10, fontFamily: 'Inter_700Bold', letterSpacing: 1.2, marginBottom: 3 },
  heroTitle: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: 20, marginBottom: 15 },
  heroPrimaryStat: { flex: 1.2 },
  heroSecondaryStat: { flex: 1 },
  heroNumber: { fontSize: 42, fontFamily: 'Inter_700Bold', lineHeight: 48 },
  totalNumber: { fontSize: 26, fontFamily: 'Inter_700Bold', lineHeight: 32 },
  heroCaption: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  heroDivider: { width: 1, height: 42, marginHorizontal: 16 },
  disclaimer: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 16 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, marginBottom: 14 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionCardTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  fieldLabel: { fontSize: 12, fontFamily: 'Inter_500Medium', lineHeight: 17, marginBottom: 7 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 14, fontFamily: 'Inter_400Regular' },
  helper: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 16, marginTop: 7 },
  body: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  todayStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 11, marginTop: 12 },
  todayStatusText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  actions: { gap: 9, marginTop: 14 },
  primaryAction: { minHeight: 46, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  primaryActionText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  secondaryAction: { minHeight: 44, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  secondaryActionText: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  sectionTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', marginTop: 8, marginBottom: 10 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  metricCard: { width: '48%', minHeight: 108, borderRadius: 16, borderWidth: 1, padding: 12, alignItems: 'center', justifyContent: 'center', gap: 5 },
  metricValue: { fontSize: 18, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  metricLabel: { fontSize: 10, fontFamily: 'Inter_500Medium', textAlign: 'center', lineHeight: 14 },
  mission: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  missionText: { flex: 1 },
  missionTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  missionProgress: { fontSize: 13, fontFamily: 'Inter_700Bold' },
  missionDivider: { height: StyleSheet.hairlineWidth, marginVertical: 5 },
  goalGrid: { flexDirection: 'row', gap: 10 },
  goalCard: { flex: 1, minHeight: 170, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  ringText: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  goalTitle: { fontSize: 14, fontFamily: 'Inter_700Bold', marginTop: 8 },
  goalDescription: { fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: 2, textAlign: 'center' },
  goalCount: { fontSize: 10, fontFamily: 'Inter_500Medium', marginTop: 5 },
  chart: { minHeight: 118, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6, marginTop: 6 },
  chartColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  chartValue: { fontSize: 9, fontFamily: 'Inter_500Medium' },
  chartTrack: { width: '100%', height: 72, borderRadius: 7, justifyContent: 'flex-end', overflow: 'hidden' },
  chartBar: { width: '100%', borderRadius: 7 },
  chartDate: { fontSize: 9, fontFamily: 'Inter_400Regular' },
  achievementRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  achievement: { minHeight: 35, borderRadius: 10, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 6 },
  achievementText: { fontSize: 10, fontFamily: 'Inter_500Medium' },
  historyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9 },
  historyIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  historyCopy: { flex: 1 },
  historyTitle: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  historyDate: { fontSize: 10, fontFamily: 'Inter_400Regular', marginTop: 2 },
  aiConsent: { borderRadius: 16, borderWidth: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  aiConsentCopy: { flex: 1 },
  aiConsentTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  consentSwitch: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  consentThumb: { width: 20, height: 20, borderRadius: 10 },
  footerSpace: { height: 28 },
});
