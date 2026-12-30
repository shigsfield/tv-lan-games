import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { AuthoritativeGameState } from '../shared/types';

export const SAVE_SCHEMA_VERSION = 1;

export interface PersistedSnapshot {
  schemaVersion: number;
  savedAt: string;
  state: AuthoritativeGameState;
  seatTokens: Record<number, string>;
  reclaimPins: Record<number, string>;
}

export function generateSeatToken(): string {
  return crypto.randomUUID();
}

export function generateFourDigitPin(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function verifyTokenConstantTime(
  expected: string | undefined,
  actual: string | undefined
): boolean {
  if (!expected || !actual) return false;
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(actual, 'utf8');
  if (bufA.length !== bufB.length) {
    const dummy = Buffer.alloc(bufA.length);
    crypto.timingSafeEqual(bufA, dummy);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPinConstantTime(
  expected: string | undefined,
  actual: string | undefined
): boolean {
  return verifyTokenConstantTime(expected, actual);
}

async function renameWithRetry(src: string, dest: string, retries = 4): Promise<void> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await fsp.rename(src, dest);
      return;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if ((code === 'EPERM' || code === 'EBUSY') && attempt < retries) {
        await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

export class AtomicPersistence {
  private readonly saveDir: string;
  private readonly savePath: string;
  private readonly onError: (err: unknown) => void;
  private writing = false;
  private queued: PersistedSnapshot | null = null;
  private latestSnapshot: PersistedSnapshot | null = null;

  constructor(baseDir: string, options?: { onError?: (err: unknown) => void }) {
    this.saveDir = path.join(baseDir, 'save');
    this.savePath = path.join(this.saveDir, 'latest.json');
    this.onError =
      options?.onError ??
      ((err) => {
        console.error('[persistence] 自動セーブの書き込みに失敗しました:', err);
      });
  }

  async load(): Promise<PersistedSnapshot | null> {
    try {
      const raw = await fsp.readFile(this.savePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedSnapshot;
      if (!parsed || parsed.schemaVersion !== SAVE_SCHEMA_VERSION || !parsed.state) {
        return null;
      }
      this.latestSnapshot = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  save(snapshot: PersistedSnapshot): void {
    this.latestSnapshot = snapshot;
    this.queued = snapshot;
    if (!this.writing) {
      this.drain().catch((err) => this.onError(err));
    }
  }

  private async drain(): Promise<void> {
    this.writing = true;
    try {
      while (this.queued) {
        const snap = this.queued;
        this.queued = null;
        try {
          await this.writeAtomically(snap);
        } catch (err) {
          this.onError(err);
        }
      }
    } finally {
      this.writing = false;
    }
  }

  private async writeAtomically(snapshot: PersistedSnapshot): Promise<void> {
    await fsp.mkdir(this.saveDir, { recursive: true });
    const tmpPath = path.join(this.saveDir, `latest.json.${process.pid}.tmp`);
    const payload = JSON.stringify(snapshot);
    try {
      const handle = await fsp.open(tmpPath, 'w');
      try {
        await handle.writeFile(payload, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await renameWithRetry(tmpPath, this.savePath, 4);
    } catch (err) {
      await fsp.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }
  }

  flushSyncOnExit(): void {
    if (!this.latestSnapshot) return;
    try {
      fs.mkdirSync(this.saveDir, { recursive: true });
      const tmpPath = path.join(this.saveDir, `latest.json.${process.pid}.exit.tmp`);
      fs.writeFileSync(tmpPath, JSON.stringify(this.latestSnapshot), 'utf8');
      fs.renameSync(tmpPath, this.savePath);
    } catch {
      // Best-effort flush on exit
    }
  }
}
