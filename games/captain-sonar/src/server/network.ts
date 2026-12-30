import os from 'node:os';
import QRCode from 'qrcode';

function ipPriority(ip: string): number {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 172 && parts[1] !== undefined && parts[1] >= 16 && parts[1] <= 31) return 2;
  return 9;
}

export function isRfc1918Ipv4(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts[0] === 172 && parts[1] !== undefined && parts[1] >= 16 && parts[1] <= 31;
}

export function detectLanIps(): string[] {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        if (isRfc1918Ipv4(info.address)) {
          candidates.push(info.address);
        }
      }
    }
  }
  const unique = [...new Set(candidates)];
  unique.sort((a, b) => ipPriority(a) - ipPriority(b) || a.localeCompare(b));
  return unique.length > 0 ? unique : ['127.0.0.1'];
}

export function buildLanUrls(port: number): string[] {
  return detectLanIps().map((ip) => `http://${ip}:${port}/play`);
}

export function buildAllowedHosts(port: number, extraLanIps?: string[]): Set<string> {
  const ips = extraLanIps ?? detectLanIps();
  const allowed = new Set<string>([
    `localhost:${port}`,
    `127.0.0.1:${port}`,
    `[::1]:${port}`,
    'localhost',
    '127.0.0.1',
    '[::1]',
  ]);
  for (const ip of ips) {
    allowed.add(`${ip}:${port}`);
    allowed.add(ip);
  }
  return allowed;
}

export function isHostAllowed(hostHeader: string | undefined, allowedHosts: Set<string>): boolean {
  if (!hostHeader) return false;
  return allowedHosts.has(hostHeader.trim().toLowerCase());
}

export function isOriginAllowed(originHeader: string | undefined, allowedHosts: Set<string>): boolean {
  if (!originHeader) return true; // same-origin non-CORS requests / local test clients without Origin
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return allowedHosts.has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220,
    color: { dark: '#1e2420', light: '#ffffff' },
  });
}
