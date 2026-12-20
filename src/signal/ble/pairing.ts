/**
 * QR pairing: the sticker on each device holds `pakkeng://pair?v=1&id=PK-1A2B3C` (optionally `&n=<advertised name>`).
 * The app pairs once, remembers only the device ID, and from then on connects to that device and no other
 * (scan filter: PakKeng service UUID + advertised name; after connecting, the ID read from the device must match).
 * Format and rules: docs/BLE_PROTOCOL.md § "QR และการจับคู่".
 */

export interface Pairing {
  /** "PK-1A2B3C" (uppercase hex). */
  id: string;
  /** Advertised BLE name to look for; the ID itself unless the sticker says otherwise. */
  name: string;
}

export type PairingError = "empty" | "too-long" | "not-pakkeng" | "version" | "bad-id" | "bad-name";
export type PairingResult = { ok: true; pairing: Pairing } | { ok: false; error: PairingError };

export const PAIRING_VERSION = "1";
/** Own key in the same namespace as the rest of the app's localStorage. Holds a device ID only — no personal data. */
export const PAIRED_DEVICE_KEY = "nasal-trainer-demo:ble-paired-device";

const MAX_PAYLOAD_CHARS = 256;
const DEVICE_ID_RE = /^PK-[0-9A-F]{6}$/;
/** Printable ASCII without spaces, ≤ 29 bytes (what fits a legacy advertising / scan-response name). */
const NAME_RE = /^[\x21-\x7e]{1,29}$/;
/**
 * Parsed by hand rather than with `new URL()`: Android WebViews older than ~Chrome 130 parse the host of
 * non-http schemes differently, and this app must work on cheap phones with old WebViews.
 */
const PAYLOAD_RE = /^pakkeng:\/\/pair\/?(?:\?([^#]*))?(?:#.*)?$/i;

/**
 * Accepts what a parent might type from the sticker: "PK-1A2B3C", "pk 1a2b3c", "PK1A2B3C", "1A2B3C", any dash.
 * Returns the canonical "PK-1A2B3C", or null.
 */
export function normalizeDeviceId(text: string): string | null {
  const m = /^(?:PK[\s\-‐-―]?)?([0-9A-F]{6})$/i.exec(text.trim());
  return m ? `PK-${m[1].toUpperCase()}` : null;
}

function strictId(raw: string): string | null {
  const id = raw.toUpperCase();
  return DEVICE_ID_RE.test(id) ? id : null;
}

/** Reads a scanned QR (or a typed ID). Never throws. */
export function parsePairingPayload(text: string): PairingResult {
  const t = text.trim();
  if (!t) return { ok: false, error: "empty" };
  if (t.length > MAX_PAYLOAD_CHARS) return { ok: false, error: "too-long" };

  const m = PAYLOAD_RE.exec(t);
  if (!m) {
    // A sticker or a parent may give just the ID.
    const id = normalizeDeviceId(t);
    return id ? { ok: true, pairing: { id, name: id } } : { ok: false, error: "not-pakkeng" };
  }

  const q = new URLSearchParams(m[1] ?? "");
  const v = q.getAll("v");
  if (v.length !== 1 || v[0] !== PAIRING_VERSION) return { ok: false, error: "version" };
  const ids = q.getAll("id");
  const id = ids.length === 1 ? strictId(ids[0]) : null;
  if (!id) return { ok: false, error: "bad-id" };
  const names = q.getAll("n");
  if (names.length > 1) return { ok: false, error: "bad-name" };
  const name = names.length === 1 ? names[0] : id;
  if (!NAME_RE.test(name)) return { ok: false, error: "bad-name" };
  return { ok: true, pairing: { id, name } };
}

/** Builds the text to print as the QR sticker (`n` only when the advertised name differs from the ID). */
export function formatPairingPayload(p: Pairing): string {
  if (!DEVICE_ID_RE.test(p.id)) throw new RangeError(`device ID must look like PK-1A2B3C: ${p.id}`);
  if (!NAME_RE.test(p.name)) throw new RangeError(`advertised name must be 1–29 printable ASCII characters without spaces: ${p.name}`);
  const base = `pakkeng://pair?v=${PAIRING_VERSION}&id=${p.id}`;
  return p.name === p.id ? base : `${base}&n=${encodeURIComponent(p.name)}`;
}

/** The part of Storage this module uses (injectable for tests). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** localStorage when there is one; null in tests / server rendering / blocked storage. */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function valid(p: Pairing): boolean {
  return DEVICE_ID_RE.test(p.id) && NAME_RE.test(p.name);
}

/** Remembers the paired device (replaces any earlier one). false when invalid or storage refused. */
export function savePairedDevice(p: Pairing, store: KeyValueStore | null = browserStore()): boolean {
  if (!store || !valid(p)) return false;
  try {
    store.setItem(PAIRED_DEVICE_KEY, JSON.stringify({ v: 1, id: p.id, name: p.name }));
    return true;
  } catch {
    return false;
  }
}

/** The remembered device, or null (never paired, or the stored value is corrupt). */
export function loadPairedDevice(store: KeyValueStore | null = browserStore()): Pairing | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PAIRED_DEVICE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as unknown;
    if (typeof o !== "object" || o === null || Array.isArray(o)) return null;
    const { v, id, name } = o as Record<string, unknown>;
    if (v !== 1 || typeof id !== "string" || typeof name !== "string") return null;
    const p = { id, name };
    return valid(p) ? p : null;
  } catch {
    return null;
  }
}

export function forgetPairedDevice(store: KeyValueStore | null = browserStore()): void {
  try {
    store?.removeItem(PAIRED_DEVICE_KEY);
  } catch {
    // storage blocked: nothing to forget
  }
}
