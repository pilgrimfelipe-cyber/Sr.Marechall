import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@clerk/expo';
import { useLocalSearchParams } from 'expo-router';
// @ts-ignore — expo/fetch provides getReader() support on all platforms
import { fetch } from 'expo/fetch';
import { useColors } from '@/hooks/useColors';
import { useApp, generateId } from '@/context/AppContext';
import {
  getListPersonalRecordsQueryKey,
  useListPersonalRecords,
  type PersonalRecord,
} from '@workspace/api-client-react';
import { formatDateBR } from '@/utils/locale';

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

const BOAS_VINDAS: Message = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Olá! Sou o Assistente Sr.Marechal — seu assistente pessoal inteligente. Posso te ajudar a organizar sua vida, refletir sobre seus hábitos, trabalhar suas metas e pensar com mais clareza. O que você gostaria de explorar hoje?',
  timestamp: new Date().toISOString(),
};

// A IA está desligada neste APK de teste: sem EXPO_PUBLIC_AI_ENABLED=true,
// a tela não deve buscar registros nem chamar o servidor de IA.
const AI_ENABLED = process.env['EXPO_PUBLIC_AI_ENABLED'] === 'true';
const AI_DISABLED_MESSAGE =
  'A IA está desligada neste APK de teste. Para ligar, configure EXPO_PUBLIC_DOMAIN e EXPO_PUBLIC_AI_ENABLED=true no build.';

// ─── Tela ─────────────────────────────────────────────────────────────────────

