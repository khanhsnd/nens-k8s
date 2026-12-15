export function decodeBase64(data: string): Uint8Array {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function encodeBase64(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The UTF-8 text a base64 value carries, or null when it is binary or not base64 at all. */
export function decodeText(data: string): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(decodeBase64(data))
  } catch {
    return null
  }
}
