import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@clerk/expo';
import { useColors } from '@/hooks/useColors';
import { getAdminAccess } from '@workspace/api-client-react';

export default function EntryScreen() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [checkingRole, setCheckingRole] = useState(false);
  const [adminDenied, setAdminDenied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!isLoaded || !isSignedIn) return;
    setCheckingRole(true);
    (async () => {
      try {
        const token = await getToken();
        const result = await getAdminAccess(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        if (!active) return;
        if (params.mode === 'admin' && !result.isAdministrator) {
          setAdminDenied(true);
          return;
        }
        router.replace((result.isAdministrator ? '/admin' : '/(tabs)') as any);
      } catch {
        if (!active) return;
        if (params.mode === 'admin') setAdminDenied(true);
        else router.replace('/(tabs)' as any);
      } finally {
        if (active) setCheckingRole(false);
      }
    })();
    return () => { active = false; };
  }, [isLoaded, isSignedIn, getToken, params.mode, router]);

  if (!isLoaded) return <View style={[s.center, { backgroundColor: colors.background }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!isSignedIn) return <Redirect href={'/(auth)/sign-in' as any} />;

  if (adminDenied) {
    return (
      <View style={[s.center, { backgroundColor: colors.background, padding: 28 }]}>
        <Text style={[s.title, { color: colors.foreground }]}>Acesso administrativo não autorizado</Text>
        <Text style={[s.message, { color: colors.mutedForeground }]}>Esta área está disponível somente para a conta administradora autorizada.</Text>
        <TouchableOpacity style={[s.button, { backgroundColor: colors.primary }]} onPress={() => router.replace('/(tabs)' as any)}>
          <Text style={[s.buttonText, { color: colors.primaryForeground }]}>Continuar como consumidor</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <View style={[s.center, { backgroundColor: colors.background }]}><ActivityIndicator color={colors.primary} size="large" /></View>;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  title: { textAlign: 'center', fontSize: 21, fontFamily: 'Inter_700Bold' },
  message: { textAlign: 'center', fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular' },
  button: { marginTop: 8, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14 },
  buttonText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
});