export default function AIScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { userId, getToken } = useAuth();
  const { buildAIContext, protectionSettings, profile, updateProfile } = useApp();
  const { prompt: emergencyPrompt, promptId } = useLocalSearchParams<{ prompt?: string; promptId?: string }>();

  const [messages, setMessages] = useState<Message[]>([BOAS_VINDAS]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [hasLoadedMessages, setHasLoadedMessages] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const handledPromptRef = useRef<string | null>(null);
  const loadedStorageKeyRef = useRef<string | null>(null);
  const storageKey = `@pm/accounts/${encodeURIComponent(userId ?? 'signed-out')}/ai_messages`;
  const shareContext = Boolean(profile.aiContextSharingEnabled);
  const domain = process.env['EXPO_PUBLIC_DOMAIN'] ?? '';
  const aiUnavailable = !AI_ENABLED || !domain;
  const personalRecordsQuery = useListPersonalRecords(undefined, {
    // Com a IA desligada, não há motivo para buscar registros pessoais:
    // a busca só existe para montar o contexto enviado à IA.
    query: { enabled: AI_ENABLED && shareContext, queryKey: getListPersonalRecordsQueryKey() },
  });

  const topPad = Platform.OS === 'web' ? 67 : insets.top;
  const successColor = colors.success;

  // Carregar mensagens salvas
  useEffect(() => {
    let active = true;
    loadedStorageKeyRef.current = null;
    setHasLoadedMessages(false);
    AsyncStorage.getItem(storageKey).then((json) => {
      if (!active) return;
      if (json) {
        const saved = JSON.parse(json) as Message[];
        if (saved.length > 0) setMessages(saved);
      } else {
        setMessages([BOAS_VINDAS]);
      }
      loadedStorageKeyRef.current = storageKey;
      setHasLoadedMessages(true);
    }).catch(() => {
      if (!active) return;
      setMessages([BOAS_VINDAS]);
      loadedStorageKeyRef.current = storageKey;
      setHasLoadedMessages(true);
    });
    return () => { active = false; };
  }, [storageKey]);

  // Persistir apenas após carregar a conta certa e ao fim da resposta.
  useEffect(() => {
    if (!hasLoadedMessages || loadedStorageKeyRef.current !== storageKey || isStreaming) return;
    if (messages.length > 1 || messages[0]?.id !== 'welcome') {
      void AsyncStorage.setItem(storageKey, JSON.stringify(messages.slice(-100))).catch(() => {
        console.warn('Não foi possível salvar a conversa neste aparelho.');
      });
    }
  }, [messages, storageKey, hasLoadedMessages, isStreaming]);

  const buildRecordsContext = useCallback((records: PersonalRecord[]) => {
    const labels: Record<string, string> = {
      task: 'Tarefa',
      project: 'Projeto',
      event: 'Compromisso',
      discipline: 'Disciplina',
      study: 'Estudo',
      health: 'Saúde',
      memory: 'Memória',
    };
    return records.slice(0, 40).map((record) => {
      const parts = [
        `${labels[record.kind] ?? 'Registro'}: ${record.title}`,
        record.date ? `Data: ${formatDateBR(record.date)}` : '',
        record.status ? `Situação: ${{ open: 'em aberto', done: 'concluído', cancelled: 'cancelado' }[record.status] ?? record.status}` : '',
        record.category ? `Categoria: ${record.category}` : '',
        record.description ? `Detalhes: ${record.description.slice(0, 240)}` : '',
      ].filter(Boolean);
      return `- ${parts.join(' | ')}`;
    }).join('\n').slice(0, 5000);
  }, []);

  const sendMessage = useCallback(async (messageText: string) => {
    const text = messageText.trim();
    if (!text || isStreaming || !hasLoadedMessages) return;

    const userMsg: Message = { id: generateId(), role: 'user', content: text, timestamp: new Date().toISOString() };
    const asstId = generateId();
    const asstMsg: Message = { id: asstId, role: 'assistant', content: '', timestamp: new Date().toISOString() };
    const priorMessages = messages.filter((message) => message.id !== 'welcome' && message.content.trim());
    const conversationForRequest = [...priorMessages, userMsg].slice(-40);
    const conversationForStorage = [...priorMessages, userMsg].slice(-100);

    setMessages((prev) => [...prev, userMsg, asstMsg]);
    setInput('');
    setIsStreaming(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await AsyncStorage.setItem(storageKey, JSON.stringify(conversationForStorage)).catch(() => {
      console.warn('Não foi possível salvar sua mensagem neste aparelho.');
    });
    let assistantContent = '';

    try {
      const token = await getToken();
      const chatMessages = conversationForRequest.map((m) => ({ role: m.role, content: m.content }));
      const context = shareContext
        ? [buildAIContext(), buildRecordsContext(personalRecordsQuery.data?.records ?? [])]
            .filter(Boolean)
            .join('\n')
            .slice(0, 12_000)
        : undefined;

      if (!AI_ENABLED || !domain) {
        assistantContent = AI_DISABLED_MESSAGE;
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, content: assistantContent } : m)),
        );
        setIsStreaming(false);
        return;
      }
      const resp = await fetch(`https://${domain}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          messages: chatMessages,
          context,
          includePersonalContext: shareContext,
          filterContent: protectionSettings.filterContent,
        }),
      });

      if (!resp.ok) {
        const errorBody = await resp.json().catch(() => null) as { error?: string } | null;
        throw new Error(errorBody?.error ?? `O serviço respondeu com o código ${resp.status}.`);
      }

      const reader = (resp.body as ReadableStream<Uint8Array> | null)?.getReader();
      if (!reader) throw new Error('Não foi possível iniciar a resposta da IA.');

      const decoder = new TextDecoder();
      let buffer = '';
      const processEvent = (eventText: string) => {
        const dataLine = eventText.split(/\r?\n/).find((line) => line.startsWith('data: '));
        if (!dataLine) return;
        try {
          const data = JSON.parse(dataLine.slice(6)) as { content?: string; error?: string };
          if (data.content) {
            assistantContent += data.content;
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: assistantContent } : m)),
            );
          } else if (data.error) {
            assistantContent = data.error;
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: assistantContent } : m)),
            );
          }
        } catch {
          // Eventos incompletos ou malformados não devem encerrar a conversa.
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) processEvent(part);
      }
      if (buffer.trim()) processEvent(buffer);
      if (!assistantContent) {
        assistantContent = 'A IA não retornou uma resposta. Tente enviar a mensagem novamente.';
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, content: assistantContent } : m)),
        );
      }
    } catch (err) {
      assistantContent = err instanceof Error
        ? err.message
        : 'Não foi possível conectar à IA. Verifique sua conexão.';
      setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, content: assistantContent } : m)));
    } finally {
      if (assistantContent) {
        const finalConversation = [...conversationForStorage, { ...asstMsg, content: assistantContent }].slice(-100);
        void AsyncStorage.setItem(storageKey, JSON.stringify(finalConversation)).catch(() => {
          console.warn('Não foi possível salvar a resposta neste aparelho.');
        });
      }
      setIsStreaming(false);
    }
  }, [
    isStreaming,
    hasLoadedMessages,
    messages,
    storageKey,
    getToken,
    shareContext,
    buildAIContext,
    buildRecordsContext,
    personalRecordsQuery.data?.records,
    protectionSettings.filterContent,
    domain,
  ]);

  const handleSend = useCallback(() => {
    void sendMessage(input);
  }, [sendMessage, input]);

  useEffect(() => {
    if (!hasLoadedMessages || typeof emergencyPrompt !== 'string' || !emergencyPrompt.trim()) return;
    const promptKey = typeof promptId === 'string' ? promptId : emergencyPrompt;
    if (handledPromptRef.current === promptKey) return;
    handledPromptRef.current = promptKey;
    void sendMessage(emergencyPrompt);
  }, [hasLoadedMessages, emergencyPrompt, promptId, sendMessage]);

  const handleClear = useCallback(() => {
    setMessages([BOAS_VINDAS]);
    void AsyncStorage.removeItem(storageKey).catch(() => {
      console.warn('Não foi possível limpar a conversa salva neste aparelho.');
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [storageKey]);

  const isLastStreaming =
    isStreaming && messages[messages.length - 1]?.content === '';

  // Mais recente primeiro para FlatList invertida (mais recente aparece embaixo)
  const reversed = [...messages].reverse();

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      {/* Cabeçalho */}
      <View style={[s.header, { paddingTop: topPad + 10, borderBottomColor: colors.border }]}>
        <View style={s.headerLeft}>
          <View style={[s.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40' }]}>
            <Ionicons name="sparkles" size={20} color={colors.primary} />
          </View>
          <View>
            <Text style={[s.headerTitle, { color: colors.foreground }]}>Assistente Sr.Marechal</Text>
            <Text style={[s.headerSub, { color: isStreaming ? successColor : colors.mutedForeground }]}>
              {isStreaming ? 'Pensando...' : 'Disponível'}
            </Text>
          </View>
        </View>
        <TouchableOpacity onPress={handleClear} disabled={isStreaming} hitSlop={8} activeOpacity={0.7}>
          <Ionicons name="trash-outline" size={20} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView behavior="padding" style={s.flex} keyboardVerticalOffset={0}>
        {aiUnavailable && (
          <View style={[s.aiOffBanner, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <Ionicons name="information-circle-outline" size={17} color={colors.mutedForeground} />
            <Text style={[s.aiOffText, { color: colors.mutedForeground }]}>{AI_DISABLED_MESSAGE}</Text>
          </View>
        )}
        <View style={[s.privacyCard, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={s.privacyText}>
            <Text style={[s.privacyTitle, { color: colors.foreground }]}>Contexto pessoal para a IA</Text>
            <Text style={[s.privacyHint, { color: colors.mutedForeground }]}>
              {shareContext
                ? 'Hábitos, metas, diário e registros podem ser enviados para personalizar respostas.'
                : 'Desativado. A IA recebe apenas esta conversa.'}
            </Text>
            {shareContext && personalRecordsQuery.isError && (
              <Text style={[s.privacyHint, { color: colors.destructive }]}>
                Não foi possível carregar seus registros para esta conversa.
              </Text>
            )}
          </View>
          <Switch
            accessibilityRole="switch"
            accessibilityLabel="Permitir contexto pessoal nas respostas da IA"
            value={shareContext}
            onValueChange={(value) => updateProfile({ aiContextSharingEnabled: value })}
            trackColor={{ false: colors.muted, true: colors.primary + '80' }}
            thumbColor={shareContext ? colors.primary : '#f4f3f4'}
          />
        </View>
        <FlatList
          data={reversed}
          keyExtractor={(m) => m.id}
          inverted
          renderItem={({ item }) => <MessageBubble message={item} colors={colors} />}
          contentContainerStyle={s.list}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={isLastStreaming ? <TypingIndicator colors={colors} /> : null}
        />

        <View
          style={[
            s.bar,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
              paddingBottom: Platform.OS === 'web' ? 34 : insets.bottom + 8,
            },
          ]}
        >
          <View style={[s.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              ref={inputRef}
              style={[s.input, { color: colors.foreground }]}
              placeholder="Pergunte qualquer coisa..."
              placeholderTextColor={colors.mutedForeground}
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={2000}
              returnKeyType="send"
              blurOnSubmit
              onSubmitEditing={handleSend}
            />
            <TouchableOpacity
              onPress={handleSend}
              disabled={!input.trim() || isStreaming}
              activeOpacity={0.8}
              style={[s.sendBtn, { backgroundColor: input.trim() && !isStreaming ? colors.primary : colors.muted }]}
            >
              {isStreaming ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Ionicons name="arrow-up" size={18} color={colors.primaryForeground} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function MessageBubble({ message, colors }: { message: Message; colors: ReturnType<typeof useColors> }) {
  const isUser = message.role === 'user';
  return (
    <View style={[bubble.row, isUser && bubble.rowUser]}>
      {!isUser && (
        <View style={[bubble.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40' }]}>
          <Ionicons name="sparkles" size={13} color={colors.primary} />
        </View>
      )}
      <View
        style={[
          bubble.box,
          {
            backgroundColor: isUser ? colors.primary : colors.card,
            borderColor: isUser ? 'transparent' : colors.border,
            maxWidth: '78%',
          },
        ]}
      >
        <Text style={[bubble.text, { color: isUser ? colors.primaryForeground : colors.foreground }]}>
          {message.content || ' '}
        </Text>
      </View>
    </View>
  );
}

function TypingIndicator({ colors }: { colors: ReturnType<typeof useColors> }) {
  return (
    <View style={bubble.row}>
      <View style={[bubble.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40' }]}>
        <Ionicons name="sparkles" size={13} color={colors.primary} />
      </View>
      <View style={[bubble.box, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <ActivityIndicator size="small" color={colors.mutedForeground} />
      </View>
    </View>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  headerTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  headerSub: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 1 },
  aiOffBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  aiOffText: { flex: 1, fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  privacyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  privacyText: { flex: 1, gap: 3 },
  privacyTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  privacyHint: { fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 15 },
  list: { paddingHorizontal: 14, paddingVertical: 12 },
  bar: { borderTopWidth: 1, paddingHorizontal: 12, paddingTop: 10 },
  inputWrap: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, borderWidth: 1, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, gap: 8 },
  input: { flex: 1, fontSize: 15, fontFamily: 'Inter_400Regular', maxHeight: 120, paddingTop: 4, paddingBottom: 4 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});

const bubble = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 12, gap: 8 },
  rowUser: { flexDirection: 'row-reverse' },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  box: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1 },
  text: { fontSize: 15, fontFamily: 'Inter_400Regular', lineHeight: 22 },
});
