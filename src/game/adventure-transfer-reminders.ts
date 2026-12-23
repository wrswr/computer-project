import type { AdventureWorld } from './adventure-story';

export type TransferPracticeReminder = { dueAt: number };
export type TransferReminderRead = { reminder: TransferPracticeReminder | null; available: boolean };

const storageKey = 'pc-world:adventure-transfer-reminders:v1';
const reminderVersion = 1;
const validWorlds: readonly AdventureWorld[] = [
  'cpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case', 'network',
  'firmware', 'operatingSystem', 'driver', 'display', 'gpu',
];
const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
const maximumReminderHorizonMs = 365 * 24 * 60 * 60 * 1000;

type ReminderDocument = { version: 1; reminders: Partial<Record<AdventureWorld, number>> };

function readDocument(): { document: ReminderDocument; available: boolean } {
  const empty: ReminderDocument = { version: reminderVersion, reminders: {} };
  if (typeof window === 'undefined') return { document: empty, available: false };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { document: empty, available: true };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || parsed.version !== reminderVersion ||
        !('reminders' in parsed) || !parsed.reminders || typeof parsed.reminders !== 'object') {
      return { document: empty, available: true };
    }
    const source = parsed.reminders as Record<string, unknown>;
    const reminders: ReminderDocument['reminders'] = {};
    const now = Date.now();
    for (const world of validWorlds) {
      const dueAt = source[world];
      if (typeof dueAt === 'number' && Number.isSafeInteger(dueAt) && dueAt > now - maximumReminderHorizonMs &&
          dueAt <= now + maximumReminderHorizonMs) reminders[world] = dueAt;
    }
    return { document: { version: reminderVersion, reminders }, available: true };
  } catch {
    return { document: empty, available: false };
  }
}

export function readTransferPracticeReminder(world: AdventureWorld): TransferReminderRead {
  const result = readDocument();
  const dueAt = result.document.reminders[world];
  return { reminder: dueAt === undefined ? null : { dueAt }, available: result.available };
}

export function readDueTransferPracticeReminders(now = Date.now()): { worlds: AdventureWorld[]; available: boolean } {
  const result = readDocument();
  if (!Number.isSafeInteger(now) || now < 0) return { worlds: [], available: result.available };
  return {
    worlds: validWorlds.filter(world => {
      const dueAt = result.document.reminders[world];
      return dueAt !== undefined && dueAt <= now;
    }),
    available: result.available,
  };
}

export function scheduleTransferPracticeReminder(world: AdventureWorld, now = Date.now()): TransferReminderRead {
  const result = readDocument();
  if (!Number.isSafeInteger(now) || now < 0 || now > Number.MAX_SAFE_INTEGER - sevenDaysMs) {
    return { reminder: null, available: result.available };
  }
  const dueAt = now + sevenDaysMs;
  const reminders = { ...result.document.reminders, [world]: dueAt };
  try {
    if (typeof window === 'undefined') return { reminder: { dueAt }, available: false };
    window.localStorage.setItem(storageKey, JSON.stringify({ version: reminderVersion, reminders } satisfies ReminderDocument));
    return { reminder: { dueAt }, available: true };
  } catch {
    return { reminder: { dueAt }, available: false };
  }
}

export function cancelTransferPracticeReminder(world: AdventureWorld): boolean {
  const result = readDocument();
  if (typeof window === 'undefined') return false;
  try {
    const reminders = { ...result.document.reminders };
    delete reminders[world];
    window.localStorage.setItem(storageKey, JSON.stringify({ version: reminderVersion, reminders } satisfies ReminderDocument));
    return true;
  } catch {
    return false;
  }
}

