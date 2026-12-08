import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useSignIn, useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { AuthButton, AuthError, AuthField, AuthShell } from '@/components/AuthUI';
import { useColors } from '@/hooks/useColors';

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  const { signIn, fetchStatus } = useSignIn();
  const { startSSOFlow } = useSSO();
  const router = useRouter();
  const colors = useColors();
  const [mode, setMode] = useState<'consumer' | 'admin'>('consumer');
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [error, setError] = useState('');
  const [isGoogleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => { void WebBrowser.coolDownAsync(); };
  }, []);

  const finishLogin = useCallback(async () => {
    await signIn.finalize();
    router.replace(mode === 'admin' ? '/?mode=admin' : '/');
  }, [mode, router, signIn]);

  const handlePasswordSignIn = async () => {
    setError('');
    try {
      const { error: requestError } = await signIn.password({ emailAddress, password });
      if (requestError) {
        setError('Não foi possível entrar. Confira seu e-mail e sua senha.');
        return;
      }
      if (signIn.status === 'complete') {
        await finishLogin();
      } else if (signIn.status === 'needs_client_trust') {
        await signIn.mfa.sendEmailCode();
      } else if (signIn.status === 'needs_second_factor') {
        setError('Sua conta exige uma segunda etapa de verificação não configurada neste acesso.');
      }
    } catch {
      setError('Não foi possível entrar agora. Tente novamente.');
    }
  };

  const handleVerifyCode = async () => {
    setError('');
    try {
      const { error: verifyError } = await signIn.mfa.verifyEmailCode({ code: verificationCode });
      if (verifyError) {
        setError('Código inválido ou expirado. Confira a mensagem enviada por e-mail.');
        return;
      }
      if (signIn.status === 'complete') await finishLogin();
    } catch {
      setError('Não foi possível validar o código. Tente novamente.');
    }
  };

  const handleGoogle = async () => {
    setError('');
    setGoogleBusy(true);
    try {
      const { createdSessionId, setActive } = await startSSOFlow({
        strategy: 'oauth_google',
        redirectUrl: AuthSession.makeRedirectUri({ scheme: 'mobile' }),
      });
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        router.replace(mode === 'admin' ? '/?mode=admin' : '/');
      } else {
        setError('Não foi possível concluir o acesso pelo Google. Tente novamente.');
      }
    } catch {
      setError('A entrada pelo Google não foi concluída. Verifique a configuração do provedor.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const verifying = signIn.status === 'needs_client_trust';

  return (
    <AuthShell
      title={verifying ? 'Confirme seu acesso' : mode === 'admin' ? 'Acesso à manutenção' : 'Boas-vindas'}
      subtitle={verifying ? 'Digite o código enviado para seu e-mail.' : mode === 'admin' ? 'Área de manutenção restrita à conta autorizada.' : 'Entre ou crie sua conta para continuar.'}
    >
      {!verifying && (
        <View style={[s.modeRow, { backgroundColor: colors.muted }]}>
          <TouchableOpacity style={[s.modeBtn, mode === 'consumer' && { backgroundColor: colors.primary }]} onPress={() => setMode('consumer')}>
            <Text style={[s.modeText, { color: mode === 'consumer' ? colors.primaryForeground : colors.mutedForeground }]}>Consumidor</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.modeBtn, mode === 'admin' && { backgroundColor: colors.primary }]} onPress={() => setMode('admin')}>
            <Text style={[s.modeText, { color: mode === 'admin' ? colors.primaryForeground : colors.mutedForeground }]}>Administrador / desenvolvedor</Text>
          </TouchableOpacity>
        </View>
      )}

      <AuthError message={error} />

      {verifying ? (
        <>
          <AuthField value={verificationCode} onChangeText={setVerificationCode} placeholder="Código de verificação" keyboardType="number-pad" />
          <AuthButton title="Confirmar código" onPress={handleVerifyCode} loading={fetchStatus === 'fetching'} disabled={!verificationCode.trim()} />
          <AuthButton title="Enviar outro código" onPress={() => { void signIn.mfa.sendEmailCode(); }} secondary />
          <AuthButton title="Voltar" onPress={() => { signIn.reset(); }} secondary />
        </>
      ) : (
        <>
          <AuthField value={emailAddress} onChangeText={setEmailAddress} placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <AuthField value={password} onChangeText={setPassword} placeholder="Senha" secureTextEntry autoComplete="password" />
          <Link href={'/(auth)/forgot-password' as any} asChild>
            <TouchableOpacity style={s.forgotLink}><Text style={[s.linkText, { color: colors.primary }]}>Esqueci minha senha</Text></TouchableOpacity>
          </Link>
          <AuthButton title={mode === 'admin' ? 'Entrar na manutenção' : 'Entrar'} onPress={handlePasswordSignIn} loading={fetchStatus === 'fetching'} disabled={!emailAddress || !password} />
          <Text style={[s.or, { color: colors.mutedForeground }]}>ou</Text>
          <AuthButton title="Continuar com Google" onPress={handleGoogle} loading={isGoogleBusy} secondary icon="logo-google" />
          {mode === 'consumer' && (
            <Link href={'/(auth)/sign-up' as any} asChild>
              <TouchableOpacity style={s.footerLink}><Text style={[s.footerText, { color: colors.mutedForeground }]}>Ainda não tem conta? </Text><Text style={[s.linkText, { color: colors.primary }]}>Criar conta</Text></TouchableOpacity>
            </Link>
          )}
        </>
      )}
    </AuthShell>
  );
}

const s = StyleSheet.create({
  modeRow: { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 4 },
  modeBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  modeText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  forgotLink: { alignSelf: 'flex-end', paddingVertical: 2 },
  linkText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  or: { textAlign: 'center', fontSize: 12, fontFamily: 'Inter_400Regular' },
  footerLink: { flexDirection: 'row', justifyContent: 'center', paddingVertical: 8 },
  footerText: { fontSize: 13, fontFamily: 'Inter_400Regular' },
});
