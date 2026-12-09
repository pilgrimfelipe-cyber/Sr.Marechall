import { isEssentialDomain } from './whitelist';

/**
 * Lista de bloqueio (espelho JS da lista nativa em `Blocklist.kt`).
 * Somente domínios. A lista nativa é a autoridade em runtime; esta cópia
 * serve para exibição na interface e para testes. Mantenha as duas em sincronia.
 */
export const ADULT_DOMAINS: readonly string[] = [
  'pornhub.com', 'pornhubpremium.com', 'xvideos.com', 'xvideos2.com',
  'xnxx.com', 'xnxx2.com', 'redtube.com', 'youporn.com', 'brazzers.com',
  'porn.com', 'xhamster.com', 'xhamster2.com', 'chaturbate.com',
  'livejasmin.com', 'stripchat.com', 'cam4.com', 'camsoda.com',
  'onlyfans.com', 'fansly.com', 'manyvids.com', 'clips4sale.com',
  'tube8.com', 'beeg.com', 'spankbang.com', 'eporner.com', 'tnaflix.com',
  'empflix.com', 'hclips.com', 'drtuber.com', 'faphouse.com',
  'motherless.com', 'erome.com', 'xgroovy.com', 'gotporn.com',
  'porn300.com', 'pornhat.com', 'povaddict.com', 'sex.com',
  'adultfriendfinder.com', 'ashley-madison.com', 'fetlife.com',
  'flirt4free.com', 'imlive.com', 'bongacams.com', 'amateurtv.com',
  'myfreecams.com', 'camster.com', 'sexlikereal.com', 'vrporn.com',
  'naughtyamerica.com', 'realitykings.com', 'mofos.com', 'twistys.com',
  'digitalplayground.com', 'penthouse.com', 'playboy.com',
  'hustler.com', 'xconfessions.com',
];

/** Hosts de DNS-over-HTTPS / DNS-over-TLS conhecidos (evitam desvio do DNS local). */export const DOH_HOSTS: readonly string[] = [
  'dns.google', 'dns.google.com', 'cloudflare-dns.com', 'one.one.one.one',
  'dns.quad9.net', 'doh.opendns.com', 'dns.nextdns.io',
  'dns.adguard-dns.com', 'doh.cleanbrowsing.org', 'dns.safedns.com',
  'doh.dns.sb', 'unfiltered.adguard-dns.com', 'family.adguard-dns.com',
  'dns10.quad9.net', 'dns11.quad9.net', 'dns12.quad9.net',
  'dns.opendns.com', 'doh.libredns.gr', 'doh.ffmuc.net',
];

/**
 * Palavras-chave bloqueadas (espelho JS de `Blocklist.DEFAULT_BLOCKED_KEYWORDS`).
 * O que é travado é o DOMÍNIO que contém a palavra — a VPN é só DNS e
 * não lê o texto digitado dentro de uma busca HTTPS. Mantenha em sincronia.
 */
export const DEFAULT_BLOCKED_KEYWORDS: readonly string[] = [
  'porn', 'porno', 'pornografia', 'sexo', 'sex', 'xxx', 'hentai',
  'nua', 'nuas', 'nu', 'pelada', 'pelado', 'peladas',
  'erotico', 'erotica', 'adulto', 'adulta', 'adult',
  'camgirl', 'sexcam', 'transar', 'putaria',
];

export function normalizeKeyword(word: string): string {
  return word.trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Rótulos genéricos que NUNCA podem virar palavra bloqueada: são TLDs
 * (`com`, `br`, `net`...) ou `www`. Sem esta guarda, cadastrar "com"
 * travaria praticamente toda a internet — palavra curta casa com um
 * rótulo inteiro, e quase todo domínio tem o rótulo `com`
 * (ex.: `exemplo.com`, `uol.com.br`). Espelho de `Blocklist.GENERIC_KEYWORDS`
 * (Kotlin); mantenha as duas listas em sincronia.
 */
export const GENERIC_KEYWORDS: readonly string[] = [
  'com', 'net', 'org', 'io', 'co', 'me', 'app', 'dev', 'gov', 'edu',
  'info', 'br', 'uk', 'us', 'xyz', 'online', 'site', 'top', 'club',
  'link', 'pro', 'biz', 'tv', 'cc', 'ai', 'www',
];

export function isGenericBlockedKeyword(word: string): boolean {
  return GENERIC_KEYWORDS.includes(normalizeKeyword(word));
}

/** Mesma regra do Kotlin: palavra com 4+ letras casa como substring do domínio achatado; palavra curta só casa com um rótulo inteiro. */
export function isKeywordBlocked(host: string, keywords: readonly string[] = DEFAULT_BLOCKED_KEYWORDS): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized || isEssentialDomain(normalized)) return false;
  const clean = keywords.map(normalizeKeyword).filter((kw) => kw && !isGenericBlockedKeyword(kw));
  if (clean.length === 0) return false;
  const squashed = normalized.replace(/[^\p{L}\p{N}]/gu, '');
  const labels = normalized.split(/[.\\-]/);
  return clean.some((kw) =>
    kw.length >= 4 ? squashed.includes(kw) : labels.some((label) => label === kw),
  );
}

export function isBlockedDomain(host: string, keywords: readonly string[] = DEFAULT_BLOCKED_KEYWORDS): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized) return false;
  // Endpoints DoH/DoT têm precedência mesmo quando são subdomínios de
  // um domínio amplo da lista essencial (ex.: dns.google.com).
  if (DOH_HOSTS.some((domain) => normalized === domain || normalized.endsWith(`.${domain}`))) {
    return true;
  }
  if (isEssentialDomain(normalized)) return false;
  return (
    ADULT_DOMAINS.some((domain) => normalized === domain || normalized.endsWith(`.${domain}`)) ||
    isKeywordBlocked(normalized, keywords)
  );
}
