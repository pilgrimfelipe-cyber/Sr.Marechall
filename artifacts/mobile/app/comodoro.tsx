import React, { useEffect, useRef, useState } from 'react';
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
import { LinearGradient } from 'expo-linear-gradient';
import {
  ComodoroStatus,
  Goal,
  useApp,
} from '@/context/AppContext';
import { ProgressRing } from '@/components/ProgressRing';
import { MarechalImage, type MarechalPose } from '@/components/MarechalImage';
import { formatDateBR, formatNumberBR } from '@/utils/locale';

// ─── Gamer Discipline UI ──────────────────────────────────────────────────────
// A paleta nova ainda não está em constants/colors.ts (outro agente está
// colocando os tokens lá), então os valores hex são usados direto aqui.
const GAMER = {
  background: '#0D1021',
  card: '#171B34',
  cardBorder: '#262C52',
  primary: '#6C5CE7',
  primaryForeground: '#FFFFFF',
  foreground: '#EDEEFF',
  mutedForeground: '#9AA3C7',
  muted: '#232849',
  accent: '#00D2FF',
  success: '#10B981',
  warning: '#F5B841',
  destructive: '#FF4757',
};
type GamerColors = typeof GAMER;

const TIMER_PRESETS = [15, 25, 50];

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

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

  // Métricas de disciplina — só dados reais já existentes:
  // - Minutos Foco: minutos recuperados estimados (dias protegidos x estimativa diária)
  // - Bloqueios: dias protegidos registrados
  // - % Disciplina: dias protegidos / dias registrados
  const totalRecordedDays = comodoroEntries.length;
  const disciplinePct = totalRecordedDays > 0
    ? Math.round((stats.protectedDays / totalRecordedDays) * 100)
    : 0;

  // ─── Cronômetro de foco ─────────────────────────────────────────────────
  // Não existia lógica de cronômetro no AppContext nem nesta tela: o
  // cronômetro é só estado local da tela (não grava nada sozinho). O
  // registro do dia continua manual, nos botões de sempre.
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [remainingSeconds, setRemainingSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    if (remainingSeconds <= 0) {
      setTimerRunning(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return;
    }
    const id = setInterval(() => setRemainingSeconds(prev => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(id);
  }, [timerRunning, remainingSeconds]);

  const pickPreset = (minutes: number) => {
    setTimerRunning(false);
    setPresetMinutes(minutes);
    setRemainingSeconds(minutes * 60);
  };

  const toggleTimer = () => {
    if (remainingSeconds <= 0) setRemainingSeconds(presetMinutes * 60);
    setTimerRunning(value => !value);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setRemainingSeconds(presetMinutes * 60);
  };

  const totalSeconds = presetMinutes * 60;
  const timerProgress = totalSeconds > 0 ? (remainingSeconds / totalSeconds) * 100 : 0;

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
          headerStyle: { backgroundColor: GAMER.background },
          headerTitleStyle: { color: GAMER.foreground },
          headerTintColor: GAMER.primary,
        }}
      />
      <ScrollView
        style={[s.root, { backgroundColor: GAMER.background }]}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Herói: Arena de Alta Concentração ─── */}
        <LinearGradient
          colors={['#6C5CE7', '#312E81']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.hero}
        >
          <View style={s.heroTop}>
            <View style={s.heroCopy}>
              <View style={s.arenaBadge}>
                <Ionicons name="flame" size={11} color={GAMER.warning} />
                <Text style={s.arenaBadgeText}>ARENA DE ALTA CONCENTRAÇÃO</Text>
              </View>
              <Text style={s.heroTitle}>Comodoro • Foco Total</Text>
              <Text style={s.heroSub}>Sua arena de foco: ciclos curtos, disciplina longa.</Text>
            </View>
            <MarechalImage pose="novoEscudo" popOut={true} size={118} />
          </View>
          <View style={s.heroStats}>
            <View style={s.heroPrimaryStat}>
              <Text style={s.heroNumber}>{formatNumberBR(stats.currentStreak)}</Text>
              <Text style={s.heroCaption}>dias na sequência atual</Text>
            </View>
            <View style={s.heroDivider} />
            <View style={s.heroSecondaryStat}>
              <Text style={s.totalNumber}>{formatNumberBR(stats.protectedDays)}</Text>
              <Text style={s.heroCaption}>dias protegidos registrados</Text>
            </View>
          </View>
          <Text style={s.disclaimer}>
            Registros feitos por você. Este painel não bloqueia aplicativos ou sites.
          </Text>
        </LinearGradient>

        {/* ─── Cronômetro de foco ─── */}
        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <SectionTitle title="Cronômetro de foco" icon="timer-outline" color={GAMER.accent} />
          <View style={s.timerRing}>
            <ProgressRing size={168} progress={timerProgress} color={GAMER.primary} trackColor={GAMER.muted} strokeWidth={10}>
              <Text style={[s.timerClock, { color: GAMER.foreground }]}>{formatClock(remainingSeconds)}</Text>
              <Text style={[s.timerState, { color: GAMER.mutedForeground }]}>
                {timerRunning ? 'Focando…' : remainingSeconds === 0 ? 'Ciclo completo!' : 'Pronto para focar'}
              </Text>
            </ProgressRing>
          </View>
          <View style={s.presetRow}>
            {TIMER_PRESETS.map(minutes => (
              <TouchableOpacity
                key={minutes}
                accessibilityRole="button"
                accessibilityLabel={`Ciclo de ${minutes} minutos`}
                onPress={() => pickPreset(minutes)}
                style={[
                  s.presetChip,
                  { borderColor: GAMER.cardBorder },
                  presetMinutes === minutes && { backgroundColor: GAMER.primary, borderColor: GAMER.primary },
                ]}
              >
                <Text
                  style={[
                    s.presetText,
                    { color: presetMinutes === minutes ? GAMER.primaryForeground : GAMER.foreground },
                  ]}
                >
                  {minutes}m
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={s.timerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={toggleTimer}
              style={[s.timerPrimary, { backgroundColor: timerRunning ? GAMER.warning : GAMER.primary }]}
            >
              <Ionicons name={timerRunning ? 'pause' : 'play'} size={18} color="#FFFFFF" />
              <Text style={s.timerPrimaryText}>{timerRunning ? 'Pausar' : 'Iniciar Ciclo'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Reiniciar cronômetro"
              onPress={resetTimer}
              style={[s.timerReset, { borderColor: GAMER.cardBorder }]}
            >
              <Ionicons name="refresh" size={20} color={GAMER.mutedForeground} />
            </TouchableOpacity>
          </View>
          <Text style={[s.helper, { color: GAMER.mutedForeground }]}>
            O cronômetro é local: terminar um ciclo não registra o dia sozinho — use “Registrar dia protegido” abaixo.
          </Text>
        </View>

        {/* ─── Métricas de disciplina (dados reais) ─── */}
        <View style={s.focusMetrics}>
          <FocusMetric
            icon="time-outline"
            label="Minutos Foco"
            value={comodoroSettings.minutesPerDayEstimate > 0
              ? formatNumberBR(stats.estimatedMinutesRecovered)
              : '0'}
            caption="tempo recuperado (est.)"
            color={GAMER.accent}
          />
          <FocusMetric
            icon="shield-checkmark-outline"
            label="Bloqueios"
            value={formatNumberBR(stats.protectedDays)}
            caption="dias protegidos"
            color={GAMER.success}
          />
          <FocusMetric
            icon="trophy-outline"
            label="% Disciplina"
            value={`${formatNumberBR(disciplinePct)}%`}
            caption="protegidos / registrados"
            color={GAMER.warning}
          />
        </View>

        {/* Marechal Queque reage ao registro de hoje: triste na recaída,
            continência no dia protegido, reverência quando ainda não
            houve registro hoje. */}
        <View style={[s.marechalBanner, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <MarechalImage
            pose={
              (todayEntry?.status === 'relapse'
                ? 'triste'
                : todayEntry?.status === 'protected'
                  ? 'continencia'
                  : 'reverencia') as MarechalPose
            }
            size={84}
          />
          <View style={s.marechalBannerText}>
            <Text style={[s.marechalBannerTitle, { color: GAMER.foreground }]}>
              {todayEntry?.status === 'relapse'
                ? 'Tudo bem, tropeçar faz parte'
                : todayEntry?.status === 'protected'
                  ? 'Dia protegido!'
                  : 'O Marechal está com você hoje'}
            </Text>
            <Text style={[s.marechalBannerSub, { color: GAMER.mutedForeground }]}>
              {todayEntry?.status === 'relapse'
                ? 'A recaída não apaga sua evolução. Respire, recomece amanhã.'
                : todayEntry?.status === 'protected'
                  ? 'O Marechal bate continência para você. Continue assim.'
                  : 'Registre seu dia com honestidade quando estiver pronto.'}
            </Text>
          </View>
        </View>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <SectionTitle title="Seu objetivo" icon="flag-outline" color={GAMER.primary} />
          <Text style={[s.fieldLabel, { color: GAMER.mutedForeground }]}>
            Qual comportamento deseja reduzir ou evitar?
          </Text>
          <TextInput
            accessibilityLabel="Comportamento que deseja reduzir ou evitar"
            value={comodoroSettings.trackedBehavior}
            onChangeText={trackedBehavior => updateComodoroSettings({ trackedBehavior })}
            placeholder="Escreva um objetivo pessoal"
            placeholderTextColor={GAMER.mutedForeground}
            maxLength={120}
            returnKeyType="done"
            style={[s.input, { color: GAMER.foreground, backgroundColor: GAMER.background, borderColor: GAMER.cardBorder }]}
          />
          <Text style={[s.fieldLabel, { color: GAMER.mutedForeground, marginTop: 14 }]}>
            Estimativa diária de tempo associada a esse comportamento, em minutos
          </Text>
          <TextInput
            accessibilityLabel="Estimativa diária de tempo em minutos"
            value={comodoroSettings.minutesPerDayEstimate ? String(comodoroSettings.minutesPerDayEstimate) : ''}
            onChangeText={value => updateComodoroSettings({
              minutesPerDayEstimate: value.trim() ? Number(value.replace(/\D/g, '')) : 0,
            })}
            placeholder="Opcional"
            placeholderTextColor={GAMER.mutedForeground}
            keyboardType="number-pad"
            maxLength={4}
            returnKeyType="done"
            style={[s.input, { color: GAMER.foreground, backgroundColor: GAMER.background, borderColor: GAMER.cardBorder }]}
          />
          <Text style={[s.helper, { color: GAMER.mutedForeground }]}>
            O tempo recuperado é uma estimativa baseada no valor que você definir, não uma medição do aparelho.
          </Text>
        </View>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <SectionTitle title="Registro de hoje" icon="today-outline" color={GAMER.accent} />
          <Text style={[s.body, { color: GAMER.mutedForeground }]}>
            Marque seu dia com honestidade. Uma recaída não apaga os registros anteriores.
          </Text>
          {todayEntry && (
            <View style={[s.todayStatus, { backgroundColor: GAMER.muted }]}>
              <Ionicons
                name={todayEntry.status === 'protected' ? 'checkmark-circle' : 'refresh-circle'}
                size={18}
                color={todayEntry.status === 'protected' ? GAMER.success : GAMER.warning}
              />
              <Text style={[s.todayStatusText, { color: GAMER.foreground }]}>
                {todayEntry.status === 'protected' ? 'Dia protegido registrado' : 'Recaída registrada'}
              </Text>
            </View>
          )}
          <View style={s.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => saveDay('protected')}
              style={[s.primaryAction, { backgroundColor: GAMER.primary }]}
            >
              <Ionicons name="shield-checkmark-outline" size={18} color={GAMER.primaryForeground} />
              <Text style={[s.primaryActionText, { color: GAMER.primaryForeground }]}>
                {todayEntry?.status === 'protected' ? 'Atualizar dia protegido' : 'Registrar dia protegido'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleRelapse}
              style={[s.secondaryAction, { borderColor: GAMER.cardBorder }]}
            >
              <Ionicons name="refresh-outline" size={18} color={GAMER.mutedForeground} />
              <Text style={[s.secondaryActionText, { color: GAMER.foreground }]}>Registrar recaída</Text>
            </TouchableOpacity>
          </View>
          <Text style={[s.helper, { color: GAMER.mutedForeground }]}>
            Há apenas um registro por dia; corrigir o de hoje não cria uma contagem duplicada.
          </Text>
        </View>

        <Text style={[s.sectionTitle, { color: GAMER.foreground }]}>Tempo e marcos</Text>
        <View style={s.metricsGrid}>
          <MetricCard
            icon="time-outline"
            label="Tempo recuperado (estimado)"
            value={comodoroSettings.minutesPerDayEstimate > 0
              ? formatEstimatedTime(stats.estimatedMinutesRecovered)
              : 'Defina uma estimativa'}
            color={GAMER.accent}
            colors={GAMER}
          />
          <MetricCard
            icon="trophy-outline"
            label="Melhor sequência"
            value={`${formatNumberBR(stats.bestStreak)} dias`}
            color={GAMER.warning}
            colors={GAMER}
          />
          <MetricCard
            icon="calendar-outline"
            label="Dias protegidos nesta semana"
            value={`${formatNumberBR(stats.protectedDaysThisWeek)} de ${weeklyMissionTarget}`}
            color={GAMER.success}
            colors={GAMER}
          />
          <MetricCard
            icon="star-outline"
            label="Nível e XP"
            value={`Nível ${formatNumberBR(getLevel())} · ${formatNumberBR(getTotalXP())} XP`}
            color={GAMER.primary}
            colors={GAMER}
          />
        </View>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <SectionTitle title="Missões" icon="flag-outline" color={GAMER.primary} />
          <MissionRow
            title="Registrar seu dia"
            detail="Faça um registro honesto para acompanhar sua evolução."
            progress={todayEntry ? 1 : 0}
            target={1}
            colors={GAMER}
          />
          <View style={[s.missionDivider, { backgroundColor: GAMER.cardBorder }]} />
          <MissionRow
            title={`Registrar ${weeklyMissionTarget} dias protegidos na semana`}
            detail="Uma meta de acompanhamento, sem punição se não for atingida."
            progress={Math.min(stats.protectedDaysThisWeek, weeklyMissionTarget)}
            target={weeklyMissionTarget}
            colors={GAMER}
          />
        </View>

        <Text style={[s.sectionTitle, { color: GAMER.foreground }]}>Evolução baseada nas suas metas</Text>
        <View style={s.goalGrid}>
          <GoalProgressCard
            title="Intelectual"
            description="Metas acadêmicas"
            goals={academicGoals}
            color={GAMER.primary}
            colors={GAMER}
          />
          <GoalProgressCard
            title="Física"
            description="Metas de saúde"
            goals={healthGoals}
            color={GAMER.accent}
            colors={GAMER}
          />
        </View>
        <Text style={[s.helper, { color: GAMER.mutedForeground, marginTop: 8 }]}>
          Esses indicadores usam suas metas existentes; eles não registram atividades físicas ou estudos separadamente.
        </Text>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder, marginTop: 20 }]}>
          <SectionTitle title="Consistência dos hábitos" icon="bar-chart-outline" color={GAMER.success} />
          {habits.length === 0 ? (
            <Text style={[s.body, { color: GAMER.mutedForeground }]}>
              Crie hábitos para acompanhar a consistência semanal.
            </Text>
          ) : (
            <>
              <View style={s.chart}>
                {weeklyHabitStats.map(day => (
                  <View key={day.date} style={s.chartColumn}>
                    <Text style={[s.chartValue, { color: GAMER.mutedForeground }]}>{day.rate}%</Text>
                    <View style={[s.chartTrack, { backgroundColor: GAMER.muted }]}>
                      <View
                        style={[
                          s.chartBar,
                          {
                            height: `${Math.max(day.rate, 4)}%` as `${number}%`,
                            backgroundColor: GAMER.primary,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[s.chartDate, { color: GAMER.mutedForeground }]}>{formatDateBR(day.date).slice(0, 5)}</Text>
                  </View>
                ))}
              </View>
              <Text style={[s.helper, { color: GAMER.mutedForeground }]}>
                {formatNumberBR(habits.length)} hábitos cadastrados; os valores vêm das conclusões registradas.
              </Text>
            </>
          )}
        </View>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder, marginTop: 20 }]}>
          <SectionTitle title="Conquistas protegidas" icon="ribbon-outline" color={GAMER.warning} />
          <View style={s.achievementRow}>
            {protectedAchievements.map(item => (
              <View
                key={item.id}
                style={[
                  s.achievement,
                  { backgroundColor: item.unlocked ? GAMER.primary + '26' : GAMER.muted },
                ]}
              >
                <Ionicons
                  name={item.icon as any}
                  size={18}
                  color={item.unlocked ? GAMER.primary : GAMER.mutedForeground}
                />
                <Text style={[s.achievementText, { color: item.unlocked ? GAMER.foreground : GAMER.mutedForeground }]}>
                  {item.title}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={[s.card, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder, marginTop: 20 }]}>
          <SectionTitle title="Sessões recentes" icon="time-outline" color={GAMER.primary} />
          {history.length === 0 ? (
            <Text style={[s.body, { color: GAMER.mutedForeground }]}>
              Seus registros aparecerão aqui. Nenhum dia foi presumido ou contado automaticamente.
            </Text>
          ) : history.map((entry, index) => (
            <View key={`${entry.date}-${index}`} style={s.historyRow}>
              <View style={[s.historyIcon, { backgroundColor: entry.status === 'protected' ? GAMER.success + '26' : GAMER.warning + '26' }]}>
                <Ionicons
                  name={entry.status === 'protected' ? 'shield-checkmark' : 'refresh'}
                  size={16}
                  color={entry.status === 'protected' ? GAMER.success : GAMER.warning}
                />
              </View>
              <View style={s.historyCopy}>
                <Text style={[s.historyTitle, { color: GAMER.foreground }]}>
                  {entry.status === 'protected' ? 'Dia protegido' : 'Recaída registrada'}
                </Text>
                <Text style={[s.historyDate, { color: GAMER.mutedForeground }]}>{formatDateBR(entry.date)}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={[s.aiConsent, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
          <View style={s.aiConsentCopy}>
            <Text style={[s.aiConsentTitle, { color: GAMER.foreground }]}>Compartilhar resumo com a IA</Text>
            <Text style={[s.helper, { color: GAMER.mutedForeground }]}>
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
              { backgroundColor: comodoroSettings.shareSummaryWithAI ? GAMER.primary : GAMER.muted },
            ]}
          >
            <View
              style={[
                s.consentThumb,
                { alignSelf: comodoroSettings.shareSummaryWithAI ? 'flex-end' : 'flex-start', backgroundColor: GAMER.primaryForeground },
              ]}
            />
          </TouchableOpacity>
        </View>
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

function FocusMetric({
  icon,
  label,
  value,
  caption,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  caption: string;
  color: string;
}) {
  return (
    <View style={[s.focusMetric, { backgroundColor: GAMER.card, borderColor: GAMER.cardBorder }]}>
      <Ionicons name={icon as any} size={20} color={color} />
      <Text style={[s.focusMetricValue, { color: GAMER.foreground }]}>{value}</Text>
      <Text style={[s.focusMetricLabel, { color: GAMER.mutedForeground }]}>{label}</Text>
      <Text style={[s.focusMetricCaption, { color: GAMER.mutedForeground }]}>{caption}</Text>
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
  colors: GamerColors;
}) {
  return (
    <View style={[s.metricCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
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
  colors: GamerColors;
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
  colors: GamerColors;
}) {
  const progress = averageProgress(goals);
  return (
    <View style={[s.goalCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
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
  content: { padding: 16, paddingBottom: 110 },
  hero: { borderRadius: 20, padding: 18, marginTop: 48, marginBottom: 14 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroCopy: { flex: 1, gap: 8 },
  arenaBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#00000033', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  arenaBadgeText: { fontSize: 9, fontFamily: 'Inter_700Bold', letterSpacing: 1.1, color: '#F5B841' },
  heroTitle: { fontSize: 21, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  heroSub: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17, color: '#D9DBFF' },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: 18, marginBottom: 12 },
  heroPrimaryStat: { flex: 1.2 },
  heroSecondaryStat: { flex: 1 },
  heroNumber: { fontSize: 42, fontFamily: 'Inter_700Bold', lineHeight: 48, color: '#FFFFFF' },
  totalNumber: { fontSize: 26, fontFamily: 'Inter_700Bold', lineHeight: 32, color: '#FFFFFF' },
  heroCaption: { fontSize: 12, fontFamily: 'Inter_500Medium', color: '#D9DBFF' },
  heroDivider: { width: 1, height: 42, marginHorizontal: 16, backgroundColor: '#FFFFFF33' },
  disclaimer: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 16, color: '#D9DBFF' },
  timerRing: { alignItems: 'center', marginTop: 6, marginBottom: 14 },
  timerClock: { fontSize: 34, fontFamily: 'Inter_700Bold' },
  timerState: { fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 2 },
  presetRow: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginBottom: 14 },
  presetChip: { minWidth: 64, borderWidth: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  presetText: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  timerActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  timerPrimary: { flex: 1, minHeight: 50, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  timerPrimaryText: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  timerReset: { width: 50, height: 50, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  focusMetrics: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  focusMetric: { flex: 1, minHeight: 112, borderRadius: 16, borderWidth: 1, padding: 12, alignItems: 'center', justifyContent: 'center', gap: 4 },
  focusMetricValue: { fontSize: 20, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  focusMetricLabel: { fontSize: 11, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  focusMetricCaption: { fontSize: 9, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 12 },
  marechalBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 14 },
  marechalBannerText: { flex: 1, gap: 4 },
  marechalBannerTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  marechalBannerSub: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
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
});
