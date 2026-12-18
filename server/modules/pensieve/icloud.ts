/**
 * THE ICLOUD DOOR: the family's shared Apple Photos album, read through its
 * public website link (`BURROW_ICLOUD_ALBUM_URL`, a photos.icloud.com
 * "shared album" link). With immich.ts it is one of the only two files in
 * Pensieve that reach the network (C9).
 *
 * Apple has no published API for this: the calls below are the ones the
 * album's own web page makes (resolve the link, list the album's records,
 * download a picture), so Apple can change them without notice. When it
 * does, the wall keeps its last good set and then shows no photo.
 *
 * Read-only by construction: the three CloudKit calls are POSTs only because
 * CloudKit's read API is shaped that way (resolve and query); nothing here
 * can add, edit or delete a photo. A picture is a GET.
 *
 * The link is a secret: anyone who has it sees the album. It travels in a
 * URL to Apple and nowhere else: never in an error message, a log line, a
 * response or an audit row. Errors name the step, never the link or a body.
 *
 * What iCloud sends back also carries the album owner's name and email: none
 * of it is read. Only each photo's id, kind, date, size and picture
 * addresses are kept, in memory.
 */

export type IcloudConfig = { token: string; api: string; local: boolean };

/** A share token, as Apple writes them. */
const TOKEN = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Read per call so a test can stand a fake iCloud up without a fresh process.
 * The real link names photos.icloud.com, whose album data lives on
 * ckdatabasews.icloud.com. Any other origin is a fake standing in for both
 * (the tests): it must be http on the loopback.
 */
export function icloudConfig(): IcloudConfig | null {
  const raw = (process.env.BURROW_ICLOUD_ALBUM_URL ?? '').trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const match = /^\/shared\/album\/([^/]+)\/?$/.exec(url.pathname);
  const token = match?.[1] ?? '';
  if (!TOKEN.test(token)) return null;
  if (url.protocol === 'https:' && url.hostname === 'photos.icloud.com') {
    return { token, api: 'https://ckdatabasews.icloud.com', local: false };
  }
  if (url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) {
    return { token, api: url.origin, local: true };
  }
  return null;
}

export class IcloudError extends Error {
  constructor(readonly status: number | null, message: string) {
    super(message);
  }
}

/** One photo or video of the album, as Pensieve keeps it in memory. */
export type AlbumAsset = {
  /** The asset's record name, lower-cased: a UUID. */
  id: string;
  kind: 'image' | 'video';
  /** When it was taken, as the local wall-clock time where it was taken, written as ISO with a Z (Immich's localDateTime). */
  takenAt: string;
  w: number;
  h: number;
  /** Where its small JPEG and its largest picture a browser can show are. */
  thumb: string | null;
  preview: string | null;
};

const DEADLINE_MS = 15_000;
/** No picture in a shared album is anywhere near this; anything bigger is refused. */
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
/** CloudKit answers up to this many records a page (an asset and its master are two). */
const PAGE_RECORDS = 200;
/** A family album, not an archive: 20 pages is 2,000 photos. */
export const MAX_ALBUM_PAGES = 20;
/** How long one read of the album stands before it is read again. */
export const ALBUM_FRESH_MS = 10 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Raw = Record<string, unknown>;
function record(value: unknown): Raw | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : null;
}
/** A CloudKit field's value: `fields[name].value`. */
function field(fields: Raw | null, name: string): unknown {
  return record(fields?.[name])?.value;
}
function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function positive(value: unknown): number {
  const n = num(value);
  return n !== null && n > 0 ? Math.round(n) : 0;
}

/**
 * Where a server named in an answer may be: Apple's own, over https, for the
 * real link; the fake's own origin for a test. Anything else is refused, so a
 * changed answer can never point the house server at another machine.
 */
function trusted(cfg: IcloudConfig, raw: unknown, suffix: '.icloud.com' | '.icloud-content.com'): URL | null {
  if (typeof raw !== 'string') return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (cfg.local) return url.origin === new URL(cfg.api).origin ? url : null;
  return url.protocol === 'https:' && url.hostname.endsWith(suffix) && !url.username && !url.password ? url : null;
}

