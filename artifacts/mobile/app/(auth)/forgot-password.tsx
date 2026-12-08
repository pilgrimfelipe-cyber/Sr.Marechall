import React, { useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useSignIn } from '@clerk/expo';
import { AuthButton, AuthError, AuthField, AuthShell } from '@/components/AuthUI';
import { useColors } from '@/hooks/useColors';

export default function ForgotPasswordScreen() {
  const { signIn, fetchStatus } = useSignIn();
  const router = useRouter();
  const colors = useColors();
  const [emailAddress, setEmailAddress] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState('');

  const sendCode = async () => {
    setError('');
    try {
      const { error: createError } = await signIn.create({ identifier: emailAddress });
      if (createError) {
        setError('Não foi possível iniciar a recuperação. Confira o e-mail informado.');
        return;
      }
      const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
      if (sendError) {
        setError('Não foi possível enviar o código de recuperação.');
        return;
      }
      setCodeSent(true);
    } catch {
      setError('Não foi possível iniciar a recuperação agora. Tente novamente.');
    }
  };

  const verifyCode = async () => {
    setError('');
    try {
      const { error: verifyError } = await signIn.resetPasswordEmailCode.verifyCode({ code });
      if (verifyError) setError('Código inválido ou expirado. Confira a mensagem enviada por e-mail.');
    } catch {
      setError('Não foi possível validar o código.');
    }
  };

  const submitPassword = async () => {
    setError('');
    try {
      const { error: passwordError } = await signIn.resetPasswordEmailCode.submitPassword({
        password,
        signOutOfOtherSessions: true,
      });
      if (passwordError) {
        setError('Não foi possível atualizar a senha. Verifique os requisitos e tente novamente.');
        return;
      }
      if (signIn.status === 'complete') {
        await signIn.finalize();
        router.replace('/');
      }
    } catch {
      setError('Não foi possível atualizar a senha agora.');
    }
  };

  const needsNewPassword = signIn.status === 'needs_new_password';

  return (
    <AuthShell
      title={needsNewPassword ? 'Nova senha' : codeSent ? 'Código de recuperação' : 'Recuperar senha'}
      subtitle={needsNewPassword ? 'Escolha uma senha nova para sua conta.' : codeSent ? 'Digite o código enviado para seu e-mail.' : 'Vamos enviar um código para redefinir sua senha.'}
    >
      <AuthError message={error} />
      {needsNewPassword ? (
        <>
          <AuthField value={password} onChangeText={setPassword} placeholder="Nova senha" secureTextEntry autoComplete="new-password" />
          <AuthButton title="Salvar nova senha" onPress={submitPassword} loading={fetchStatus === 'fetching'} disabled={password.length < 8} />
        </>
      ) : codeSent ? (
        <>
          <AuthField value={code} onChangeText={setCode} placeholder="Código recebido por e-mail" keyboardType="number-pad" />
          <AuthButton title="Validar código" onPress={verifyCode} loading={fetchStatus === 'fetching'} disabled={!code.trim()} />
          <AuthButton title="Enviar outro código" onPress={() => { void signIn.resetPasswordEmailCode.sendCode(); }} secondary />
        </>
      ) : (
        <>
          <AuthField value={emailAddress} onChangeText={setEmailAddress} placeholder="E-mail da sua conta" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <AuthButton title="Enviar código" onPress={sendCode} loading={fetchStatus === 'fetching'} disabled={!emailAddress} />
        </>
      )}
      <Link href={'/(auth)/sign-in' as any} asChild>
        <Text style={[s.link, { color: colors.primary }]}>Voltar para entrar</Text>
      </Link>
    </AuthShell>
  );
}

const s = StyleSheet.create({
  link: { fontSize: 13, fontFamily: 'Inter_600SemiBold', textAlign: 'center', padding: 8 },
});
