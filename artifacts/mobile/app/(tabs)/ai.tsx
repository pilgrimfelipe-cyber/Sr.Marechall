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
  Animated,
  Image,
  Switch,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@clerk/expo';
import { useLocalSearchParams } from 'expo-router';
// @ts-ignore — expo/fetch provides getReader() support on all platforms
import { fetch } from 'expo/fetch';
import { useColors } from '@/hooks/useColors';
import { MarechalImage, MARECHAL_STICKERS, pickStickerForIntent, stickerIntentForText, stickerReactionFor, type MarechalPose, type MarechalSticker } from '@/components/MarechalImage';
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
  // Figurinha do Marechal Queque anexada à mensagem (estilo novo).
  sticker?: MarechalPose;
  // Foto anexada pelo usuário na caixa de upload (só fica na conversa).
  imageUri?: string;
}

const BOAS_VINDAS: Message = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Olá! Sou o Marechal Queque — seu assistente pessoal inteligente. Posso te ajudar a organizar sua vida, refletir sobre seus hábitos, trabalhar suas metas e pensar com mais clareza. O que você gostaria de explorar hoje?',
  timestamp: new Date().toISOString(),
  sticker: 'novoAcenando',
};

// A IA está desligada neste APK de teste: sem EXPO_PUBLIC_AI_ENABLED=true,
// a tela não deve buscar registros nem chamar o servidor de IA.
const AI_ENABLED = process.env['EXPO_PUBLIC_AI_ENABLED'] === 'true';
const AI_DISABLED_MESSAGE =
  'A IA está desligada neste APK de teste. Para ligar, configure EXPO_PUBLIC_DOMAIN e EXPO_PUBLIC_AI_ENABLED=true no build.';

// ─── Tela ─────────────────────────────────────────────────────────────────────