async function call(url: string, init: RequestInit, step: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEADLINE_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'error' });
  } catch {
    throw new IcloudError(null, `iCloud could not be reached (${step})`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** One CloudKit read. The share token and the access token ride in the query, as the album page sends them. */
async function cloudkit(cfg: IcloudConfig, base: string, scope: 'public' | 'shared', path: 'records/resolve' | 'records/query', body: unknown, access: string | null, signal?: AbortSignal): Promise<Raw> {
  const params = new URLSearchParams({ remapEnums: 'true', getCurrentSyncToken: 'true', sharing_url_key: cfg.token });
  if (access) params.set('publicAccessAuthToken', access);
  const response = await call(`${base}/database/1/com.apple.photos.cloud/production/${scope}/${path}?${params}`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', accept: 'application/json', origin: 'https://photos.icloud.com' },
    body: JSON.stringify(body),
  }, path, signal);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new IcloudError(response.status, `iCloud answered ${response.status} (${path})`);
  }
  try {
    const value = record(await response.json());
    if (!value) throw new Error('not an object');
    return value;
  } catch {
    throw new IcloudError(response.status, `iCloud sent unreadable JSON (${path})`);
  }
}

type Share = { zoneID: Raw; access: string; partition: string };

/** The link, resolved: which zone holds the album, and a short-lived token to read it without an Apple ID. */
async function resolveShare(cfg: IcloudConfig, signal?: AbortSignal): Promise<Share> {
  const answer = await cloudkit(cfg, cfg.api, 'public', 'records/resolve', { shortGUIDs: [{ value: cfg.token }] }, null, signal);
  const first = record(Array.isArray(answer.results) ? answer.results[0] : null);
  const zoneID = record(first?.zoneID);
  const anonymous = record(first?.anonymousPublicAccess);
  const access = typeof anonymous?.token === 'string' ? anonymous.token : '';
  const partition = trusted(cfg, anonymous?.databasePartition, '.icloud.com');
  if (!zoneID || typeof zoneID.zoneName !== 'string' || !access || !partition) {
    throw new IcloudError(null, 'iCloud did not open the shared album (resolve)');
  }
  return { zoneID: { zoneName: zoneID.zoneName, ownerRecordName: zoneID.ownerRecordName, zoneType: zoneID.zoneType }, access, partition: partition.origin };
}

/** A picture's address from a CloudKit asset field, with the file name it asks for filled in. */
function pictureUrl(cfg: IcloudConfig, fields: Raw | null, name: string): string | null {
  const url = trusted(cfg, record(field(fields, name))?.downloadURL, '.icloud-content.com');
  return url ? url.href.replace(/\$%7Bf%7D|\$\{f\}/g, 'photo.jpg') : null;
}

const JPEG_KINDS = new Set(['public.jpeg', 'public.png']);

/** One asset and its master, as an AlbumAsset; null for anything that is not a usable photo or video. */
function albumAsset(cfg: IcloudConfig, asset: Raw, master: Raw | undefined): AlbumAsset | null {
  const name = typeof asset.recordName === 'string' && UUID.test(asset.recordName) ? asset.recordName.toLowerCase() : null;
  const fields = record(asset.fields);
  const mfields = record(master?.fields);
  if (!name || !mfields || asset.deleted === true || num(field(fields, 'isHidden')) === 1) return null;
  const date = num(field(fields, 'assetDate'));
  if (date === null) return null;
  const offset = num(field(fields, 'timeZoneOffset')) ?? 0;
  const local = new Date(date + offset * 1000);
  if (Number.isNaN(local.getTime())) return null;
  const type = String(field(mfields, 'itemType') ?? '');
  const kind = type.includes('movie') || type.includes('video') || type === 'public.mpeg-4' ? 'video' : 'image';
  let w = positive(field(mfields, 'resOriginalWidth'));
  let h = positive(field(mfields, 'resOriginalHeight'));
  // EXIF orientations 5-8 are a quarter turn: the picture stands the other way.
  if ([5, 6, 7, 8].includes(num(field(fields, 'orientation')) ?? 1)) [w, h] = [h, w];
  const thumb = pictureUrl(cfg, mfields, 'resJPEGThumbRes');
  // The largest picture every browser can draw: the medium JPEG, or the original when it is a JPEG or PNG, else the thumbnail.
  const preview = pictureUrl(cfg, mfields, 'resJPEGMedRes')
    ?? (JPEG_KINDS.has(type) ? pictureUrl(cfg, mfields, 'resOriginalRes') : null)
    ?? thumb;
  return { id: name, kind, takenAt: local.toISOString(), w, h, thumb, preview };
}

