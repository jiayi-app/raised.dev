const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export const API_KEY_PATTERN = /^bk_[A-Za-z0-9]{32}$/;

/** `bk_` followed by 32 random letters and digits. */
export function generateApiKey(): string {
  let out = "";
  while (out.length < 32) {
    const bytes = crypto.getRandomValues(new Uint8Array(48));
    for (const b of bytes) {
      // 248 is the largest multiple of 62 below 256: skipping the rest keeps every character equally likely.
      if (b < 248 && out.length < 32) out += ALPHABET.charAt(b % 62);
    }
  }
  return `bk_${out}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
