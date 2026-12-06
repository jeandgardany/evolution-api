import axios from 'axios';
import { fetchLatestBaileysVersion, WAVersion } from 'baileys';

/**
 * Resolves the WhatsApp Web version the socket announces to WhatsApp.
 * WhatsApp rejects outdated versions with status 405 (connection loop), so we follow web.whatsapp.com.
 * Order: fresh fetch (cached 1h) -> last good value -> CONFIG_SESSION_PHONE_VERSION -> Baileys default.
 */
const CACHE_TTL_MS = 60 * 60 * 1000;
let cached: { version: WAVersion; at: number } | null = null;

export function invalidateWaWebVersion() {
  if (cached) cached.at = 0;
}

async function fetchFromWeb(): Promise<WAVersion | null> {
  try {
    const { data } = await axios.get<string>('https://web.whatsapp.com/sw.js', {
      timeout: 8000,
      responseType: 'text',
      headers: {
        'sec-fetch-site': 'none',
        'user-agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    const match = String(data).match(/\\?"client_revision\\?":\s*(\d+)/);
    if (!match?.[1]) return null;
    return [2, 3000, +match[1]] as WAVersion;
  } catch {
    return null;
  }
}

export async function resolveWaWebVersion(envVersion?: string): Promise<{ version: WAVersion; source: string }> {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { version: cached.version, source: 'cache' };

  const fresh = await fetchFromWeb();
  if (fresh) {
    cached = { version: fresh, at: Date.now() };
    return { version: fresh, source: 'web.whatsapp.com' };
  }
  if (cached) return { version: cached.version, source: 'last-good (fetch failed)' };

  if (envVersion) {
    const parts = envVersion.split('.').map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      return { version: parts as WAVersion, source: 'env CONFIG_SESSION_PHONE_VERSION' };
    }
  }
  return { version: (await fetchLatestBaileysVersion()).version as WAVersion, source: 'baileys default' };
}