/** Every asset of the album, oldest first: every page, up to MAX_ALBUM_PAGES. */
async function readAlbum(cfg: IcloudConfig, signal?: AbortSignal): Promise<AlbumAsset[]> {
  const share = await resolveShare(cfg, signal);
  const assets: Raw[] = [];
  const masters = new Map<string, Raw>();
  let marker: string | null = null;
  for (let page = 0; page < MAX_ALBUM_PAGES; page++) {
    const answer = await cloudkit(cfg, share.partition, 'shared', 'records/query', {
      query: {
        recordType: 'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted',
        filterBy: [{ fieldName: 'direction', comparator: 'EQUALS', fieldValue: { value: 'ASCENDING', type: 'STRING' } }],
      },
      zoneID: share.zoneID,
      resultsLimit: PAGE_RECORDS,
      ...(marker ? { continuationMarker: marker } : {}),
    }, share.access, signal);
    for (const entry of Array.isArray(answer.records) ? answer.records : []) {
      const r = record(entry);
      if (!r) continue;
      if (r.recordType === 'CPLAsset') assets.push(r);
      else if (r.recordType === 'CPLMaster' && typeof r.recordName === 'string') masters.set(r.recordName, r);
    }
    marker = typeof answer.continuationMarker === 'string' && answer.continuationMarker ? answer.continuationMarker : null;
    if (!marker) break;
  }
  const out: AlbumAsset[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    const ref = record(field(record(asset.fields), 'masterRef'));
    const item = albumAsset(cfg, asset, typeof ref?.recordName === 'string' ? masters.get(ref.recordName) : undefined);
    if (item && !seen.has(item.id)) { seen.add(item.id); out.push(item); }
  }
  return out.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
}

type Held = { token: string; at: number; assets: AlbumAsset[]; flight?: Promise<AlbumAsset[]> };
let held: Held | null = null;

/** Tests only: forget the album, as if ten minutes had passed. */
export function forgetAlbum(): void {
  held = null;
}

/**
 * The album, read at most once every ten minutes (`fresh` asks again now).
 * Concurrent callers share one read; a failed read throws and keeps nothing.
 */
export async function albumAssets(cfg: IcloudConfig, signal?: AbortSignal, fresh = false): Promise<AlbumAsset[]> {
  const now = Date.now();
  if (held && held.token === cfg.token) {
    if (held.flight) return held.flight;
    if (!fresh && now - held.at < ALBUM_FRESH_MS) return held.assets;
  }
  const flight = readAlbum(cfg, signal);
  const slot: Held = { token: cfg.token, at: held?.token === cfg.token ? held.at : 0, assets: held?.token === cfg.token ? held.assets : [], flight };
  held = slot;
  try {
    const assets = await flight;
    if (held === slot) held = { token: cfg.token, at: Date.now(), assets };
    return assets;
  } catch (error) {
    if (held === slot) held = slot.at ? { token: cfg.token, at: slot.at, assets: slot.assets } : null;
    throw error;
  }
}

/** One picture's bytes, bounded. Null when iCloud has no such picture (any 4xx). */
async function readPicture(url: string, signal?: AbortSignal): Promise<Uint8Array | null> {
  const response = await call(url, { method: 'GET', headers: { accept: 'image/*' } }, 'picture', signal);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status >= 500) throw new IcloudError(response.status, `iCloud answered ${response.status} (picture)`);
    return null;
  }
  if (Number(response.headers.get('content-length') ?? '0') > MAX_IMAGE_BYTES) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    throw new IcloudError(null, 'iCloud stopped answering (picture)');
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.byteLength; }
  return out;
}

/**
 * A photo's thumbnail or preview. A picture's address lasts only a while, so
 * when the one held is refused the album is read again once and the new
 * address tried. Null when the album has no such photo.
 */
export async function albumImage(cfg: IcloudConfig, id: string, size: 'thumbnail' | 'preview', signal?: AbortSignal): Promise<Uint8Array | null> {
  const pick = (assets: AlbumAsset[]) => {
    const asset = assets.find((a) => a.id === id && a.kind === 'image');
    return asset ? (size === 'thumbnail' ? asset.thumb : asset.preview) : null;
  };
  const first = pick(await albumAssets(cfg, signal));
  if (!first) return null;
  const bytes = await readPicture(first, signal);
  if (bytes) return bytes;
  const again = pick(await albumAssets(cfg, signal, true));
  return again ? readPicture(again, signal) : null;
}
