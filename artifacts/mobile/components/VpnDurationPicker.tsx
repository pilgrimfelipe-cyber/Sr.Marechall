import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { VPN_DURATIONS, type VpnDurationKey } from '@/context/VpnContext';

/**
 * Seletor de duração da proteção: usado na home (botão "Ativar
 * proteção") e na tela da VPN quando a proteção está desligada. A VPN
 * só liga depois que o usuário escolhe por quanto tempo — nunca sozinha
 * ao abrir o app. Ao acabar o prazo, desliga sozinha.
 */
export function VpnDurationPicker({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (duration: VpnDurationKey) => void;
}) {
  const colors = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.header}>
            <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
            <Text style={[s.title, { color: colors.foreground }]}>Ativar proteção por quanto tempo?</Text>
          </View>
          <Text style={[s.subtitle, { color: colors.mutedForeground }]}>
            Ao acabar o prazo, a VPN desliga sozinha. Desativar antes do prazo só com a
            aprovação do contato de confiança.
          </Text>
          {VPN_DURATIONS.map((option) => (
            <TouchableOpacity
              key={option.key}
              style={[s.option, { borderColor: colors.border, backgroundColor: colors.background }]}
              onPress={() => onSelect(option.key)}
            >
              <Ionicons name="time-outline" size={20} color={colors.primary} />
              <Text style={[s.optionText, { color: colors.foreground }]}>{option.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={s.cancel} onPress={onClose}>
            <Text style={[s.cancelText, { color: colors.mutedForeground }]}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: { width: '100%', borderRadius: 20, borderWidth: 1, padding: 18, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontSize: 17, fontFamily: 'Inter_700Bold', lineHeight: 23 },
  subtitle: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  optionText: { flex: 1, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  cancel: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
});
