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

/** Hosts de DNS-over-HTTPS / DNS-over-TLS conhecidos (evitam desvio do DNS local). */
export const DOH_HOSTS: readonly string[] = [
  'dns.google', 'dns.google.com', 'cloudflare-dns.com', 'one.one.one.one',
  'dns.quad9.net', 'doh.opendns.com', 'dns.nextdns.io',
  'dns.adguard-dns.com', 'doh.cleanbrowsing.org', 'dns.safedns.com',
  'doh.dns.sb', 'unfiltered.adguard-dns.com', 'family.adguard-dns.com',
  'dns10.quad9.net', 'dns11.quad9.net', 'dns12.quad9.net',
  'dns.opendns.com', 'doh.libredns.gr', 'doh.ffmuc.net',
];

export function isBlockedDomain(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized) return false;
  return [...ADULT_DOMAINS, ...DOH_HOSTS].some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
  );
}
