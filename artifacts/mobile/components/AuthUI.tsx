import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[ui.root, { backgroundColor: colors.background }]}
      contentContainerStyle={[ui.content, { paddingTop: Math.max(insets.top, 24) + 28, paddingBottom: Math.max(insets.bottom, 24) + 28 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[ui.logo, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40' }]}>
        <Ionicons name="sparkles" size={27} color={colors.primary} />
      </View>
      <Text style={[ui.brand, { color: colors.foreground }]}>Sr.Marechal</Text>
      <Text style={[ui.title, { color: colors.foreground }]}>{title}</Text>
      <Text style={[ui.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>
      <View style={[ui.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>
    </ScrollView>
  );
}

export function AuthField(props: TextInputProps) {
  const colors = useColors();
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors.mutedForeground}
      style={[
        ui.input,
        { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
        props.style,
      ]}
    />
  );
}

export function AuthButton({
  title,
  onPress,
  loading,
  disabled,
  secondary,
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  icon?: string;
}) {
  const colors = useColors();
  const bg = secondary ? colors.muted : colors.primary;
  const fg = secondary ? colors.foreground : colors.primaryForeground;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.82}
      style={[ui.button, { backgroundColor: bg, opacity: disabled ? 0.55 : 1 }]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon as any} size={18} color={fg} /> : null}
          <Text style={[ui.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export function AuthError({ message }: { message: string }) {
  const colors = useColors();
  if (!message) return null;
  return (
    <View style={[ui.errorBox, { backgroundColor: colors.destructive + '18' }]}>
      <Ionicons name="alert-circle-outline" size={17} color={colors.destructive} />
      <Text style={[ui.errorText, { color: colors.destructive }]}>{message}</Text>
    </View>
  );
}

const ui = StyleSheet.create({
  root: { flex: 1 },
  content: { alignItems: 'center', paddingHorizontal: 24 },
  logo: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  brand: { marginTop: 12, fontSize: 16, fontFamily: 'Inter_600SemiBold', letterSpacing: 0.6 },
  title: { marginTop: 26, fontSize: 26, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  subtitle: { marginTop: 8, marginBottom: 22, fontSize: 14, fontFamily: 'Inter_400Regular', textAlign: 'center', lineHeight: 21 },
  card: { width: '100%', maxWidth: 460, borderRadius: 22, borderWidth: 1, padding: 20, gap: 12 },
  input: { borderWidth: 1, borderRadius: 13, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, fontFamily: 'Inter_400Regular' },
  button: { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  buttonText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, padding: 11 },
  errorText: { flex: 1, fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 18 },
});
