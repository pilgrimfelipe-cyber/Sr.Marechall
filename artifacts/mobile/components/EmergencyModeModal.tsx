import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';

export function EmergencyModeModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const router = useRouter();
  const { habits, goals, profile, getTodayString } = useApp();
  const [selected, setSelected] = useState<'breathing' | 'walk' | 'pause' | 'prayer' | null>(null);
  const incompleteHabits = habits.filter(h => !h.completedDates.includes(getTodayString()));
  const activeGoals = goals.filter(g => !g.completed).slice(0, 3);

  const openAI = () => {
    onClose();
    setTimeout(() => router.push({ pathname: '/ai', params: { prompt: 'Estou em um momento difícil. Me ajude com calma, um passo de cada vez.', promptId: Date.now().toString() } } as any), 150);
  };

  const close = () => {
    setSelected(null);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.header}>
            <View style={[s.iconBox, { backgroundColor: colors.destructive + '20' }]}>
              <Ionicons name="heart" size={22} color={colors.destructive} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.title, { color: colors.foreground }]}>Modo Emergência</Text>
              <Text style={[s.subtitle, { color: colors.mutedForeground }]}>Vamos focar no próximo passo, sem pressa.</Text>
            </View>
            <TouchableOpacity onPress={close} hitSlop={8}><Ionicons name="close" size={22} color={colors.mutedForeground} /></TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            <TouchableOpacity style={[s.aiButton, { backgroundColor: colors.primary }]} onPress={openAI}>
              <Ionicons name="chatbubble-ellipses-outline" size={19} color={colors.primaryForeground} />
              <Text style={[s.aiText, { color: colors.primaryForeground }]}>Conversar com a IA agora</Text>
            </TouchableOpacity>

            <Text style={[s.label, { color: colors.mutedForeground }]}>UMA AÇÃO SIMPLES</Text>
            <View style={s.actionGrid}>
              <Action title="Respirar" icon="wind" color={colors.accent} selected={selected === 'breathing'} onPress={() => setSelected('breathing')} colors={colors} />
              <Action title="Dar uma volta" icon="walk-outline" color={colors.success} selected={selected === 'walk'} onPress={() => setSelected('walk')} colors={colors} />
              <Action title="Fazer uma pausa" icon="pause-circle-outline" color={colors.warning} selected={selected === 'pause'} onPress={() => setSelected('pause')} colors={colors} />
              {profile.emergencyPrayerEnabled && <Action title="Fazer uma oração" icon="leaf-outline" color={colors.primary} selected={selected === 'prayer'} onPress={() => setSelected('prayer')} colors={colors} />}
            </View>
            {!!selected && (
              <View style={[s.guidance, { backgroundColor: colors.muted }]}>
                <Text style={[s.guidanceText, { color: colors.foreground }]}>
                  {selected === 'breathing' ? 'Inspire pelo nariz por 4 segundos. Solte o ar devagar por 6 segundos. Repita algumas vezes no seu ritmo.' :
                    selected === 'walk' ? 'Se for seguro para você, caminhe por alguns minutos e observe o que está ao seu redor.' :
                      selected === 'prayer' ? 'Reserve um momento em silêncio para uma oração que faça sentido para você.' :
                        'Afaste-se por alguns minutos, beba um pouco de água e volte quando se sentir pronto.'}
                </Text>
              </View>
            )}

            <Text style={[s.label, { color: colors.mutedForeground }]}>SEUS PONTOS DE APOIO</Text>
            {activeGoals.length > 0 ? activeGoals.map(goal => (
              <View key={goal.id} style={[s.infoRow, { backgroundColor: colors.muted }]}>
                <Ionicons name="flag-outline" size={17} color={colors.primary} />
                <Text style={[s.infoText, { color: colors.foreground }]} numberOfLines={2}>{goal.title}</Text>
              </View>
            )) : <Text style={[s.subtle, { color: colors.mutedForeground }]}>Quando quiser, você pode definir uma meta pequena para hoje.</Text>}
            {incompleteHabits.length > 0 ? (
              <View style={[s.infoRow, { backgroundColor: colors.muted }]}>
                <Ionicons name="flame-outline" size={17} color={colors.warning} />
                <Text style={[s.infoText, { color: colors.foreground }]} numberOfLines={2}>
                  Sua sequência mais longa continua registrada: {Math.max(...habits.map(h => h.streak), 0)} dias.
                </Text>
              </View>
            ) : null}
            <Text style={[s.subtle, { color: colors.mutedForeground }]}>Você também pode mudar de ambiente, ouvir algo tranquilo ou escolher uma atividade leve.</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Action({ title, icon, color, selected, onPress, colors }: {
  title: string; icon: string; color: string; selected: boolean; onPress: () => void; colors: ReturnType<typeof useColors>;
}) {
  return (
    <TouchableOpacity style={[s.action, { backgroundColor: selected ? color + '20' : colors.muted, borderColor: selected ? color : colors.border }]} onPress={onPress}>
      <Ionicons name={icon as any} size={19} color={color} />
      <Text style={[s.actionText, { color: colors.foreground }]}>{title}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#00000099', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxHeight: '90%', borderRadius: 24, borderWidth: 1, padding: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 18 },
  iconBox: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontFamily: 'Inter_700Bold' },
  subtitle: { fontSize: 12, lineHeight: 17, marginTop: 3, fontFamily: 'Inter_400Regular' },
  aiButton: { minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  aiText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  label: { fontSize: 10, letterSpacing: 1, fontFamily: 'Inter_600SemiBold', marginTop: 4 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, minWidth: '44%', borderWidth: 1, borderRadius: 12, padding: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionText: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  guidance: { padding: 12, borderRadius: 12 },
  guidanceText: { fontSize: 13, lineHeight: 20, fontFamily: 'Inter_400Regular' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderRadius: 12 },
  infoText: { flex: 1, fontSize: 12, lineHeight: 17, fontFamily: 'Inter_500Medium' },
  subtle: { fontSize: 12, lineHeight: 18, fontFamily: 'Inter_400Regular' },
});
