import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { MarechalImage, type MarechalPose } from '@/components/MarechalImage';
import { useApp } from '@/context/AppContext';
import { formatNumberBR, shiftDateKey, toLocalDateKey } from '@/utils/locale';
import { useListPersonalRecords } from '@workspace/api-client-react';

type Period = 'hoje' | 'semana' | 'mes' | 'ano';

const MOOD_LABELS: Record<string, string> = {
  amazing: 'Ótimo', good: 'Bem', okay: 'Ok', bad: 'Mal', terrible: 'Péssimo',
};

const WEEKDAY_LABELS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const CHART_MAX_HEIGHT = 72;

function datesInPeriod(period: Period): string[] {
  const today = toLocalDateKey();
  const dates: string[] = [];
  let days = period === 'hoje' ? 1 : period === 'semana' ? 7 : period === 'mes' ? 30 : 365;
  for (let i = 0; i < days; i++) {
    dates.push(shiftDateKey(today, -i));
  }
  return dates;
}

function weekdayShort(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return WEEKDAY_LABELS[new Date(year, month - 1, day).getDay()];
}

/**
 * Progresso numérico da próxima conquista, quando ela tem uma meta contável
 * (sequência de hábitos, dias protegidos, entradas no diário ou nível).
 * Conquistas de "primeira vez" não têm progresso parcial e retornam null.
 */
function achievementProgress(
  defId: string,
  ctx: { maxStreak: number; protectedDays: number; journalCount: number; level: number },
): { current: number; target: number } | null {
  const streakMatch = defId.match(/^streak_(\d+)$/);
  if (streakMatch) {
    const target = Number(streakMatch[1]);
    return { current: Math.min(ctx.maxStreak, target), target };
  }
  const protectedMatch = defId.match(/^protected_(\d+)$/);
  if (protectedMatch) {
    const target = Number(protectedMatch[1]);
    return { current: Math.min(ctx.protectedDays, target), target };
  }
  if (defId === 'journal_7') return { current: Math.min(ctx.journalCount, 7), target: 7 };
  if (defId === 'level_5') return { current: Math.min(ctx.level, 5), target: 5 };
  return null;
}

