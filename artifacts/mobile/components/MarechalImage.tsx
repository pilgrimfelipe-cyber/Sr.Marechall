import React, { useEffect, useRef } from 'react';
import { Animated, Image, ImageStyle, StyleProp } from 'react-native';

// ─── Marechal Queque — fotos do mascote por situação ───────────────────────
// Dois conjuntos em `assets/images/`:
// - O conjunto antigo (continência, joia, sorrindo, reverência, bravo,
//   triste): usado pelas telas que já tinham o Marechal.
// - O conjunto novo (`marechal-novo-*`): as 10 fotos no estilo novo, todas
//   com a mesma fisionomia e a mesma vestimenta (chapéu de marechal roxo
//   com âncora dourada, uniforme roxo de gala). É ele que aparece na home
//   (acenando) e nas figurinhas da IA.
export type MarechalPose =
  | 'padrao' // mascote aprovado (continência, foto oficial)
  | 'continencia' // batendo continência — hábito completo
  | 'joia' // dando joia, feliz — hábito completo / conquista
  | 'sorrindo' // sorrindo — boas-vindas, IA, diário
  | 'reverencia' // mão no peito — VPN ligada no Mid ou no Low
  | 'bravo' // sério, bracinhos — VPN ligada no Hard
  | 'triste' // triste — recaída registrada
  // ─── Estilo novo (figurinhas da IA e home) ───
  | 'novoContinencia' // continência — só na celebração de hábito completo
  | 'novoJoia' // joia — conquista
  | 'novoTriste' // triste — recaída / tristeza
  | 'novoAcenando' // acenando — saudação, home
  | 'novoFeliz' // feliz — conquista
  | 'novoFelizMaos' // feliz com as duas mãos, sem asas — conquista
  | 'novoSerio' // sério — modo Hard, assunto sério
  | 'novoMaoPeito' // mão no peito — VPN ligada no Mid ou no Low
  | 'novoPensando' // pensando — dúvida, IA respondendo
  | 'novoComemorando' // comemorando — ação completada
  | 'novoEscudo'; // com escudo — proteção / VPN ativada

const MARECHAL_IMAGES: Record<MarechalPose, number> = {
  padrao: require('@/assets/images/mascote-sr-marechal.webp'),
  continencia: require('@/assets/images/marechal-queque-continencia.webp'),
  joia: require('@/assets/images/marechal-queque-joia.webp'),
  sorrindo: require('@/assets/images/marechal-queque-sorrindo.webp'),
  reverencia: require('@/assets/images/marechal-queque-reverencia.webp'),
  bravo: require('@/assets/images/marechal-queque-bravo.webp'),
  triste: require('@/assets/images/marechal-queque-triste.webp'),
  novoContinencia: require('@/assets/images/marechal-novo-continencia.webp'),
  novoJoia: require('@/assets/images/marechal-novo-joia.webp'),
  novoTriste: require('@/assets/images/marechal-novo-triste.webp'),
  novoAcenando: require('@/assets/images/marechal-novo-acenando.webp'),
  novoFeliz: require('@/assets/images/marechal-novo-feliz.webp'),
  novoFelizMaos: require('@/assets/images/marechal-novo-feliz-maos.webp'),
  novoSerio: require('@/assets/images/marechal-novo-serio.webp'),
  novoMaoPeito: require('@/assets/images/marechal-novo-mao-peito.webp'),
  novoPensando: require('@/assets/images/marechal-novo-pensando.webp'),
  novoComemorando: require('@/assets/images/marechal-novo-comemorando.webp'),
  novoEscudo: require('@/assets/images/marechal-novo-escudo.webp'),
};

/**
 * Pose do Marechal conforme o estado da VPN (estilo novo):
 * - Hard ligado: sério ("agora o negócio é sério")
 * - Mid ou Low ligado: mão no peito (reverência)
 * - Desligada: acenando (é o Marechal que fica na home)
 */
export function marechalPoseForVpn(running: boolean, level: string): MarechalPose {
  if (!running) return 'novoAcenando';
  if (level === 'hard') return 'novoSerio';
  return 'novoMaoPeito';
}

// ─── Figurinhas da IA ───────────────────────────────────────────────────────
// Repertório de figurinhas do Marechal Queque. Cada figurinha tem uma
// intenção: a IA escolhe a figurinha pela intenção do que a pessoa falou
// (conquista, proteção, dúvida, tristeza, saudação, sério), variando
// entre as opções da mesma intenção sem repetir a última usada.

export type StickerIntent =
  | 'saudacao'
  | 'conquista'
  | 'protecao'
  | 'pensando'
  | 'tristeza'
  | 'serio'
  | 'reverencia';

export interface MarechalSticker {
  id: string;
  pose: MarechalPose;
  label: string;
  intent: StickerIntent;
}

export const MARECHAL_STICKERS: MarechalSticker[] = [
  { id: 'acenando', pose: 'novoAcenando', label: 'Olá!', intent: 'saudacao' },
  { id: 'comemorando', pose: 'novoComemorando', label: 'Consegui!', intent: 'conquista' },
  { id: 'joia', pose: 'novoJoia', label: 'Deu certo!', intent: 'conquista' },
  { id: 'feliz-maos', pose: 'novoFelizMaos', label: 'Muito feliz!', intent: 'conquista' },
  { id: 'feliz', pose: 'novoFeliz', label: 'Feliz', intent: 'conquista' },
  { id: 'continencia', pose: 'novoContinencia', label: 'Missão cumprida!', intent: 'conquista' },
  { id: 'escudo', pose: 'novoEscudo', label: 'Protegido!', intent: 'protecao' },
  { id: 'pensando', pose: 'novoPensando', label: 'Deixa eu pensar...', intent: 'pensando' },
  { id: 'triste', pose: 'novoTriste', label: 'Triste', intent: 'tristeza' },
  { id: 'serio', pose: 'novoSerio', label: 'Agora é sério', intent: 'serio' },
  { id: 'mao-peito', pose: 'novoMaoPeito', label: 'Pode confiar', intent: 'reverencia' },
];

