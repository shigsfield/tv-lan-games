import os from 'node:os';
import QRCode from 'qrcode';

export interface LanCandidate {
  ip: string;
  playUrl: string;
  qrDataUrl: string;
}

function ipPriority(ip: string): number {
  if (ip.startsWith('192.168.')) return 1;
  if (ip.startsWith('10.')) return 2;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 172 && parts[1] !== undefined && parts[1] >= 16 && parts[1] <= 31) return 3;
  if (ip === '127.0.0.1') return 99;
  return 50;
}

export function isRfc1918OrLoopback(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('10.')) return true;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 172 && parts[1] !== undefined && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

export function detectLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const seen = new Set<string>();
  const ips: string[] = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal && !seen.has(entry.address)) {
        if (isRfc1918OrLoopback(entry.address)) {
          seen.add(entry.address);
          ips.push(entry.address);
        }
      }
    }
  }

  ips.sort((a, b) => ipPriority(a) - ipPriority(b) || a.localeCompare(b));
  if (ips.length === 0) {
    ips.push('127.0.0.1');
  }
  return ips;
}

export function buildHostAllowlist(port: number, lanIps: string[]): Set<string> {
  const allowed = new Set<string>([
    `localhost:${port}`,
    `127.0.0.1:${port}`,
    `[::1]:${port}`,
    'localhost',
    '127.0.0.1',
    '[::1]',
  ]);
  for (const ip of lanIps) {
    allowed.add(`${ip}:${port}`);
    allowed.add(ip);
  }
  return allowed;
}

export function isAllowedHostHeader(hostHeader: string | undefined, allowlist: Set<string>): boolean {
  if (!hostHeader) return false;
  const normalized = hostHeader.trim().toLowerCase();
  if (allowlist.has(normalized)) return true;
  return false;
}

export function isAllowedOriginHeader(originHeader: string | undefined, allowlist: Set<string>): boolean {
  if (!originHeader) return true; // same-origin / non-browser HTTP requests
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return allowlist.has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

export async function generateLanCandidates(port: number, lanIps: string[]): Promise<LanCandidate[]> {
  const candidates: LanCandidate[] = [];
  for (const ip of lanIps) {
    const playUrl = `http://${ip}:${port}/play`;
    const qrDataUrl = await QRCode.toDataURL(playUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: {
        dark: '#1d2420',
        light: '#ffffff',
      },
    });
    candidates.push({ ip, playUrl, qrDataUrl });
  }
  return candidates;
}