export default function ReportsScreen() {
  const colors = useColors();
  const router = useRouter();
  const recordsQuery = useListPersonalRecords();
  const records = recordsQuery.data?.records ?? [];
  const {
    habits,
    goals,
    journalEntries,
    getLevel,
    habitEvidence,
    comodoroEntries,
    comodoroSettings,
    getWeeklyHabitStats,
    getAchievements,
    getComodoroStats,
  } = useApp();
  const [period, setPeriod] = useState<Period>('semana');

  const successColor = colors.success;
  const warningColor = colors.warning;

  const stats = useMemo(() => {
    const dates = datesInPeriod(period);
    const totalSlots = habits.length * dates.length;
    const completed = habits.reduce((acc, h) => acc + h.completedDates.filter(d => dates.includes(d)).length, 0);
    const rate = totalSlots > 0 ? Math.round((completed / totalSlots) * 100) : 0;

    const perfectDays = dates.filter(date => habits.length > 0 && habits.every(h => h.completedDates.includes(date))).length;

    const moodCounts: Record<string, number> = {};
    journalEntries.filter(e => dates.includes(e.date)).forEach(e => { moodCounts[e.mood] = (moodCounts[e.mood] ?? 0) + 1; });
    const dominantMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

    const goalsProgressed = goals.filter(g => !g.completed && g.progress > 0).length;
    const goalsDone = goals.filter(g => g.completed).length;
    const maxStreak = Math.max(...habits.map(h => h.streak), 0);
    const evidenceCount = habitEvidence.filter(e => dates.includes(e.date)).length;
    const journalCount = journalEntries.filter(e => dates.includes(e.date)).length;
    const protectedDays = comodoroEntries.filter(
      entry => entry.status === 'protected' && dates.includes(entry.date),
    ).length;
    const estimatedMinutesRecovered = protectedDays * comodoroSettings.minutesPerDayEstimate;
    const periodRecords = records.filter((record) => {
      const date = record.date ?? record.createdAt.slice(0, 10);
      return dates.includes(date);
    });
    const studyCount = periodRecords.filter((record) => record.kind === 'study').length;
    const healthCount = periodRecords.filter((record) => record.kind === 'health').length;
    const tasks = periodRecords.filter((record) => record.kind === 'task' && record.status !== 'cancelled');
    const tasksDone = tasks.filter((record) => record.status === 'done').length;

    return {
      rate,
      completed,
      totalSlots,
      perfectDays,
      dominantMood,
      goalsProgressed,
      goalsDone,
      maxStreak,
      evidenceCount,
      journalCount,
      protectedDays,
      estimatedMinutesRecovered,
      studyCount,
      healthCount,
      tasksCount: tasks.length,
      tasksDone,
    };
  }, [period, habits, goals, journalEntries, habitEvidence, comodoroEntries, comodoroSettings.minutesPerDayEstimate, records]);

  // ── Resumo visual da semana (dados reais do contexto, sem números inventados) ──
  const weeklyStats = useMemo(() => getWeeklyHabitStats(), [getWeeklyHabitStats]);
  const weeklyAverage = weeklyStats.length > 0
    ? Math.round(weeklyStats.reduce((acc, day) => acc + day.rate, 0) / weeklyStats.length)
    : 0;
  const todayKey = toLocalDateKey();

  const achievements = useMemo(() => getAchievements(), [getAchievements]);
  const nextAchievement = achievements.find(a => !a.unlocked) ?? null;
  const nextAchievementProgress = nextAchievement
    ? achievementProgress(nextAchievement.id, {
        maxStreak: stats.maxStreak,
        protectedDays: getComodoroStats().protectedDays,
        journalCount: journalEntries.length,
        level: getLevel(),
      })
    : null;

  const allEmpty =
    habits.length === 0 &&
    goals.length === 0 &&
    journalEntries.length === 0 &&
    comodoroEntries.length === 0 &&
    records.length === 0;

  // ── Ações de início (levam para a tela certa; hábito/meta abre o modal direto) ──
  const goAddHabit = () => router.push('/(tabs)/habits?add=habit' as any);
  const goAddGoal = () => router.push('/(tabs)/habits?add=goal' as any);
  const goJournal = () => router.push('/(tabs)/journal' as any);
  const goComodoro = () => router.push('/comodoro' as any);
  const goOrganizer = () => router.push('/organizer' as any);

  const PERIODS: { key: Period; label: string }[] = [
    { key: 'hoje', label: 'Hoje' }, { key: 'semana', label: 'Semana' },
    { key: 'mes', label: 'Mês' }, { key: 'ano', label: 'Ano' },
  ];

  return (
    <>
      <Stack.Screen options={{ title: 'Relatórios', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <ScrollView style={[s.root, { backgroundColor: colors.background }]} contentContainerStyle={s.content}>
        {/* Marechal Queque acompanha seus relatórios: dá joia quando há
            sequência ativa, sorri quando está tudo vazio, reverência no
            restante. */}
        <View style={[s.marechalBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <MarechalImage
            pose={(stats.maxStreak > 0 ? 'joia' : allEmpty ? 'sorrindo' : 'reverencia') as MarechalPose}
            size={76}
          />
          <View style={s.marechalBannerText}>
            <Text style={[s.marechalBannerTitle, { color: colors.foreground }]}>
              {stats.maxStreak > 0
                ? `Sua sequência é de ${stats.maxStreak} ${stats.maxStreak === 1 ? 'dia' : 'dias'}!`
                : allEmpty
                  ? 'Vamos começar sua história?'
                  : 'Sua evolução, em um só lugar'}
            </Text>
            <Text style={[s.marechalBannerSub, { color: colors.mutedForeground }]}>
              {stats.maxStreak > 0
                ? 'O Marechal dá joia para a sua constância. Continue assim.'
                : allEmpty
                  ? 'O Marechal está pronto para acompanhar seus primeiros passos.'
                  : 'O Marechal acompanha cada dia protegido e cada hábito concluído.'}
            </Text>
          </View>
        </View>

        {/* Tudo em zero: o que falta para começar */}
        {allEmpty && (
          <View style={[s.heroCard, { backgroundColor: colors.card, borderColor: colors.primary + '60' }]}>
            <Ionicons name="rocket-outline" size={30} color={colors.primary} />
            <Text style={[s.heroTitle, { color: colors.foreground }]}>Seus relatórios ainda estão vazios</Text>
            <Text style={[s.heroDesc, { color: colors.mutedForeground }]}>
              Falta pouco para começar: adicione seu primeiro hábito e complete hoje para ver seu gráfico, sua sequência e suas conquistas aqui.
            </Text>
            <TouchableOpacity style={[s.actionButton, { backgroundColor: colors.primary }]} onPress={goAddHabit}>
              <Text style={[s.actionButtonText, { color: colors.primaryForeground }]}>Adicionar meu primeiro hábito</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.actionButton, { backgroundColor: colors.muted }]} onPress={goAddGoal}>
              <Text style={[s.actionButtonText, { color: colors.foreground }]}>Criar minha primeira meta</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Resumo visual no topo */}
        <Text style={[s.section, { color: colors.foreground }]}>Resumo da semana</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.summaryTitle, { color: colors.foreground }]}>Hábitos concluídos por dia</Text>
          {habits.length === 0 ? (
            <View style={s.chartEmpty}>
              <Text style={[s.chartEmptyText, { color: colors.mutedForeground }]}>
                Sem hábitos ainda — seu gráfico semanal aparece aqui quando você começar.
              </Text>
              <TouchableOpacity style={[s.actionButton, { backgroundColor: colors.primary }]} onPress={goAddHabit}>
                <Text style={[s.actionButtonText, { color: colors.primaryForeground }]}>Adicionar meu primeiro hábito</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={s.chart}>
                {weeklyStats.map(day => {
                  const isToday = day.date === todayKey;
                  const barHeight = Math.max(4, Math.round((day.rate / 100) * CHART_MAX_HEIGHT));
                  return (
                    <View key={day.date} style={s.chartColumn}>
                      <Text style={[s.chartValue, { color: isToday ? colors.primary : colors.mutedForeground }]}>
                        {day.rate}%
                      </Text>
                      <View style={[s.chartBar, { height: barHeight, backgroundColor: isToday ? colors.primary : colors.accent + '73' }]} />
                      <Text style={[s.chartDay, { color: isToday ? colors.primary : colors.mutedForeground, fontFamily: isToday ? 'Inter_700Bold' : 'Inter_500Medium' }]}>
                        {weekdayShort(day.date)}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <Text style={[s.summaryCaption, { color: colors.mutedForeground }]}>
                Média da semana: {weeklyAverage}% dos hábitos concluídos
              </Text>
            </>
          )}

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <View style={s.summaryRow}>
            <Ionicons name="flame" size={24} color={colors.primary} />
            <View style={s.summaryRowText}>
              <Text style={[s.summaryRowLabel, { color: colors.mutedForeground }]}>Sequência atual</Text>
              <Text style={[s.summaryRowValue, { color: colors.foreground }]}>
                {stats.maxStreak > 0 ? `${stats.maxStreak} ${stats.maxStreak === 1 ? 'dia' : 'dias'} seguidos` : 'Nenhuma sequência ativa'}
              </Text>
              <Text style={[s.summaryRowHint, { color: colors.mutedForeground }]}>
                {stats.maxStreak > 0
                  ? 'Sua maior sequência de hábitos no momento.'
                  : 'Complete um hábito hoje para começar sua sequência.'}
              </Text>
            </View>
          </View>

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <View style={s.summaryRow}>
            <Ionicons name="trophy" size={24} color={warningColor} />
            <View style={s.summaryRowText}>
              <Text style={[s.summaryRowLabel, { color: colors.mutedForeground }]}>Próxima conquista</Text>
              {nextAchievement ? (
                <>
                  <Text style={[s.summaryRowValue, { color: colors.foreground }]}>{nextAchievement.title}</Text>
                  <Text style={[s.summaryRowHint, { color: colors.mutedForeground }]}>{nextAchievement.description}</Text>
                  {nextAchievementProgress && (
                    <>
                      <View style={[s.progressBarTrack, { backgroundColor: colors.muted, marginTop: 8 }]}>
                        <View
                          style={[s.progressBarFill, { backgroundColor: colors.accent, width: `${Math.round((nextAchievementProgress.current / nextAchievementProgress.target) * 100)}%` as any }]}
                        />
                      </View>
                      <Text style={[s.summaryRowHint, { color: colors.mutedForeground }]}>
                        {nextAchievementProgress.current} de {nextAchievementProgress.target}
                      </Text>
                    </>
                  )}
                </>
              ) : (
                <Text style={[s.summaryRowValue, { color: colors.foreground }]}>Todas as conquistas desbloqueadas!</Text>
              )}
            </View>
          </View>
        </View>

        {/* Seletor de período (vale para as categorias abaixo) */}
        <View style={[s.segmented, { backgroundColor: colors.muted }]}>
          {PERIODS.map(p => (
            <TouchableOpacity key={p.key} style={[s.seg, period === p.key && { backgroundColor: colors.primary }]} onPress={() => setPeriod(p.key)}>
              <Text style={[s.segText, { color: period === p.key ? colors.primaryForeground : colors.mutedForeground }]}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Hábitos */}
        <Text style={[s.section, { color: colors.foreground }]}>Hábitos</Text>
        {habits.length === 0 ? (
          <EmptyActionCard
            icon="checkmark-circle-outline"
            title="Nenhum hábito ainda"
            description="Crie seu primeiro hábito para acompanhar conclusões, sequência e dias perfeitos."
            actions={[{ label: 'Adicionar meu primeiro hábito', variant: 'primary', onPress: goAddHabit }]}
            colors={colors}
          />
        ) : (
          <View style={s.grid}>
            <MetricCard icon="checkmark-circle" label="Taxa de Conclusão" value={`${stats.rate}%`} color={successColor} colors={colors} />
            <MetricCard icon="sunny" label="Dias Perfeitos" value={String(stats.perfectDays)} color={warningColor} colors={colors} />
            <MetricCard icon="flame" label="Maior Sequência" value={`${stats.maxStreak}d`} color={colors.primary} colors={colors} />
            <MetricCard icon="camera" label="Evidências" value={String(stats.evidenceCount)} color={colors.accent} colors={colors} />
          </View>
        )}

        {/* Metas e Diário */}
        <Text style={[s.section, { color: colors.foreground }]}>Metas e Diário</Text>
        {goals.length === 0 && journalEntries.length === 0 ? (
          <EmptyActionCard
            icon="flag-outline"
            title="Nenhuma meta ou entrada no diário"
            description="Defina uma meta para acompanhar seu progresso ou escreva como foi seu dia."
            actions={[
              { label: 'Criar minha primeira meta', variant: 'primary', onPress: goAddGoal },
              { label: 'Escrever no diário', variant: 'ghost', onPress: goJournal },
            ]}
            colors={colors}
          />
        ) : (
          <>
            <View style={s.grid}>
              {goals.length > 0 && (
                <>
                  <MetricCard icon="flag" label="Metas Concluídas" value={String(stats.goalsDone)} color={colors.primary} colors={colors} />
                  <MetricCard icon="trending-up" label="Metas em Progresso" value={String(stats.goalsProgressed)} color={successColor} colors={colors} />
                </>
              )}
              {journalEntries.length > 0 && (
                <MetricCard icon="book" label="Entradas no Diário" value={String(stats.journalCount)} color={colors.accent} colors={colors} />
              )}
              {stats.dominantMood && (
                <MetricCard icon="happy" label="Humor Predominante" value={MOOD_LABELS[stats.dominantMood] ?? '—'} color={warningColor} colors={colors} />
              )}
            </View>
            {goals.length === 0 && (
              <InlineCTA label="Você ainda não tem metas — criar minha primeira meta" onPress={goAddGoal} colors={colors} />
            )}
            {journalEntries.length === 0 && (
              <InlineCTA label="Nenhuma entrada no diário ainda — escrever agora" onPress={goJournal} colors={colors} />
            )}
          </>
        )}

        {/* Sistema Comodoro */}
        <Text style={[s.section, { color: colors.foreground }]}>Sistema Comodoro</Text>
        {comodoroEntries.length === 0 ? (
          <EmptyActionCard
            icon="shield-checkmark-outline"
            title="Nenhum dia registrado"
            description="Registre seu primeiro dia protegido para acompanhar sua sequência e o tempo recuperado."
            actions={[{ label: 'Registrar meu primeiro dia protegido', variant: 'primary', onPress: goComodoro }]}
            colors={colors}
          />
        ) : (
          <>
            <View style={s.grid}>
              <MetricCard
                icon="shield-checkmark"
                label="Dias protegidos registrados"
                value={String(stats.protectedDays)}
                color={colors.success}
                colors={colors}
              />
              <MetricCard
                icon="time-outline"
                label="Tempo recuperado (estimado)"
                value={comodoroSettings.minutesPerDayEstimate > 0
                  ? `${formatNumberBR(Math.floor(stats.estimatedMinutesRecovered / 60))} h ${formatNumberBR(stats.estimatedMinutesRecovered % 60)} min`
                  : 'Sem estimativa definida'}
                color={colors.accent}
                colors={colors}
              />
            </View>
            <Text style={[s.progressLabel, { color: colors.mutedForeground, marginBottom: 12 }]}>
              Os dias são autodeclarados. O tempo é calculado com base na estimativa diária configurada por você.
            </Text>
          </>
        )}

        {/* Organização, estudos e saúde */}
        <Text style={[s.section, { color: colors.foreground }]}>Organização, estudos e saúde</Text>
        {recordsQuery.isError ? (
          <Text style={[s.progressLabel, { color: colors.destructive, marginBottom: 12 }]}>
            Não foi possível carregar tarefas, estudos e registros de saúde.
          </Text>
        ) : records.length === 0 ? (
          <EmptyActionCard
            icon="list-outline"
            title="Nada registrado por aqui"
            description="Adicione sua primeira tarefa, registro de estudo ou de saúde para ver o resumo aqui."
            actions={[{ label: 'Adicionar minha primeira tarefa', variant: 'primary', onPress: goOrganizer }]}
            colors={colors}
          />
        ) : (
          <View style={s.grid}>
            <MetricCard icon="checkbox" label="Tarefas concluídas" value={`${stats.tasksDone}/${stats.tasksCount}`} color={colors.success} colors={colors} />
            <MetricCard icon="school" label="Registros de estudo" value={String(stats.studyCount)} color={colors.primary} colors={colors} />
            <MetricCard icon="heart" label="Registros de saúde" value={String(stats.healthCount)} color={colors.accent} colors={colors} />
          </View>
        )}

        {/* Barra de progresso dos hábitos no período */}
        {habits.length > 0 && (
          <>
            <Text style={[s.section, { color: colors.foreground }]}>Progresso dos Hábitos</Text>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[s.progressBarTrack, { backgroundColor: colors.muted }]}>
                <View style={[s.progressBarFill, { backgroundColor: colors.primary, width: `${stats.rate}%` as any }]} />
              </View>
              <Text style={[s.progressLabel, { color: colors.mutedForeground }]}>
                {stats.completed} de {stats.totalSlots} conclusões no período
              </Text>
            </View>
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </>
  );
}

function MetricCard({ icon, label, value, color, colors }: { icon: string; label: string; value: string; color: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={[mc.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Ionicons name={icon as any} size={22} color={color} />
      <Text style={[mc.value, { color: colors.foreground }]}>{value}</Text>
      <Text style={[mc.label, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

type EmptyAction = { label: string; variant: 'primary' | 'ghost'; onPress: () => void };

function EmptyActionCard({ icon, title, description, actions, colors }: { icon: string; title: string; description: string; actions: EmptyAction[]; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={[s.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Ionicons name={icon as any} size={26} color={colors.primary} />
      <Text style={[s.emptyTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[s.emptyDesc, { color: colors.mutedForeground }]}>{description}</Text>
      <View style={s.emptyActions}>
        {actions.map(a => (
          <TouchableOpacity
            key={a.label}
            style={[s.actionButton, a.variant === 'primary' ? { backgroundColor: colors.primary } : { backgroundColor: colors.muted }]}
            onPress={a.onPress}
          >
            <Text style={[s.actionButtonText, { color: a.variant === 'primary' ? colors.primaryForeground : colors.foreground }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function InlineCTA({ label, onPress, colors }: { label: string; onPress: () => void; colors: ReturnType<typeof useColors> }) {
  return (
    <TouchableOpacity style={[s.inlineCta, { borderColor: colors.primary + '60' }]} onPress={onPress}>
      <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
      <Text style={[s.inlineCtaText, { color: colors.primary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16 },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 20, marginTop: 16 },
  seg: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  section: { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 10, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  progressBarTrack: { height: 10, borderRadius: 5, overflow: 'hidden', marginBottom: 8 },
  progressBarFill: { height: 10, borderRadius: 5 },
  progressLabel: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  marechalBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 14 },
  marechalBannerText: { flex: 1, gap: 4 },
  marechalBannerTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  marechalBannerSub: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  heroCard: { borderRadius: 16, borderWidth: 1, padding: 20, gap: 10, alignItems: 'center', marginBottom: 8 },
  heroTitle: { fontSize: 18, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  heroDesc: { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 20 },
  summaryTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 8 },
  chartColumn: { flex: 1, alignItems: 'center', gap: 4 },
  chartValue: { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
  chartBar: { width: 22, borderRadius: 6 },
  chartDay: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  chartEmpty: { gap: 12, alignItems: 'center', paddingVertical: 8 },
  chartEmptyText: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 19 },
  summaryCaption: { fontSize: 12, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  divider: { height: 1, marginVertical: 6 },
  summaryRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  summaryRowText: { flex: 1, gap: 2 },
  summaryRowLabel: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  summaryRowValue: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  summaryRowHint: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  emptyCard: { borderRadius: 16, borderWidth: 1, padding: 18, gap: 8, alignItems: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 15, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  emptyDesc: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 19 },
  emptyActions: { gap: 8, marginTop: 6, width: '100%', alignItems: 'center' },
  actionButton: { paddingVertical: 11, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', minWidth: '80%' },
  actionButtonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  inlineCta: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginTop: 8 },
  inlineCtaText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', flex: 1 },
});

const mc = StyleSheet.create({
  card: { width: '47%', padding: 14, borderRadius: 16, borderWidth: 1, gap: 4, alignItems: 'center' },
  value: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  label: { fontSize: 11, fontFamily: 'Inter_500Medium', textAlign: 'center' },
});
