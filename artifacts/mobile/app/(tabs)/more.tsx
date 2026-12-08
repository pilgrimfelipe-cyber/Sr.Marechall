import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Modal,
  TextInput,
  Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { useAuth, useClerk } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { getAdminAccess } from '@workspace/api-client-react';
import { shiftDateKey, toLocalDateKey } from '@/utils/locale';

// Dias da semana em pt-BR (começando na segunda-feira)
const DIAS_SEMANA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

export default function MoreScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const {
    habits,
    goals,
    journalEntries,
    profile,
    updateProfile,
    getLevel,
    getTotalXP,
    getHabitsCompletedToday,
    getAchievements,
  } = useApp();

  const [editName, setEditName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [isAdministrator, setAdministrator] = useState(false);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const level = getLevel();
  const xp = getTotalXP();
  const xpProgress = ((xp % 100) / 100) * 100;
  const activeGoals = goals.filter((g) => !g.completed);
  const completedGoals = goals.filter((g) => g.completed);
  const maxStreak = Math.max(...habits.map((h) => h.streak), 0);
  const todayComplete = getHabitsCompletedToday();
  const successColor = colors.success;
  const warningColor = colors.warning;
  const achievements = getAchievements();
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getToken();
        const result = await getAdminAccess(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        if (active) setAdministrator(result.isAdministrator);
      } catch {
        if (active) setAdministrator(false);
      }
    })();
    return () => { active = false; };
  }, [getToken]);

  const handleSaveName = () => {
    if (nameInput.trim()) {
      updateProfile({ name: nameInput.trim() });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    setEditName(false);
  };

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? 34 : insets.bottom + 100 }}
      >
        {/* Cabeçalho de perfil com gradiente */}
        <LinearGradient
          colors={[colors.primary + '30', colors.background]}
          style={[s.profileGrad, { paddingTop: topPad + 16 }]}
        >
          <View style={[s.avatar, { backgroundColor: colors.primary + '25', borderColor: colors.primary + '60' }]}>
            <Text style={[s.avatarLetter, { color: colors.primary }]}>
              {profile.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={s.profileInfo}>
            <View style={s.nameRow}>
              <Text style={[s.profileName, { color: colors.foreground }]}>{profile.name}</Text>
              <TouchableOpacity onPress={() => { setNameInput(profile.name); setEditName(true); }} hitSlop={8}>
                <Ionicons name="pencil-outline" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <View style={s.levelRow}>
              <View style={[s.levelBadge, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '50' }]}>
                <Ionicons name="star" size={12} color={colors.primary} />
                <Text style={[s.levelText, { color: colors.primary }]}>Nível {level}</Text>
              </View>
              <Text style={[s.xpText, { color: colors.mutedForeground }]}>{xp} XP</Text>
            </View>
            {/* Barra de progresso XP */}
            <View style={[s.xpTrack, { backgroundColor: colors.muted }]}>
              <View style={[s.xpFill, { backgroundColor: colors.primary, width: `${xpProgress}%` as any }]} />
            </View>
            <Text style={[s.xpSub, { color: colors.mutedForeground }]}>{100 - (xp % 100)} XP para Nível {level + 1}</Text>
          </View>
        </LinearGradient>

        {/* Estatísticas */}
        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Resumo</Text>
        <View style={s.statsGrid}>
          <StatCard icon="checkmark-circle" label="Hoje" value={`${todayComplete}/${habits.length}`} color={successColor} colors={colors} />
          <StatCard icon="flame" label="Melhor sequência" value={String(maxStreak)} color={warningColor} colors={colors} />
          <StatCard icon="flag" label="Metas concluídas" value={String(completedGoals.length)} color={colors.primary} colors={colors} />
          <StatCard icon="book" label="Entradas" value={String(journalEntries.length)} color={colors.accent} colors={colors} />
        </View>

        {/* Grade de hábitos semanal */}
        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Hábitos da Semana</Text>
        <View style={[s.weekCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.weekHeader}>
            {DIAS_SEMANA.map((d, i) => (
              <Text key={i} style={[s.weekDay, { color: colors.mutedForeground }]}>{d}</Text>
            ))}
          </View>
          {habits.slice(0, 4).map((habit) => {
            const today = toLocalDateKey();
            const days = Array.from({ length: 7 }, (_, i) => {
              return shiftDateKey(today, i - 6);
            });
            return (
              <View key={habit.id} style={s.weekRow}>
                <Text style={[s.weekHabitName, { color: colors.foreground }]} numberOfLines={1}>{habit.name}</Text>
                <View style={s.weekDots}>
                  {days.map((day, i) => {
                    const done = habit.completedDates.includes(day);
                    return (
                      <View
                        key={i}
                        style={[s.dot, { backgroundColor: done ? colors.primary : colors.muted }]}
                      />
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {/* Conquistas */}
        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Conquistas</Text>
        <View style={s.achieveGrid}>
          {achievements.map((a) => (
            <View
              key={a.id}
              style={[
                s.achieveCard,
                {
                  backgroundColor: a.unlocked ? colors.card : colors.muted,
                  borderColor: a.unlocked ? colors.primary + '40' : colors.border,
                },
              ]}
            >
              <Ionicons name={a.icon as any} size={24} color={a.unlocked ? colors.primary : colors.mutedForeground} />
              <Text style={[s.achieveLabel, { color: a.unlocked ? colors.foreground : colors.mutedForeground }]}>
                {a.title}
              </Text>
              <Text style={[s.achieveDesc, { color: colors.mutedForeground }]} numberOfLines={2}>{a.description}</Text>
              {!a.unlocked && (
                <Ionicons name="lock-closed-outline" size={14} color={colors.mutedForeground} style={s.lock} />
              )}
            </View>
          ))}
        </View>

        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Ferramentas</Text>
        <View style={s.toolsGrid}>
          {[
            { title: 'Organização pessoal', icon: 'list-outline', path: '/organizer' },
            { title: 'Pesquisa universal', icon: 'search', path: '/search' },
            { title: 'Linha do tempo', icon: 'time-outline', path: '/timeline' },
            { title: 'Relatórios', icon: 'bar-chart-outline', path: '/reports' },
            { title: 'Sistema Comodoro', icon: 'shield-checkmark-outline', path: '/comodoro' },
            { title: 'Base de conhecimento', icon: 'library-outline', path: '/knowledge' },
            { title: 'Proteção digital', icon: 'shield-checkmark-outline', path: '/protection' },
          ].map((tool) => (
            <TouchableOpacity key={tool.path} style={[s.toolCard, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => router.push(tool.path as any)}>
              <Ionicons name={tool.icon as any} size={19} color={colors.primary} />
              <Text style={[s.toolText, { color: colors.foreground }]}>{tool.title}</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          ))}
          {isAdministrator && (
            <TouchableOpacity style={[s.toolCard, { backgroundColor: colors.card, borderColor: colors.primary + '60' }]} onPress={() => router.push('/admin' as any)}>
              <Ionicons name="settings-outline" size={19} color={colors.primary} />
              <Text style={[s.toolText, { color: colors.foreground }]}>Área de manutenção</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Aparência e preferências</Text>
        <View style={[s.preferenceCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.preferenceLabel, { color: colors.foreground }]}>Tema</Text>
          <View style={s.preferenceOptions}>
            {([
              { value: 'dark', label: 'Escuro' },
              { value: 'light', label: 'Claro' },
              { value: 'system', label: 'Sistema' },
            ] as const).map((option) => (
              <TouchableOpacity key={option.value} style={[s.preferenceChip, { backgroundColor: (profile.themeMode ?? 'dark') === option.value ? colors.primary : colors.muted }]} onPress={() => updateProfile({ themeMode: option.value })}>
                <Text style={[s.preferenceChipText, { color: (profile.themeMode ?? 'dark') === option.value ? colors.primaryForeground : colors.mutedForeground }]}>{option.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[s.preferenceLabel, { color: colors.foreground, marginTop: 8 }]}>Cor de destaque</Text>
          <View style={s.accentOptions}>
            {([
              { value: 'violet', color: '#7C5CFF', label: 'Violeta' },
              { value: 'blue', color: '#589BFF', label: 'Azul' },
              { value: 'cyan', color: '#00C4FF', label: 'Ciano' },
              { value: 'pink', color: '#F078D8', label: 'Rosa' },
            ] as const).map((option) => (
              <TouchableOpacity key={option.value} accessibilityRole="button" accessibilityLabel={`Cor ${option.label}`} onPress={() => updateProfile({ accentColor: option.value })} style={[s.accentOption, { borderColor: (profile.accentColor ?? 'violet') === option.value ? option.color : colors.border }]}>
                <View style={[s.accentSwatch, { backgroundColor: option.color }]} />
                <Text style={[s.accentLabel, { color: colors.mutedForeground }]}>{option.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={[s.prayerRow, { borderTopColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[s.preferenceLabel, { color: colors.foreground }]}>Sugestão de oração no Modo Emergência</Text>
              <Text style={[s.prayerHint, { color: colors.mutedForeground }]}>Opcional; só aparece quando ativada por você.</Text>
            </View>
            <Switch value={Boolean(profile.emergencyPrayerEnabled)} onValueChange={(value) => updateProfile({ emergencyPrayerEnabled: value })} trackColor={{ false: colors.muted, true: colors.primary + '80' }} thumbColor={profile.emergencyPrayerEnabled ? colors.primary : '#f4f3f4'} />
          </View>
        </View>
        <TouchableOpacity style={[s.signOutButton, { borderColor: colors.border }]} onPress={async () => { await signOut(); router.replace('/(auth)/sign-in' as any); }}>
          <Ionicons name="log-out-outline" size={18} color={colors.mutedForeground} />
          <Text style={[s.signOutText, { color: colors.mutedForeground }]}>Sair da conta</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modal de editar nome */}
      <Modal visible={editName} transparent animationType="fade" onRequestClose={() => setEditName(false)}>
        <View style={mod.overlay}>
          <View style={[mod.sheet, { backgroundColor: colors.card }]}>
            <Text style={[mod.title, { color: colors.foreground }]}>Seu Nome</Text>
            <TextInput
              style={[mod.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
              value={nameInput}
              onChangeText={setNameInput}
              autoFocus
              maxLength={40}
              placeholder="Digite seu nome"
              placeholderTextColor={colors.mutedForeground}
            />
            <View style={mod.btnRow}>
              <TouchableOpacity style={[mod.btn, { backgroundColor: colors.muted }]} onPress={() => setEditName(false)}>
                <Text style={[mod.btnText, { color: colors.mutedForeground }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[mod.btn, { backgroundColor: colors.primary }]} onPress={handleSaveName}>
                <Text style={[mod.btnText, { color: colors.primaryForeground }]}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function StatCard({
  icon, label, value, color, colors,
}: {
  icon: string; label: string; value: string; color: string; colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={[sc.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Ionicons name={icon as any} size={22} color={color} />
      <Text style={[sc.value, { color: colors.foreground }]}>{value}</Text>
      <Text style={[sc.label, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  profileGrad: { paddingHorizontal: 20, paddingBottom: 24, alignItems: 'center', gap: 14 },
  avatar: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  avatarLetter: { fontSize: 34, fontFamily: 'Inter_700Bold' },
  profileInfo: { alignItems: 'center', gap: 8, width: '100%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  profileName: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  levelBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1 },
  levelText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  xpText: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  xpTrack: { width: '80%', height: 6, borderRadius: 3, overflow: 'hidden' },
  xpFill: { height: 6, borderRadius: 3 },
  xpSub: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  sectionTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', marginHorizontal: 16, marginTop: 20, marginBottom: 10 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 8 },
  weekCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  weekHeader: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4, paddingLeft: 120 },
  weekDay: { width: 24, textAlign: 'center', fontSize: 11, fontFamily: 'Inter_500Medium' },
  weekRow: { flexDirection: 'row', alignItems: 'center' },
  weekHabitName: { width: 120, fontSize: 13, fontFamily: 'Inter_500Medium' },
  weekDots: { flex: 1, flexDirection: 'row', gap: 4 },
  dot: { width: 24, height: 24, borderRadius: 6 },
  achieveGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 10, paddingBottom: 8 },
  achieveCard: { width: '46%', padding: 14, borderRadius: 16, borderWidth: 1, gap: 6, alignItems: 'center' },
  achieveLabel: { fontSize: 13, fontFamily: 'Inter_600SemiBold', textAlign: 'center' },
  achieveDesc: { fontSize: 11, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  lock: { position: 'absolute', top: 10, right: 10 },
  toolsGrid: { paddingHorizontal: 16, gap: 8 },
  toolCard: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, borderWidth: 1, borderRadius: 13 },
  toolText: { flex: 1, fontSize: 13, fontFamily: 'Inter_500Medium' },
  preferenceCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  preferenceLabel: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  preferenceOptions: { flexDirection: 'row', gap: 7 },
  preferenceChip: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  preferenceChipText: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  accentOptions: { flexDirection: 'row', justifyContent: 'space-between' },
  accentOption: { alignItems: 'center', gap: 5, padding: 7, borderWidth: 1.5, borderRadius: 11, minWidth: 60 },
  accentSwatch: { width: 20, height: 20, borderRadius: 10 },
  accentLabel: { fontSize: 10, fontFamily: 'Inter_500Medium' },
  prayerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, paddingTop: 12, marginTop: 2 },
  prayerHint: { fontSize: 11, marginTop: 3, lineHeight: 16, fontFamily: 'Inter_400Regular' },
  signOutButton: { marginHorizontal: 16, marginTop: 12, minHeight: 46, borderRadius: 13, borderWidth: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  signOutText: { fontSize: 13, fontFamily: 'Inter_500Medium' },
});

const sc = StyleSheet.create({
  card: { width: '46%', padding: 14, borderRadius: 16, borderWidth: 1, gap: 4, alignItems: 'center' },
  value: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  label: { fontSize: 12, fontFamily: 'Inter_500Medium' },
});

const mod = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#00000088', justifyContent: 'center', paddingHorizontal: 32 },
  sheet: { borderRadius: 20, padding: 20, gap: 16 },
  title: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular' },
  btnRow: { flexDirection: 'row', gap: 12 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  btnText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
});
