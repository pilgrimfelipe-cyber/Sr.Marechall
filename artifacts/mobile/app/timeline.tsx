import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useApp, TimelineEvent } from '@/context/AppContext';
import { formatDateBR } from '@/utils/locale';
import { useListPersonalRecords } from '@workspace/api-client-react';

const TYPE_COLORS: Record<TimelineEvent['type'], string> = {
  goal:        '#7C5CFF',
  streak:      '#F59E0B',
  achievement: '#00C4FF',
  journal:     '#00D47A',
  level:       '#FF6B6B',
  evidence:    '#00C4FF',
  record:      '#589BFF',
};

const RECORD_KIND_LABELS: Record<string, string> = {
  task: 'Tarefa',
  project: 'Projeto',
  event: 'Compromisso',
  discipline: 'Disciplina',
  study: 'Estudo',
  health: 'Saúde',
  memory: 'Memória',
};

export default function TimelineScreen() {
  const colors = useColors();
  const { getTimeline } = useApp();
  const recordsQuery = useListPersonalRecords();
  const events: TimelineEvent[] = [
    ...getTimeline(),
    ...(recordsQuery.data?.records ?? []).map((record): TimelineEvent => ({
      id: `record-${record.id}`,
      date: record.date ?? record.createdAt.slice(0, 10),
      type: 'record',
      icon: record.kind === 'task'
        ? 'checkbox-outline'
        : record.kind === 'project'
          ? 'folder-outline'
          : record.kind === 'event'
            ? 'calendar-outline'
              : record.kind === 'study' || record.kind === 'discipline'
                ? 'school-outline'
                : record.kind === 'health'
                  ? 'heart-outline'
                  : 'bulb-outline',
      title: record.title,
      description: [
        RECORD_KIND_LABELS[record.kind] ?? 'Registro',
        record.description,
      ].filter(Boolean).join(' · '),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return (
    <>
      <Stack.Screen options={{ title: 'Linha do Tempo', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <FlatList
        style={[s.root, { backgroundColor: colors.background }]}
        data={events}
        keyExtractor={e => e.id}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={s.empty}>
            {recordsQuery.isLoading
              ? <Ionicons name="hourglass-outline" size={52} color={colors.mutedForeground} />
              : <Ionicons name="time-outline" size={52} color={colors.mutedForeground} />}
            <Text style={[s.emptyTitle, { color: colors.foreground }]}>
              {recordsQuery.isError ? 'Não foi possível carregar a linha do tempo' : 'Linha do tempo vazia'}
            </Text>
            <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
              {recordsQuery.isError
                ? 'Verifique sua conexão e tente novamente.'
                : 'Complete metas, mantenha sequências de hábitos, registre atividades e escreva no diário para preencher sua linha do tempo.'}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const color = TYPE_COLORS[item.type] ?? colors.primary;
          const isLast = index === events.length - 1;
          return (
            <View style={s.eventRow}>
              {/* Linha vertical */}
              <View style={s.lineCol}>
                <View style={[s.dot, { backgroundColor: color, borderColor: colors.background }]} />
                {!isLast && <View style={[s.line, { backgroundColor: colors.border }]} />}
              </View>
              {/* Conteúdo */}
              <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={s.cardHeader}>
                  <View style={[s.iconBadge, { backgroundColor: color + '20' }]}>
                    <Ionicons name={item.icon as any} size={16} color={color} />
                  </View>
                  <Text style={[s.date, { color: colors.mutedForeground }]}>{formatDateBR(item.date)}</Text>
                </View>
                <Text style={[s.title, { color: colors.foreground }]}>{item.title}</Text>
                {item.description && (
                  <Text style={[s.desc, { color: colors.mutedForeground }]} numberOfLines={2}>{item.description}</Text>
                )}
              </View>
            </View>
          );
        }}
      />
    </>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 80, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  emptyText: { fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 22 },
  eventRow: { flexDirection: 'row', gap: 14, marginBottom: 0 },
  lineCol: { alignItems: 'center', width: 24 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, zIndex: 1, marginTop: 14 },
  line: { width: 2, flex: 1, marginTop: 4, marginBottom: 4 },
  card: { flex: 1, borderRadius: 16, borderWidth: 1, padding: 14, gap: 6, marginBottom: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBadge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  date: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  title: { fontSize: 14, fontFamily: 'Inter_600SemiBold', lineHeight: 20 },
  desc: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
});