const INTENT_KEYWORDS: Array<{ intent: StickerIntent; words: string[] }> = [
  {
    intent: 'tristeza',
    words: ['triste', 'recaí', 'recai', 'recaida', 'recaída', 'caí', 'cai', 'desisti', 'desistir', 'fracassei', 'fracasso', 'cansado', 'cansada', 'difícil', 'dificil', 'não aguento', 'nao aguento', 'errei'],
  },
  {
    intent: 'protecao',
    words: ['vpn', 'proteção', 'protecao', 'escudo', 'ativei', 'ativar', 'bloqueio', 'bloquear', 'seguro', 'segurança', 'seguranca', 'hard'],
  },
  {
    intent: 'conquista',
    words: ['consegui', 'completei', 'completar', 'concluí', 'conclui', 'concluído', 'concluido', 'venci', 'vença', 'meta', 'hábito', 'habito', 'conquista', 'conquist', 'fiz', 'terminei', 'deu certo'],
  },
  {
    intent: 'pensando',
    words: ['como', 'por que', 'porque', 'por quê', 'não entendi', 'nao entendi', 'dúvida', 'duvida', 'pensando', 'será', 'ajuda', 'o que', 'me explica', 'explica'],
  },
  {
    intent: 'saudacao',
    words: ['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'e aí', 'e ai', 'tudo bem'],
  },
  {
    intent: 'serio',
    words: ['sério', 'serio', 'foco', 'concentra', 'agora é sério', 'agora e serio', 'preciso de ajuda', 'urgente'],
  },
];

function normalize(text: string): string {
  return ` ${text.toLowerCase()} `;
}

/** Intenção do que a pessoa falou, pelas palavras que ela usou. */
export function stickerIntentForText(text: string): StickerIntent | null {
  const haystack = normalize(text);
  for (const { intent, words } of INTENT_KEYWORDS) {
    if (
      words.some((word) =>
        word.includes(' ') ? haystack.includes(word) : haystack.includes(` ${word} `),
      )
    ) {
      return intent;
    }
  }
  return null;
}

/** Resposta curta do Marechal para a figurinha que a pessoa enviou. */
export function stickerReactionFor(intent: StickerIntent): string {
  switch (intent) {
    case 'conquista':
      return 'Isso aí! Cada passo conta, e eu estou comemorando junto com você.';
    case 'protecao':
      return 'Proteção ativada. Pode contar comigo para cuidar de você.';
    case 'pensando':
      return 'Boa pergunta! Deixa eu pensar com calma e te respondo.';
    case 'tristeza':
      return 'Tudo bem tropeçar. A recaída não apaga a sua evolução — vamos recomeçar juntos.';
    case 'saudacao':
      return 'Olá! Que bom te ver por aqui. Como posso te ajudar hoje?';
    case 'serio':
      return 'Entendido. Agora o negócio é sério — vamos com foco total.';
    case 'reverencia':
      return 'Pode confiar. Estou aqui com você, um passo de cada vez.';
    default:
      return 'Estou aqui com você!';
  }
}

/**
 * Escolhe a figurinha pela intenção, variando entre as opções da mesma
 * intenção e sem repetir a última figurinha usada (quando há outra opção).
 * Sem intenção clara, varia entre saudação, feliz e mão no peito.
 */
export function pickStickerForIntent(
  intent: StickerIntent | null,
  lastPose?: MarechalPose | null,
): MarechalPose {
  const fallback: MarechalPose[] = ['novoAcenando', 'novoFeliz', 'novoMaoPeito'];
  const options = intent
    ? MARECHAL_STICKERS.filter((s) => s.intent === intent).map((s) => s.pose)
    : fallback;
  const pool = options.length > 1 && lastPose ? options.filter((p) => p !== lastPose) : options;
  return pool[Math.floor(Math.random() * pool.length)] ?? 'novoAcenando';
}

export function MarechalImage({
  pose,
  size,
  style,
  popOut,
}: {
  pose: MarechalPose;
  size: number;
  style?: StyleProp<ImageStyle>;
  /**
   * Quando true, a imagem "sai" do container pai pela borda superior
   * (marginTop -52) com sombra projetada e flutuação vertical contínua
   * — usada no Marechal que sobrepõe o banner de perfil / hábitos.
   */
  popOut?: boolean;
}) {
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!popOut) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: -4, duration: 1500, useNativeDriver: true }),
        Animated.timing(float, { toValue: 4, duration: 1500, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [popOut, float]);

  const image = (
    <Image
      source={MARECHAL_IMAGES[pose]}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessibilityLabel="Marechal Queque"
    />
  );

  if (!popOut) return image;

  return (
    <Animated.View
      style={{
        marginTop: -52,
        zIndex: 20,
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
        transform: [{ translateY: float }],
      }}
    >
      {image}
    </Animated.View>
  );
}