export default function AIScreen() {
  // Gamer Discipline UI: a paleta nova ainda não está em constants/colors.ts
  // (outro agente está colocando os tokens lá), então os valores hex são
  // aplicados por cima do tema aqui.
  const baseColors = useColors();
  const colors = {
    ...baseColors,
    background: '#0D1021',
    card: '#171B34',
    border: '#262C52',
    primary: '#6C5CE7',
    primaryForeground: '#FFFFFF',
    foreground: '#EDEEFF',
    mutedForeground: '#9AA3C7',
    muted: '#232849',
    accent: '#00D2FF',
    success: '#10B981',
    warning: '#F5B841',
    destructive: '#FF4757',
  };
  const insets = useSafeAreaInsets();
  const { userId, getToken } = useAuth();
  const { buildAIContext, protectionSettings, profile, updateProfile } = useApp();
  const { prompt: emergencyPrompt, promptId } = useLocalSearchParams<{ prompt?: string; promptId?: string }>();

  const [messages, setMessages] = useState<Message[]>([BOAS_VINDAS]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  // Foto anexada na caixa de upload — vai junto com a próxima mensagem.
  const [photoUri, setPhotoUri] = useState<string | undefined>();
  const [pickingPhoto, setPickingPhoto] = useState(false);
  // Última figurinha enviada pela IA — para variar sem repetir toda vez.
  const lastStickerRef = useRef<MarechalPose | null>(null);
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

    const attachedPhotoUri = photoUri;
    const userMsg: Message = { id: generateId(), role: 'user', content: text, timestamp: new Date().toISOString(), imageUri: attachedPhotoUri };
    const asstId = generateId();
    const asstMsg: Message = { id: asstId, role: 'assistant', content: '', timestamp: new Date().toISOString() };
    const priorMessages = messages.filter((message) => message.id !== 'welcome' && message.content.trim());
    const conversationForRequest = [...priorMessages, userMsg].slice(-40);
    const conversationForStorage = [...priorMessages, userMsg].slice(-100);

    setMessages((prev) => [...prev, userMsg, asstMsg]);
    setInput('');
    if (attachedPhotoUri) setPhotoUri(undefined);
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
        // Figurinha da resposta: pela intenção do que a pessoa falou (ou
        // do que a IA respondeu), variando sem repetir a última usada.
        const intent = stickerIntentForText(text) ?? stickerIntentForText(assistantContent);
        const sticker = pickStickerForIntent(intent, lastStickerRef.current);
        lastStickerRef.current = sticker;
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, sticker } : m)),
        );
        const finalConversation = [
          ...conversationForStorage,
          { ...asstMsg, content: assistantContent, sticker },
        ].slice(-100);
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
    photoUri,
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

  // Enviar uma figurinha do Marechal: a figurinha vai como mensagem do
  // usuário e o Marechal responde com uma figurinha da mesma intenção.
  const sendSticker = useCallback(
    (sticker: MarechalSticker) => {
      if (!hasLoadedMessages || isStreaming) return;
      const userMsg: Message = {
        id: generateId(),
        role: 'user',
        content: '',
        timestamp: new Date().toISOString(),
        sticker: sticker.pose,
      };
      const replySticker = pickStickerForIntent(sticker.intent, sticker.pose);
      lastStickerRef.current = replySticker;
      const asstMsg: Message = {
        id: generateId(),
        role: 'assistant',
        content: stickerReactionFor(sticker.intent),
        timestamp: new Date().toISOString(),
        sticker: replySticker,
      };
      setMessages((prev) => [...prev, userMsg, asstMsg]);
      setShowStickers(false);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [hasLoadedMessages, isStreaming],
  );

  useEffect(() => {
    if (!hasLoadedMessages || typeof emergencyPrompt !== 'string' || !emergencyPrompt.trim()) return;
    const promptKey = typeof promptId === 'string' ? promptId : emergencyPrompt;
    if (handledPromptRef.current === promptKey) return;
    handledPromptRef.current = promptKey;
    void sendMessage(emergencyPrompt);
  }, [hasLoadedMessages, emergencyPrompt, promptId, sendMessage]);

  // Escolher uma foto da galeria para anexar à próxima mensagem.
  const pickPhoto = useCallback(async () => {
    if (isStreaming) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return;
    setPickingPhoto(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
      });
      if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
    } finally {
      setPickingPhoto(false);
    }
  }, [isStreaming]);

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
          <View style={[s.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40', overflow: 'hidden' }]}>
            <MarechalImage pose="novoAcenando" size={38} />
          </View>
          <View>
            <Text style={[s.headerTitle, { color: colors.foreground }]}>Marechal Queque</Text>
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
              // A barra de abas é `position: 'absolute'` e fica por cima do
              // conteúdo: só o safe-area inset não basta. O padding precisa
              // cobrir a altura da barra (~49–60 px) + uma folga, seguindo
              // o padrão já usado no projeto (insets.bottom + 90/100 em
              // habits/journal/more). Na web a barra tem 84 px de altura.
              // Gamer Discipline UI: folga de ~110 px para a dock flutuante.
              paddingBottom: Platform.OS === 'web' ? 110 : insets.bottom + 110,
            },
          ]}
        >
          {/* Caixa de upload com borda tracejada — enviar evidência por foto */}
          {photoUri ? (
            <View style={[s.photoPreview, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Image source={{ uri: photoUri }} style={s.photoThumb} resizeMode="cover" />
              <Text style={[s.photoPreviewText, { color: colors.foreground }]}>
                Foto anexada — vai junto com a próxima mensagem
              </Text>
              <TouchableOpacity onPress={() => setPhotoUri(undefined)} hitSlop={8} accessibilityLabel="Remover foto anexada">
                <Ionicons name="close-circle" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => void pickPhoto()}
              disabled={isStreaming}
              activeOpacity={0.8}
              style={[s.uploadBox, { borderColor: colors.primary }]}
              accessibilityLabel="Enviar evidência por foto"
            >
              {pickingPhoto ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="image-outline" size={20} color={colors.primary} />
              )}
              <View style={s.uploadBoxTextWrap}>
                <Text style={[s.uploadBoxText, { color: colors.foreground }]}>Enviar evidência por foto</Text>
                <Text style={[s.uploadBoxHint, { color: colors.mutedForeground }]}>Toque para escolher da galeria</Text>
              </View>
            </TouchableOpacity>
          )}
          {showStickers && (
            <View style={[s.stickerPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[s.stickerTitle, { color: colors.foreground }]}>Mascotes Marechal</Text>
              <View style={s.stickerGrid}>
                {MARECHAL_STICKERS.map((sticker) => (
                  <TouchableOpacity
                    key={sticker.id}
                    onPress={() => sendSticker(sticker)}
                    activeOpacity={0.8}
                    style={s.stickerItem}
                    accessibilityLabel={`Enviar figurinha ${sticker.label}`}
                  >
                    <MarechalImage pose={sticker.pose} size={64} />
                    <Text style={[s.stickerLabel, { color: colors.foreground }]} numberOfLines={1}>
                      {sticker.label}
                    </Text>
                    <View style={[s.mascotBadge, { backgroundColor: colors.primary + '20' }]}>
                      <Text style={[s.mascotBadgeText, { color: colors.primary }]}>Mascote</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          <View style={[s.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => setShowStickers((v) => !v)}
              disabled={isStreaming}
              activeOpacity={0.7}
              style={s.stickerBtn}
              accessibilityLabel="Abrir figurinhas do Marechal"
            >
              <Ionicons
                name={showStickers ? 'close-circle' : 'happy-outline'}
                size={22}
                color={showStickers ? colors.primary : colors.mutedForeground}
              />
            </TouchableOpacity>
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
        <View style={[bubble.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40', overflow: 'hidden' }]}>
          <MarechalImage pose="novoAcenando" size={26} />
        </View>
      )}
      <View style={[bubble.col, isUser && bubble.colUser]}>
        {message.sticker && (
          <MarechalImage pose={message.sticker} size={120} style={bubble.sticker} />
        )}
        {message.imageUri ? (
          <View>
            <Image source={{ uri: message.imageUri }} style={bubble.photo} resizeMode="cover" />
            <Text style={[bubble.photoCaption, { color: colors.mutedForeground }]}>Foto anexada à conversa</Text>
          </View>
        ) : null}
        {message.content ? (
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
        ) : null}
      </View>
    </View>
  );
}

// Indicador de processamento com scanner: linha ciano que varre a caixa
// enquanto o Marechal analisa / responde.
function TypingIndicator({ colors }: { colors: ReturnType<typeof useColors> }) {
  const scanY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanY, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(scanY, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scanY]);
  const translateY = scanY.interpolate({ inputRange: [0, 1], outputRange: [0, 34] });
  return (
    <View style={bubble.row}>
      <View style={[bubble.avatar, { backgroundColor: colors.primary + '20', borderColor: colors.primary + '40', overflow: 'hidden' }]}>
        <MarechalImage pose="novoPensando" size={26} />
      </View>
      <View style={[bubble.box, bubble.scannerBox, { backgroundColor: colors.card, borderColor: colors.accent }]}>
        <View style={bubble.scannerTrack}>
          <Animated.View style={[bubble.scanLine, { backgroundColor: colors.accent, transform: [{ translateY }] }]} />
        </View>
        <Text style={[bubble.scannerText, { color: colors.mutedForeground }]}>O Marechal está analisando…</Text>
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
  uploadBox: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  uploadBoxTextWrap: { flex: 1, gap: 2 },
  uploadBoxText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  uploadBoxHint: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  photoPreview: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 16, padding: 10, marginBottom: 10 },
  photoThumb: { width: 48, height: 48, borderRadius: 12 },
  photoPreviewText: { flex: 1, fontSize: 12, fontFamily: 'Inter_500Medium', lineHeight: 17 },
  stickerPanel: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  stickerTitle: { fontSize: 13, fontFamily: 'Inter_600SemiBold', marginBottom: 8 },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stickerItem: { width: '48%', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14, backgroundColor: '#232849', gap: 4 },
  stickerLabel: { fontSize: 11, fontFamily: 'Inter_500Medium', marginTop: 2, textAlign: 'center' },
  mascotBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  mascotBadgeText: { fontSize: 10, fontFamily: 'Inter_600SemiBold' },
  stickerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  inputWrap: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, borderWidth: 1, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, gap: 8 },
  input: { flex: 1, fontSize: 15, fontFamily: 'Inter_400Regular', maxHeight: 120, paddingTop: 4, paddingBottom: 4 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});

const bubble = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 12, gap: 8 },
  rowUser: { flexDirection: 'row-reverse' },
  col: { flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  colUser: { alignItems: 'flex-end' },
  sticker: { borderRadius: 12 },
  photo: { width: 200, height: 140, borderRadius: 14 },
  photoCaption: { fontSize: 10, fontFamily: 'Inter_400Regular', marginTop: 4 },
  scannerBox: { borderWidth: 1.5, overflow: 'hidden', minWidth: 210 },
  scannerTrack: { height: 40, justifyContent: 'center', overflow: 'hidden' },
  scanLine: { position: 'absolute', left: 0, right: 0, height: 2 },
  scannerText: { fontSize: 12, fontFamily: 'Inter_500Medium', marginTop: 4 },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  box: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1 },
  text: { fontSize: 15, fontFamily: 'Inter_400Regular', lineHeight: 22 },
});
