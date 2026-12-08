import React, { useState } from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useSignUp } from '@clerk/expo';
import { AuthButton, AuthError, AuthField, AuthShell } from '@/components/AuthUI';
import { useColors } from '@/hooks/useColors';

export default function SignUpScreen() {
  const { signUp, fetchStatus } = useSignUp();
  const router = useRouter();
  const colors = useColors();
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const verifying = signUp.status === 'missing_requirements' && signUp.unverifiedFields.includes('email_address') && signUp.missingFields.length === 0;

  const createAccount = async () => {
    setError('');
    try {
      const { error: createError } = await signUp.password({ emailAddress, password });
      if (createError) {
        setError('Não foi possível criar a conta. Confira os dados e tente novamente.');
        return;
      }
      const { error: sendError } = await signUp.verifications.sendEmailCode();
      if (sendError) setError('Não foi possível enviar o código de confirmação.');
    } catch {
      setError('Não foi possível criar sua conta agora. Tente novamente.');
    }
  };

  const verifyEmail = async () => {
    setError('');
    try {
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({ code });
      if (verifyError) {
        setError('Código inválido ou expirado. Confira a mensagem enviada por e-mail.');
        return;
      }
      if (signUp.status === 'complete') {
        await signUp.finalize();
        router.replace('/');
      } else {
        setError('Ainda faltam etapas para concluir o cadastro.');
      }
    } catch {
      setError('Não foi possível validar o código. Tente novamente.');
    }
  };

  return (
    <AuthShell
      title={verifying ? 'Confirme seu e-mail' : 'Criar conta'}
      subtitle={verifying ? 'Enviamos um código de confirmação para seu e-mail.' : 'Seu espaço pessoal para organizar a vida.'}
    >
      <AuthError message={error} />
      {verifying ? (
        <>
          <AuthField value={code} onChangeText={setCode} placeholder="Código de confirmação" keyboardType="number-pad" />
          <AuthButton title="Confirmar e-mail" onPress={verifyEmail} loading={fetchStatus === 'fetching'} disabled={!code.trim()} />
          <AuthButton title="Enviar outro código" onPress={() => { void signUp.verifications.sendEmailCode(); }} secondary />
        </>
      ) : (
        <>
          <AuthField value={emailAddress} onChangeText={setEmailAddress} placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <AuthField value={password} onChangeText={setPassword} placeholder="Crie uma senha" secureTextEntry autoComplete="new-password" />
          <AuthButton title="Criar conta" onPress={createAccount} loading={fetchStatus === 'fetching'} disabled={!emailAddress || password.length < 8} />
          <Text style={[s.hint, { color: colors.mutedForeground }]}>A senha deve ter pelo menos 8 caracteres.</Text>
          <Link href={'/(auth)/sign-in' as any} asChild>
            <TouchableOpacity style={s.footerLink}><Text style={[s.footerText, { color: colors.mutedForeground }]}>Já tem conta? </Text><Text style={[s.linkText, { color: colors.primary }]}>Entrar</Text></TouchableOpacity>
          </Link>
        </>
      )}
    </AuthShell>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: 12, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  footerLink: { flexDirection: 'row', justifyContent: 'center', paddingVertical: 8 },
  footerText: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  linkText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
});
