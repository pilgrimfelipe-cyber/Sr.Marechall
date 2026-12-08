package expo.modules.srmarechalvpn

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Utilidades mínimas de DNS e de pacotes IPv4/UDP.
 *
 * A VPN do Sr.Marechal só intercepta DNS: ela lê pacotes IP do TUN,
 * responde ela mesma às consultas de domínios bloqueados (NXDOMAIN) e
 * encaminha as demais consultas a um resolvedor upstream via socket
 * protegido (fora da VPN). Nenhum outro tráfego passa pelo TUN — não há
 * rota 0.0.0.0/0 — então o tráfego HTTP/HTTPS normal nunca é tocado.
 */
object Dns {
  data class Query(
    val transactionId: Int,
    val name: String,
    val qtype: Int,
    /** Tamanho, em bytes, da seção de pergunta (QNAME + QTYPE + QCLASS). */
    val questionLength: Int,
  )

  /** Extrai a consulta DNS do payload UDP. Retorna null se não for uma consulta válida. */
  fun parseQuery(payload: ByteArray): Query? {
    if (payload.size < 12) return null
    val buffer = ByteBuffer.wrap(payload).order(ByteOrder.BIG_ENDIAN)
    val transactionId = buffer.short.toInt() and 0xFFFF
    val flags = buffer.short.toInt() and 0xFFFF
    val qdCount = buffer.short.toInt() and 0xFFFF
    buffer.short // anCount
    buffer.short // nsCount
    buffer.short // arCount
    // Só tratamos consultas padrão (QR=0) com exatamente 1 pergunta.
    if (flags and 0x8000 != 0 || qdCount != 1) return null
    val labels = mutableListOf<String>()
    var pos = 12
    while (pos < payload.size) {
      val len = payload[pos].toInt() and 0xFF
      if (len == 0) {
        pos += 1
        break
      }
      // Ponteiros de compressão (0xC0..) não são esperados numa pergunta.
      if (len and 0xC0 != 0) return null
      if (pos + 1 + len > payload.size) return null
      labels += String(payload, pos + 1, len, Charsets.US_ASCII)
      pos += 1 + len
    }
    if (pos + 4 > payload.size) return null
    val qtype = ((payload[pos].toInt() and 0xFF) shl 8) or (payload[pos + 1].toInt() and 0xFF)
    val questionLength = (pos + 4) - 12
    return Query(transactionId, labels.joinToString("."), qtype, questionLength)
  }

  /** Monta uma resposta DNS NXDOMAIN (RCODE=3) reutilizando a pergunta original. */
  fun buildNxdomain(payload: ByteArray, query: Query): ByteArray {
    val question = payload.copyOfRange(12, 12 + query.questionLength)
    val out = ByteBuffer.allocate(12 + question.size).order(ByteOrder.BIG_ENDIAN)
    out.putShort(query.transactionId.toShort())
    out.putShort(0x8183.toShort()) // resposta, sem erro de formato, RCODE 3 (NXDOMAIN)
    out.putShort(1) // QDCOUNT
    out.putShort(0) // ANCOUNT
    out.putShort(0) // NSCOUNT
    out.putShort(0) // ARCOUNT
    out.put(question)
    return out.array()
  }

  /** Soma de verificação do cabeçalho IPv4 (RFC 791). */
  fun ipChecksum(header: ByteArray, length: Int): Int {
    var sum = 0
    var i = 0
    while (i + 1 < length) {
      sum += ((header[i].toInt() and 0xFF) shl 8) or (header[i + 1].toInt() and 0xFF)
      i += 2
    }
    if (i < length) sum += (header[i].toInt() and 0xFF) shl 8
    while (sum ushr 16 != 0) sum = (sum and 0xFFFF) + (sum ushr 16)
    return sum.inv() and 0xFFFF
  }

  /**
   * Monta um pacote IPv4/UDP de resposta a partir do pacote de consulta:
   * troca origem/destino (IP e porta), insere [dnsPayload] como carga útil
   * e recalcula o checksum IP. O checksum UDP é deixado em 0, o que é
   * opcional e válido para IPv4 (RFC 768).
   */
  fun buildUdpReply(request: ByteArray, dnsPayload: ByteArray): ByteArray? {
    if (request.size < 28) return null
    val ihl = (request[0].toInt() and 0x0F) * 4
    if (ihl < 20 || request.size < ihl + 8) return null
    val totalLength = ihl + 8 + dnsPayload.size
    val out = ByteArray(totalLength)
    // Cabeçalho IPv4 (20 bytes).
    out[0] = 0x45
    out[1] = 0
    out[2] = (totalLength shr 8).toByte()
    out[3] = totalLength.toByte()
    out[4] = request[4]
    out[5] = request[5]
    out[6] = 0
    out[7] = 0
    out[8] = 64 // TTL
    out[9] = 17 // UDP
    out[10] = 0
    out[11] = 0
    // Origem = destino original; destino = origem original.
    request.copyInto(out, 12, 16, 20)
    request.copyInto(out, 16, 12, 16)
    val checksum = ipChecksum(out, 20)
    out[10] = (checksum shr 8).toByte()
    out[11] = checksum.toByte()
    // Cabeçalho UDP (8 bytes): porta destino vira origem e vice-versa.
    request.copyInto(out, 20, ihl + 2, ihl + 4) // porta de destino original -> origem
    request.copyInto(out, 22, ihl, ihl + 2) // porta de origem original -> destino
    val udpLength = 8 + dnsPayload.size
    out[24] = (udpLength shr 8).toByte()
    out[25] = udpLength.toByte()
    out[26] = 0
    out[27] = 0
    dnsPayload.copyInto(out, 28)
    return out
  }
}
