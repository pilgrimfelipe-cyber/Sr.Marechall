import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Switch, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import { MarechalImage, marechalPoseForVpn } from '@/components/MarechalImage';
import { useApp } from '@/context/AppContext';
import { useVpn } from '@/context/VpnContext';

export default function ProtectionScreen() {
  const colors = useColors();
  const router = useRouter();
  const vpn = useVpn();
  const { protectionSettings, updateProtectionSettings } = useApp();

  const [contactName, setContactName] = useState(protectionSettings.trustedContactName);
  const [contactEmail, setContactEmail] = useState(protectionSettings.trustedContactEmail);
  const [saved, setSaved] = useState(false);

  const warningColor = colors.warning;
  const successColor = colors.success;

  const handleToggleProtection = (val: boolean) => {
    if (!val && protectionSettings.enabled && protectionSettings.trustedContactEmail) {
      Alert.alert(
        'Desativar Proteção',
        `O aviso automático por e-mail ainda não está configurado nesta versão. A proteção será desativada sem enviar uma mensagem. Deseja continuar?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Desativar', style: 'destructive', onPress: () => {
              updateProtectionSettings({ enabled: false, filterContent: false });
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            }
          },
        ]
      );
    } else {
      updateProtectionSettings({ enabled: val, ...(val ? {} : { filterContent: false }) });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const handleSaveContact = () => {
    updateProtectionSettings({ trustedContactName: contactName.trim(), trustedContactEmail: contactEmail.trim() });
    setSaved(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Proteção Digital', headerBackTitle: 'Voltar', headerStyle: { backgroundColor: colors.background }, headerTitleStyle: { color: colors.foreground }, headerTintColor: colors.primary }} />
      <ScrollView style={[s.root, { backgroundColor: colors.background }]} contentContainerStyle={s.content}>

        {/* Marechal Queque — mesma regra da VPN: bravo no Hard, reverência
            no Mid/Low, pose padrão com a VPN desligada. */}
        <View style={[s.marechalBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <MarechalImage pose={marechalPoseForVpn(vpn.running, vpn.level)} size={72} />
          <View style={s.marechalBannerText}>
            <Text style={[s.marechalBannerTitle, { color: colors.foreground }]}>
              {vpn.running && vpn.level === 'hard'
                ? 'Modo Hard — agora o negócio é sério'
                : vpn.running
                  ? 'O Marechal está protegendo você'
                  : 'O Marechal está de prontidão'}
            </Text>
            <Text style={[s.marechalBannerSub, { color: colors.mutedForeground }]}>
              {vpn.running
                ? 'A VPN local bloqueia sites adultos no DNS deste aparelho.'
                : 'Configure a VPN e o contato de confiança nesta tela.'}
            </Text>
          </View>
        </View>

        {/* Aviso */}
        <View style={[s.notice, { backgroundColor: warningColor + '18', borderColor: warningColor + '40' }]}>
          <Ionicons name="shield-checkmark" size={20} color={warningColor} />
          <Text style={[s.noticeText, { color: colors.foreground }]}>
            Quando ativada, a proteção pode filtrar respostas da IA. A VPN local bloqueia sites adultos no DNS — configure na tela da VPN.
          </Text>
        </View>

        {/* VPN local */}
        <Text style={[s.section, { color: colors.foreground }]}>VPN — Bloqueio de sites</Text>
        <TouchableOpacity
          style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push('/protection-vpn' as never)}
        >
          <SettingRow
            icon={vpn.running ? 'shield-checkmark' : 'shield-outline'}
            iconColor={vpn.running ? successColor : colors.mutedForeground}
            title={vpn.running ? 'VPN ativa — protegido' : 'VPN local'}
            subtitle={
              !vpn.supported
                ? 'Disponível apenas no APK / dev build'
                : vpn.running
                  ? `${vpn.blockedCount} bloqueio(s) · nível ${vpn.level}`
                  : 'Bloqueia sites adultos no DNS deste aparelho'
            }
            colors={colors}
            right={<Ionicons name="chevron-forward" size={20} color={colors.mutedForeground} />}
          />
        </TouchableOpacity>

        {/* Toggles */}
        <Text style={[s.section, { color: colors.foreground }]}>Configurações</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <SettingRow
            icon="shield"
            iconColor={protectionSettings.enabled ? successColor : colors.mutedForeground}
            title="Proteção Ativa"
            subtitle="Ativa o filtro de conteúdo da IA"
            colors={colors}
            right={
              <Switch
                value={protectionSettings.enabled}
                onValueChange={handleToggleProtection}
                trackColor={{ false: colors.muted, true: colors.primary + '80' }}
                thumbColor={protectionSettings.enabled ? colors.primary : '#f4f3f4'}
              />
            }
          />
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <SettingRow
            icon="eye-off"
            iconColor={protectionSettings.filterContent ? successColor : colors.mutedForeground}
            title="Filtrar Conteúdo na IA"
            subtitle="Bloquear conteúdo adulto e inapropriado nas respostas da IA"
            colors={colors}
            right={
              <Switch
                value={protectionSettings.filterContent}
                onValueChange={val => { updateProtectionSettings({ filterContent: val, enabled: val || protectionSettings.enabled }); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                trackColor={{ false: colors.muted, true: colors.primary + '80' }}
                thumbColor={protectionSettings.filterContent ? colors.primary : '#f4f3f4'}
              />
            }
          />
        </View>

        {/* Contato de confiança */}
        <Text style={[s.section, { color: colors.foreground }]}>Contato de Confiança</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.hint, { color: colors.mutedForeground }]}>
            Você pode registrar um contato para referência. O envio automático de avisos por e-mail ainda exige um serviço externo, não configurado nesta versão.
          </Text>
          <TextInput
            style={[s.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="Nome do contato"
            placeholderTextColor={colors.mutedForeground}
            value={contactName}
            onChangeText={setContactName}
            maxLength={60}
          />
          <TextInput
            style={[s.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="E-mail do contato"
            placeholderTextColor={colors.mutedForeground}
            value={contactEmail}
            onChangeText={setContactEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            maxLength={120}
          />
          <TouchableOpacity
            style={[s.saveBtn, { backgroundColor: saved ? successColor : colors.primary }]}
            onPress={handleSaveContact}
          >
            <Ionicons name={saved ? 'checkmark' : 'save-outline'} size={18} color={colors.primaryForeground} />
            <Text style={[s.saveBtnText, { color: colors.primaryForeground }]}>{saved ? 'Salvo!' : 'Salvar Contato'}</Text>
          </TouchableOpacity>
        </View>

        {/* Limitações */}
        <Text style={[s.section, { color: colors.foreground }]}>Informações</Text>
        <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {[
            { icon: protectionSettings.enabled && protectionSettings.filterContent ? 'checkmark-circle' : 'information-circle', color: protectionSettings.enabled && protectionSettings.filterContent ? successColor : warningColor, text: protectionSettings.enabled && protectionSettings.filterContent ? 'Filtro de conteúdo da IA está ativo' : 'Filtro de conteúdo da IA está desativado' },
            { icon: 'information-circle', color: warningColor, text: 'Aviso automático ao contato ainda não está configurado' },
            { icon: 'information-circle', color: warningColor, text: vpn.supported ? (vpn.running ? 'VPN local ativa — bloqueando sites adultos no DNS' : 'VPN local pronta — desligada no momento') : 'VPN local disponível apenas no APK / dev build (não no Expo Go)' },
          ].map((item, i) => (
            <View key={i} style={[s.infoRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <Ionicons name={item.icon as any} size={18} color={item.color} />
              <Text style={[s.infoText, { color: colors.foreground }]}>{item.text}</Text>
            </View>
          ))}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </>
  );
}

function SettingRow({ icon, iconColor, title, subtitle, colors, right }: {
  icon: string; iconColor: string; title: string; subtitle: string;
  colors: ReturnType<typeof useColors>; right: React.ReactNode;
}) {
  return (
    <View style={sr.row}>
      <View style={[sr.iconBox, { backgroundColor: iconColor + '20' }]}>
        <Ionicons name={icon as any} size={18} color={iconColor} />
      </View>
      <View style={sr.info}>
        <Text style={[sr.title, { color: colors.foreground }]}>{title}</Text>
        <Text style={[sr.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>
      </View>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  root:       { flex: 1 },
  content:    { padding: 16 },
  marechalBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 16 },
  marechalBannerText: { flex: 1, gap: 4 },
  marechalBannerTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  marechalBannerSub: { fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  notice:     { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, alignItems: 'flex-start', marginBottom: 20 },
  noticeText: { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
  section:    { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 10, marginTop: 8 },
  card:       { borderRadius: 16, borderWidth: 1, padding: 14, gap: 12, marginBottom: 8 },
  divider:    { height: 1, marginHorizontal: -14 },
  hint:       { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 20 },
  input:      { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'Inter_400Regular' },
  saveBtn:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14 },
  saveBtnText:{ fontSize: 15, fontFamily: 'Inter_600SemiBold', color: '#fff' },
  infoRow:    { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 10 },
  infoText:   { flex: 1, fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 20 },
});

const sr = StyleSheet.create({
  row:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  iconBox: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  info:    { flex: 1, gap: 2 },
  title:   { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  subtitle:{ fontSize: 12, fontFamily: 'Inter_400Regular' },
});
