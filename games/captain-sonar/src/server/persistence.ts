import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ALL_SEATS } from '../shared/constants';
import type { GameState } from '../shared/types';

export interface PersistedPayload {
  schemaVersion: 1;
  savedAt: number;
  state: GameState;
  seatTokens: Record<number, string>;
  reclaimPins: Record<number, string>;
}

export function generateSeatToken(): string {
  return crypto.randomUUID();
}

export function generateReclaimPin(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function verifyTokenConstantTime(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    const dummy = Buffer.alloc(b.length);
    crypto.timingSafeEqual(dummy, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export class AtomicPersistence {
  private readonly saveDir: string;
  private readonly filePath: string;
  private readonly syncOnWrite: boolean;
  private readonly disabled: boolean;
  private inFlight: Promise<void> | null = null;
  private pending: PersistedPayload | null = null;

  constructor(baseDir: string, opts?: { syncOnWrite?: boolean; disabled?: boolean }) {
    this.saveDir = path.join(baseDir, 'save');
    this.filePath = path.join(this.saveDir, 'latest.json');
    this.syncOnWrite = opts?.syncOnWrite ?? true;
    this.disabled = Boolean(opts?.disabled);
  }

  async load(): Promise<PersistedPayload | null> {
    if (this.disabled) return null;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedPayload>;
      if (parsed.schemaVersion !== 1 || !parsed.state || !parsed.seatTokens || !parsed.reclaimPins) {
        return null;
      }
      return parsed as PersistedPayload;
    } catch {
      return null;
    }
  }

  scheduleSave(payload: PersistedPayload): void {
    if (this.disabled) return;
    this.pending = structuredClone(payload);
    if (!this.inFlight) {
      this.inFlight = this.drain();
    }
  }

  async flush(): Promise<void> {
    if (this.disabled) return;
    if (this.inFlight) {
      await this.inFlight;
    }
    if (this.pending) {
      await this.writeAtomic(this.pending);
      this.pending = null;
    }
  }

  private async drain(): Promise<void> {
    try {
      while (this.pending) {
        const next = this.pending;
        this.pending = null;
        try {
          await this.writeAtomic(next);
        } catch (err) {
          console.error('[persistence] background save failed:', err);
        }
      }
    } finally {
      this.inFlight = null;
    }
  }

  private async writeAtomic(payload: PersistedPayload): Promise<void> {
    await fs.mkdir(this.saveDir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    const json = JSON.stringify(payload);
    const handle = await fs.open(tmpPath, 'w');
    try {
      await handle.writeFile(json, 'utf8');
      if (this.syncOnWrite) {
        await handle.sync();
      }
    } finally {
      await handle.close();
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await fs.rename(tmpPath, this.filePath);
        return;
      } catch (err: unknown) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EPERM' || code === 'EBUSY') {
          await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
    try {
      await fs.unlink(tmpPath);
    } catch {
      // ignore cleanup error
    }
    if (lastErr) {
      console.error('[persistence] atomic rename failed:', lastErr);
    }
  }
}

export function createInitialCredentials(): {
  seatTokens: Record<number, string>;
  reclaimPins: Record<number, string>;
} {
  const seatTokens: Record<number, string> = {};
  const reclaimPins: Record<number, string> = {};
  for (const s of ALL_SEATS) {
    seatTokens[s] = generateSeatToken();
    reclaimPins[s] = generateReclaimPin();
  }
  return { seatTokens, reclaimPins };
}
