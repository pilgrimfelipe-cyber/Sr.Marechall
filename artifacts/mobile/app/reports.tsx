import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { formatNumberBR, shiftDateKey, toLocalDateKey } from '@/utils/locale';
import { useListPersonalRecords } from '@workspace/api-client-react';

type Period = 'hoje' | 'semana' | 'mes' | 'ano';

const MOOD_LABELS: Record<string, string> = {
  amazing: 'Ótimo', good: 'Bem', okay: 'Ok', bad: 'Mal', terrible: 'Péssimo',
};

function datesInPeriod(period: Period): string[] {
  const today = toLocalDateKey();
  const dates: string[] = [];
  let days = period === 'hoje' ? 1 : period === 'semana' ? 7 : period === 'mes' ? 30 : 365;
  for (let i = 0; i < days; i++) {
    dates.push(shiftDateKey(today, -i));
  }
  return dates;
}

export default function ReportsScreen() {
  const colors = useColors();
  const recordsQuery = useListPersonalRecords();
  const records = recordsQuery.data?.records ?? [];
  const {
    habits,
    goals,
    journalEntries,
    getTotalXP,
    getLevel,
    habitEvidence,
    comodoroEntries,
    comodoroSettings,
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

  const PERIODS: { key: Period; label: string }[] = [
    { key: 'hoje', label: 'Hoje' }, { key: 'semana', label: 'Semana' },
    { key: 'mes', label: 'Mês' }, { key: 'ano', label: 'Ano' },
  ];

  return (
    <>
      <Stack.Screen options={{ title: 'Relatórios', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <ScrollView style={[s.root, { backgroundColor: colors.background }]} contentContainerStyle={s.content}>
        {/* Seletor de período */}
        <View style={[s.segmented, { backgroundColor: colors.muted }]}>
          {PERIODS.map(p => (
            <TouchableOpacity key={p.key} style={[s.seg, period === p.key && { backgroundColor: colors.primary }]} onPress={() => setPeriod(p.key)}>
              <Text style={[s.segText, { color: period === p.key ? colors.primaryForeground : colors.mutedForeground }]}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Cards de métricas */}
        <Text style={[s.section, { color: colors.foreground }]}>Hábitos</Text>
        <View style={s.grid}>
          <MetricCard icon="checkmark-circle" label="Taxa de Conclusão" value={`${stats.rate}%`} color={successColor} colors={colors} />
          <MetricCard icon="sunny" label="Dias Perfeitos" value={String(stats.perfectDays)} color={warningColor} colors={colors} />
          <MetricCard icon="flame" label="Maior Sequência" value={`${stats.maxStreak}d`} color={colors.primary} colors={colors} />
          <MetricCard icon="camera" label="Evidências" value={String(stats.evidenceCount)} color={colors.accent} colors={colors} />
        </View>

        <Text style={[s.section, { color: colors.foreground }]}>Metas e Diário</Text>
        <View style={s.grid}>
          <MetricCard icon="flag" label="Metas Concluídas" value={String(stats.goalsDone)} color={colors.primary} colors={colors} />
          <MetricCard icon="trending-up" label="Metas em Progresso" value={String(stats.goalsProgressed)} color={successColor} colors={colors} />
          <MetricCard icon="book" label="Entradas no Diário" value={String(stats.journalCount)} color={colors.accent} colors={colors} />
          {stats.dominantMood && (
            <MetricCard icon="happy" label="Humor Predominante" value={MOOD_LABELS[stats.dominantMood] ?? '—'} color={warningColor} colors={colors} />
          )}
        </View>

        <Text style={[s.section, { color: colors.foreground }]}>Sistema Comodoro</Text>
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

        <Text style={[s.section, { color: colors.foreground }]}>Organização, estudos e saúde</Text>
        {recordsQuery.isError ? (
          <Text style={[s.progressLabel, { color: colors.destructive, marginBottom: 12 }]}>
            Não foi possível carregar tarefas, estudos e registros de saúde.
          </Text>
        ) : (
          <View style={s.grid}>
            <MetricCard icon="checkbox" label="Tarefas concluídas" value={`${stats.tasksDone}/${stats.tasksCount}`} color={colors.success} colors={colors} />
            <MetricCard icon="school" label="Registros de estudo" value={String(stats.studyCount)} color={colors.primary} colors={colors} />
            <MetricCard icon="heart" label="Registros de saúde" value={String(stats.healthCount)} color={colors.accent} colors={colors} />
          </View>
        )}

        {/* Barra de progresso semanal */}
        <Text style={[s.section, { color: colors.foreground }]}>Progresso dos Hábitos</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[s.progressBarTrack, { backgroundColor: colors.muted }]}>
            <View style={[s.progressBarFill, { backgroundColor: colors.primary, width: `${stats.rate}%` as any }]} />
          </View>
          <Text style={[s.progressLabel, { color: colors.mutedForeground }]}>
            {stats.completed} de {stats.totalSlots} conclusões no período
          </Text>
        </View>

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

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16 },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 20 },
  seg: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  section: { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 10, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  progressBarTrack: { height: 10, borderRadius: 5, overflow: 'hidden', marginBottom: 8 },
  progressBarFill: { height: 10, borderRadius: 5 },
  progressLabel: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center' },
});

const mc = StyleSheet.create({
  card: { width: '47%', padding: 14, borderRadius: 16, borderWidth: 1, gap: 4, alignItems: 'center' },
  value: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  label: { fontSize: 11, fontFamily: 'Inter_500Medium', textAlign: 'center' },
});
