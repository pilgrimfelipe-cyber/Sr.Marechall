package expo.modules.srmarechalvpn

/**
 * Lista de bloqueio da VPN local do Sr.Marechal.
 *
 * Somente DOMÍNIOS (sem conteúdo, sem URLs). A lista é a referência de
 * runtime no Android; a cópia em `src/blocklist.ts` é a mesma lista para
 * exibição na interface e deve ser mantida em sincronia.
 *
 * Regra de casamento: exato ou sufixo — `x.pornhub.com` casa com
 * `pornhub.com`, mas `notpornhub.com` NÃO casa.
 */
object Blocklist {
  /** Domínios adultos bloqueados (lista inicial, atualizável por release). */
  val ADULT_DOMAINS: Set<String> = setOf(
    "pornhub.com", "pornhubpremium.com", "xvideos.com", "xvideos2.com",
    "xnxx.com", "xnxx2.com", "redtube.com", "youporn.com", "brazzers.com",
    "porn.com", "xhamster.com", "xhamster2.com", "chaturbate.com",
    "livejasmin.com", "stripchat.com", "cam4.com", "camsoda.com",
    "onlyfans.com", "fansly.com", "manyvids.com", "clips4sale.com",
    "tube8.com", "beeg.com", "spankbang.com", "eporner.com", "tnaflix.com",
    "empflix.com", "hclips.com", "drtuber.com", "faphouse.com",
    "motherless.com", "erome.com", "xgroovy.com", "gotporn.com",
    "porn300.com", "pornhat.com", "povaddict.com", "sex.com",
    "adultfriendfinder.com", "ashley-madison.com", "fetlife.com",
    "flirt4free.com", "imlive.com", "bongacams.com", "amateurtv.com",
    "myfreecams.com", "camster.com", "sexlikereal.com", "vrporn.com",
    "naughtyamerica.com", "realitykings.com", "mofos.com", "twistys.com",
    "digitalplayground.com", "penthouse.com", "playboy.com",
    "hustler.com", "xconfessions.com",
  )

  /**
   * Hosts de DNS-over-HTTPS / DNS-over-TLS conhecidos. Bloqueá-los no DNS
   * impede que o navegador ou o sistema contorne o DNS local.
   * Limitação honesta: DoH por IP literal (ex.: https://1.1.1.1/dns-query)
   * não passa pelo DNS e não pode ser bloqueado por nome. O que o módulo
   * faz contra isso é rotear os IPs conhecidos abaixo para dentro do TUN
   * (ver KNOWN_RESOLVER_IPS) e descartar o TCP :443/:853 para eles — uma
   * mitigação parcial, não uma garantia (ver README do módulo).
   */
  val DOH_HOSTS: Set<String> = setOf(
    "dns.google", "dns.google.com", "cloudflare-dns.com", "one.one.one.one",
    "dns.quad9.net", "doh.opendns.com", "dns.nextdns.io",
    "dns.adguard-dns.com", "doh.cleanbrowsing.org", "dns.safedns.com",
    "doh.dns.sb", "unfiltered.adguard-dns.com", "family.adguard-dns.com",
    "dns10.quad9.net", "dns11.quad9.net", "dns12.quad9.net",
    "dns.opendns.com", "doh.libredns.gr", "doh.ffmuc.net",
  )

  /**
   * IPs (IPv4) conhecidos dos principais resolvedores DoH/DoT. O serviço
   * adiciona uma rota /32 para cada um deles, então conexões diretas
   * (DoH :443 / DoT :853 por IP literal) entram no TUN e são descartadas
   * em handlePacket. O socket upstream do próprio serviço é protegido
   * (fora da VPN), então o encaminhamento de DNS não é afetado.
   * A lista não é exaustiva: resolvedores menos conhecidos, IPs novos,
   * endereços em cache no aparelho e DoH por IP de CDN continuam fora do
   * alcance de uma VPN só de DNS — bloqueá-los exigiria túnel total com
   * inspeção TLS (MITM), fora do desenho do projeto. Ver README do módulo.
   */
  val KNOWN_RESOLVER_IPS: Set<String> = setOf(
    "1.1.1.1", "1.0.0.1", // Cloudflare
    "8.8.8.8", "8.8.4.4", // Google
    "9.9.9.9", "149.112.112.112", // Quad9
    "208.67.222.222", "208.67.220.220", // OpenDNS / Cisco Umbrella
    "94.140.14.14", "94.140.15.15", // AdGuard
    "185.228.168.9", "185.228.169.9", // CleanBrowsing
    "76.76.2.0", "76.76.10.0", // Control D
  )

  fun normalize(host: String): String =
    host.trim().lowercase().removeSuffix(".")

  fun isBlocked(host: String): Boolean {
    val normalized = normalize(host)
    if (normalized.isEmpty()) return false
    return ADULT_DOMAINS.any { domain -> normalized == domain || normalized.endsWith(".$domain") } ||
      DOH_HOSTS.any { domain -> normalized == domain || normalized.endsWith(".$domain") }
  }
}
