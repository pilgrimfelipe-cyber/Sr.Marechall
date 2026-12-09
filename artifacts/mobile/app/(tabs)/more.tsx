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
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { MarechalImage } from '@/components/MarechalImage';
import { useApp } from '@/context/AppContext';
import { useAuth, useClerk } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { getAdminAccess } from '@workspace/api-client-react';
import { shiftDateKey, toLocalDateKey } from '@/utils/locale';

// Dias da semana em pt-BR (começando na segunda-feira)
const DIAS_SEMANA = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

// ─── Paleta Gamer Discipline UI (hex diretos — os tokens ainda não
// existem em constants/colors.ts) ────────────────────────────────────────────
const GAMER = {
  pink: '#FF5E7E',
  violet: '#6C5CE7',
  cyan: '#00D2FF',
  green: '#10B981',
  gold: '#F5B841',
  card: '#171B34',
} as const;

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
    getComodoroStats,
    getHabitsCompletedToday,
    getAchievements,
  } = useApp();

  const [editName, setEditName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [isAdministrator, setAdministrator] = useState(false);

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const level = getLevel();
  const xp = getTotalXP();
  const xpProgress = ((xp % 100) / 100) * 100;
  const activeGoals = goals.filter((g) => !g.completed);
  const completedGoals = goals.filter((g) => g.completed);
  const maxStreak = Math.max(...habits.map((h) => h.streak), 0);
  const todayComplete = getHabitsCompletedToday();
  // Dias limpos seguidos do Comodoro (dado real). O app não tem
  // ranking/placar — a 3ª coluna das estatísticas mostra o Nível.
  const cleanDays = getComodoroStats().currentStreak;
  const successColor = colors.success;
  const warningColor = colors.warning;
  const achievements = getAchievements();
  const unlockedAchievements = achievements.filter((a) => a.unlocked).length;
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

  // ── Foto de perfil ──────────────────────────────────────────────────────
  // A foto é copiada para o armazenamento do app (mesmo padrão das
  // evidências de hábito) para não se perder quando o cache do sistema
  // for limpo; só o caminho local fica salvo no perfil (AsyncStorage).
  const saveProfilePhoto = async (uri: string) => {
    setSavingPhoto(true);
    try {
      let storedUri = uri;
      if (FileSystem.documentDirectory) {
        const directory = `${FileSystem.documentDirectory}srmarechal-perfil/`;
        const dirInfo = await FileSystem.getInfoAsync(directory);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
        }
        const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
        storedUri = `${directory}foto-perfil-${Date.now()}.${ext.replace(/[^a-zA-Z0-9]/g, '') || 'jpg'}`;
        await FileSystem.copyAsync({ from: uri, to: storedUri });
      }
      const oldUri = profile.photoUri;
      updateProfile({ photoUri: storedUri });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (oldUri && oldUri !== storedUri) {
        void FileSystem.deleteAsync(oldUri, { idempotent: true }).catch(() => {});
      }
    } catch {
      Alert.alert('Não foi possível salvar', 'A foto não foi copiada para o armazenamento do aplicativo.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const pickPhotoFromGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Precisamos de acesso à galeria para escolher sua foto.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled && result.assets[0]) {
      await saveProfilePhoto(result.assets[0].uri);
    }
  };

  const takeProfilePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão necessária', 'Precisamos de acesso à câmera para tirar sua foto.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled && result.assets[0]) {
      await saveProfilePhoto(result.assets[0].uri);
    }
  };

  const removeProfilePhoto = () => {
    const oldUri = profile.photoUri;
    updateProfile({ photoUri: undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (oldUri) {
      void FileSystem.deleteAsync(oldUri, { idempotent: true }).catch(() => {});
    }
  };

  const handlePhotoPress = () => {
    Alert.alert(
      'Foto de perfil',
      'Como você quer colocar sua foto?',
      [
        { text: 'Tirar foto', onPress: () => void takeProfilePhoto() },
        { text: 'Escolher da galeria', onPress: () => void pickPhotoFromGallery() },
        ...(profile.photoUri
          ? [{ text: 'Remover foto', style: 'destructive' as const, onPress: removeProfilePhoto }]
          : []),
        { text: 'Cancelar', style: 'cancel' as const },
      ],
    );
  };

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Platform.OS === 'web' ? 110 : insets.bottom + 100 }}
      >
        {/* Cabeçalho de perfil — banner em gradiente Gamer (#FF5E7E →
            #6C5CE7 → #00D2FF). A foto e o Marechal sobrepõem a borda
            inferior do banner; o Marechal flutua sem parar (popOut). */}
        <LinearGradient
          colors={[GAMER.pink, GAMER.violet, GAMER.cyan]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[s.profileGrad, { paddingTop: topPad + 16 }]}
        >
          <View style={s.nameRow}>
            <Text style={s.profileName}>{profile.name}</Text>
            <TouchableOpacity onPress={() => { setNameInput(profile.name); setEditName(true); }} hitSlop={8}>
              <Ionicons name="pencil-outline" size={18} color="rgba(255,255,255,0.85)" />
            </TouchableOpacity>
          </View>
          <View style={s.levelRow}>
            <View style={s.levelBadge}>
              <Ionicons name="star" size={12} color={GAMER.gold} />
              <Text style={s.levelText}>Nível {level}</Text>
            </View>
            <Text style={s.xpText}>{xp} XP</Text>
          </View>
          {/* Barra de progresso XP */}
          <View style={s.xpTrack}>
            <View style={[s.xpFill, { width: `${xpProgress}%` as any }]} />
          </View>
          <Text style={s.xpSub}>{100 - (xp % 100)} XP para Nível {level + 1}</Text>
          <View style={s.pills}>
            <View style={s.pill}>
              <Ionicons name="flame" size={12} color={GAMER.gold} />
              <Text style={s.pillText}>{maxStreak}d de sequência</Text>
            </View>
            <View style={s.pill}>
              <Ionicons name="trophy" size={12} color={GAMER.gold} />
              <Text style={s.pillText}>{unlockedAchievements} conquistas</Text>
            </View>
            <View style={s.pill}>
              <Ionicons name="checkmark-circle" size={12} color={GAMER.gold} />
              <Text style={s.pillText}>{todayComplete}/{habits.length} hoje</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Foto de perfil e Marechal sobrepostos ao banner */}
        <View style={s.overlapRow}>
          <View style={s.avatarWrap}>
            <TouchableOpacity
              style={[s.avatar, { backgroundColor: GAMER.card, borderColor: '#FFFFFF' }]}
              onPress={handlePhotoPress}
              accessibilityLabel="Foto de perfil — toque para trocar"
              activeOpacity={0.8}
            >
              {profile.photoUri ? (
                <Image source={{ uri: profile.photoUri }} style={s.avatarPhoto} resizeMode="cover" />
              ) : (
                <Text style={[s.avatarLetter, { color: '#FFFFFF' }]}>
                  {profile.name.charAt(0).toUpperCase()}
                </Text>
              )}
              <View style={[s.avatarCameraBadge, { backgroundColor: GAMER.violet }]}>
                {savingPhoto ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="camera" size={14} color="#FFFFFF" />
                )}
              </View>
            </TouchableOpacity>
          </View>
          <MarechalImage pose="sorrindo" size={96} popOut />
        </View>
        <Text style={[s.avatarHint, { color: colors.mutedForeground }]}>Toque na foto para trocar</Text>

        {/* Estatísticas em 3 colunas — dados reais, nada inventado */}
        <View style={[s.statsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.statCol}>
            <Text style={[s.statValue, { color: colors.foreground }]}>{cleanDays}</Text>
            <Text style={[s.statLabel, { color: colors.mutedForeground }]}>Dias Limpos</Text>
          </View>
          <View style={[s.statDiv, { backgroundColor: colors.border }]} />
          <View style={s.statCol}>
            <Text style={[s.statValue, { color: colors.foreground }]}>{xp}</Text>
            <Text style={[s.statLabel, { color: colors.mutedForeground }]}>XP Total</Text>
          </View>
          <View style={[s.statDiv, { backgroundColor: colors.border }]} />
          <View style={s.statCol}>
            <Text style={[s.statValue, { color: colors.foreground }]}>{level}</Text>
            <Text style={[s.statLabel, { color: colors.mutedForeground }]}>Nível</Text>
          </View>
        </View>

        {/* Checklist de hábitos com XP à direita (10 XP por dia
            concluído, a mesma conta do XP total) */}
        <Text style={[s.sectionTitle, { color: colors.foreground }]}>Seus Hábitos</Text>
        <View style={[s.habitList, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {habits.length === 0 ? (
            <Text style={[s.habitEmpty, { color: colors.mutedForeground }]}>Nenhum hábito ainda.</Text>
          ) : (
            habits.map((habit) => (
              <TouchableOpacity
                key={habit.id}
                style={s.habitRow}
                onPress={() => router.push('/(tabs)/habits' as any)}
                activeOpacity={0.7}
              >
                <View style={[s.habitIcon, { backgroundColor: colors.primary + '20' }]}>
                  <Ionicons name={habit.icon as any} size={18} color={colors.primary} />
                </View>
                <Text style={[s.habitName, { color: colors.foreground }]} numberOfLines={1}>{habit.name}</Text>
                {habit.streak > 0 && (
                  <Text style={[s.habitStreak, { color: colors.mutedForeground }]}>{habit.streak}d</Text>
                )}
                <View style={s.habitXp}>
                  <Text style={s.habitXpText}>+{habit.completedDates.length * 10} XP</Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
            ))
          )}
        </View>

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
            // Hábitos e Diário não aparecem no dock — ficam aqui, em Perfil.
            { title: 'Hábitos', icon: 'checkmark-circle-outline', path: '/(tabs)/habits' },
            { title: 'Diário', icon: 'book-outline', path: '/(tabs)/journal' },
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
  profileGrad: { paddingHorizontal: 20, paddingBottom: 64, alignItems: 'center', gap: 10 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(13,16,33,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  pillText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  overlapRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 20 },
  avatarWrap: { marginTop: -48 },
  avatar: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 3, overflow: 'hidden' },
  avatarPhoto: { width: 88, height: 88, borderRadius: 44 },
  avatarCameraBadge: { position: 'absolute', bottom: 0, right: 0, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  avatarHint: { fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: 8, textAlign: 'center' },
  avatarLetter: { fontSize: 34, fontFamily: 'Inter_700Bold' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  profileName: { fontSize: 24, fontFamily: 'Inter_700Bold', color: '#FFFFFF' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  levelBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, backgroundColor: 'rgba(13,16,33,0.35)', borderColor: 'rgba(255,255,255,0.35)' },
  levelText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF' },
  xpText: { fontSize: 13, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.9)' },
  xpTrack: { width: '80%', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.3)' },
  xpFill: { height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  xpSub: { fontSize: 12, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.85)' },
  statsCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 14, borderRadius: 16, borderWidth: 1, paddingVertical: 14 },
  statCol: { flex: 1, alignItems: 'center', gap: 2 },
  statDiv: { width: 1, height: 28 },
  statValue: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  statLabel: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  habitList: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 6 },
  habitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 10 },
  habitIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  habitName: { flex: 1, fontSize: 14, fontFamily: 'Inter_500Medium' },
  habitStreak: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  habitXp: { backgroundColor: '#6C5CE720', borderWidth: 1, borderColor: '#6C5CE740', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20 },
  habitXpText: { fontSize: 11, fontFamily: 'Inter_700Bold', color: '#6C5CE7' },
  habitEmpty: { fontSize: 13, fontFamily: 'Inter_400Regular', textAlign: 'center', paddingVertical: 12 },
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
