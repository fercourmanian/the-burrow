import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.ts';
import { seedUsers } from '../server/seed.ts';
import { albumAssets, forgetAlbum, icloudConfig, type AlbumAsset } from '../server/modules/pensieve/icloud.ts';
import { ALBUM_PICKS, albumToday, syncPensieve } from '../server/modules/pensieve/sync.ts';
import { JPEG, ZONE, localToday } from './fixtures/pensieve-immich.ts';

/**
 * The shared Apple Photos album (server/modules/pensieve/icloud.ts), against a
 * fake iCloud on the loopback that answers the three calls the album's own
 * web page makes: resolve the link, list the album, download a picture.
 */

const TOKEN = 'FakeAlbumToken_123';
const OWNER_EMAIL = 'owner.secret@example.com';
const OWNER_NAME = 'Ownername Secretsurname';
const ACCESS = 'ANON-ACCESS-TOKEN';

type Photo = { id: string; at: string; offset?: number; kind?: 'image' | 'video'; type?: string; med?: boolean; orientation?: number };

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const fn of cleanups.splice(0).reverse()) fn();
  forgetAlbum();
});

function isolateEnv(vars: Record<string, string>): void {
  const saved = Object.entries(process.env).filter(([key]) => key.startsWith('BURROW_'));
  for (const [key] of saved) delete process.env[key];
  Object.assign(process.env, { BURROW_TZ: ZONE, ...vars });
  cleanups.push(() => {
    for (const key of Object.keys(process.env)) if (key.startsWith('BURROW_')) delete process.env[key];
    for (const [key, value] of saved) process.env[key] = value;
  });
}

const uuid = (n: number) => `0000000${n}`.slice(-8).toUpperCase() + '-AAAA-4BBB-8CCC-DDDDDDDDDDDD';

function fakeIcloud(photos: Photo[], opts: { partition?: string; pageSize?: number } = {}) {
  const seen: { method: string; path: string; search: URLSearchParams }[] = [];
  const gone = new Set<string>();
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      seen.push({ method: req.method, path: url.pathname, search: url.searchParams });
      const origin = url.origin;
      if (url.pathname.endsWith('/public/records/resolve') && req.method === 'POST') {
        if (url.searchParams.get('sharing_url_key') !== TOKEN) return new Response('{}', { status: 404 });
        return Response.json({ results: [{
          zoneID: { zoneName: 'SharedCollection-1', ownerRecordName: '_owner', zoneType: 'REGULAR_CUSTOM_ZONE' },
          share: { owner: { userIdentity: { nameComponents: { givenName: OWNER_NAME }, lookupInfo: { emailAddress: OWNER_EMAIL } } } },
          anonymousPublicAccess: { token: ACCESS, tokenTTL: 1200000, databasePartition: opts.partition ?? origin },
        }] });
      }
      if (url.pathname.endsWith('/shared/records/query') && req.method === 'POST') {
        if (url.searchParams.get('publicAccessAuthToken') !== ACCESS) return Response.json({ serverErrorCode: 'AUTHENTICATION_FAILED' }, { status: 401 });
        const body = await req.json() as { continuationMarker?: string };
        const size = opts.pageSize ?? photos.length;
        const start = Number(body.continuationMarker ?? 0);
        const page = photos.filter((p) => !gone.has(p.id)).slice(start, start + size);
        const records = page.flatMap((p, i) => {
          const master = `master-${start + i}`;
          const res = (kind: string) => ({ value: { downloadURL: `${origin}/pic/${p.id}/${kind}/\${f}`, size: 10 } });
          return [
            { recordName: master, recordType: 'CPLMaster', fields: {
              itemType: { value: p.type ?? (p.kind === 'video' ? 'com.apple.quicktime-movie' : 'public.jpeg') },
              resOriginalWidth: { value: 4000 }, resOriginalHeight: { value: 3000 },
              resJPEGThumbRes: res('thumb'), resOriginalRes: res('original'), ...(p.med ? { resJPEGMedRes: res('med') } : {}),
            } },
            { recordName: p.id, recordType: 'CPLAsset', fields: {
              assetDate: { value: Date.parse(p.at) }, timeZoneOffset: { value: p.offset ?? 0 },
              orientation: { value: p.orientation ?? 1 }, masterRef: { value: { recordName: master } },
            } },
          ];
        });
        const next = start + size < photos.length ? String(start + size) : undefined;
        return Response.json({ records, ...(next ? { continuationMarker: next } : {}) });
      }
      const pic = /^\/pic\/([^/]+)\/([a-z]+)\/photo\.jpg$/.exec(url.pathname);
      if (pic && req.method === 'GET') {
        if (gone.has(pic[1]!)) return new Response('gone', { status: 404 });
        return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } });
      }
      return new Response('no', { status: 404 });
    },
  });
  cleanups.push(() => server.stop(true));
  return { url: `http://127.0.0.1:${server.port}/shared/album/${TOKEN}`, origin: `http://127.0.0.1:${server.port}`, seen, gone };
}

describe('the link (BURROW_ICLOUD_ALBUM_URL)', () => {
  test('a photos.icloud.com shared album link reads its album on ckdatabasews.icloud.com', () => {
    isolateEnv({ BURROW_ICLOUD_ALBUM_URL: `https://photos.icloud.com/shared/album/${TOKEN}` });
    expect(icloudConfig()).toEqual({ token: TOKEN, api: 'https://ckdatabasews.icloud.com', local: false });
  });

  test('any other host, a plain-http host off the loopback, or a broken token is no album at all', () => {
    for (const raw of [
      `https://evil.example.com/shared/album/${TOKEN}`,
      `http://photos.icloud.com/shared/album/${TOKEN}`,
      `http://192.168.1.5/shared/album/${TOKEN}`,
      'https://photos.icloud.com/shared/album/bad token',
      'https://photos.icloud.com/shared/album/',
      'not a link',
    ]) {
      isolateEnv({ BURROW_ICLOUD_ALBUM_URL: raw });
      expect(icloudConfig(), raw).toBeNull();
    }
  });
});

describe('reading the album', () => {
  test('every page, each photo once, by its local date, the right way up, with a picture a browser can draw', async () => {
    const fake = fakeIcloud([
      { id: uuid(1), at: '2021-06-10T15:00:00Z', offset: -3 * 3600 },
      { id: uuid(2), at: '2020-01-01T01:00:00Z', offset: -3 * 3600, orientation: 6 },
      { id: uuid(3), at: '2019-05-05T12:00:00Z', type: 'public.heic' },
      { id: uuid(4), at: '2018-05-05T12:00:00Z', type: 'public.heic', med: true },
      { id: uuid(5), at: '2017-05-05T12:00:00Z', kind: 'video' },
    ], { pageSize: 2 });
    isolateEnv({ BURROW_ICLOUD_ALBUM_URL: fake.url });
    const assets = await albumAssets(icloudConfig()!);
    expect(assets.map((a) => a.id)).toEqual([5, 4, 3, 2, 1].map((n) => uuid(n).toLowerCase()));
    const byId = new Map(assets.map((a) => [a.id, a] as const));
    // 01:00 UTC on New Year's Day is still 31 December in Buenos Aires.
    expect(byId.get(uuid(2).toLowerCase())!.takenAt).toBe('2019-12-31T22:00:00.000Z');
    expect(byId.get(uuid(2).toLowerCase())!).toMatchObject({ w: 3000, h: 4000 });
    expect(byId.get(uuid(1).toLowerCase())!).toMatchObject({ w: 4000, h: 3000 });
    expect(byId.get(uuid(1).toLowerCase())!.preview).toContain('/original/photo.jpg');
    expect(byId.get(uuid(3).toLowerCase())!.preview).toContain('/thumb/photo.jpg');
    expect(byId.get(uuid(4).toLowerCase())!.preview).toContain('/med/photo.jpg');
    expect(byId.get(uuid(5).toLowerCase())!.kind).toBe('video');
    expect(fake.seen.filter((s) => s.path.endsWith('/records/query'))).toHaveLength(3);
    // Read-only: POSTs only to the two CloudKit reads.
    for (const s of fake.seen) expect(s.method === 'POST' && /\/records\/(resolve|query)$/.test(s.path), s.path).toBe(true);
  });

  test('an answer that names a server other than its own is refused, and nothing is asked of that server', async () => {
    const fake = fakeIcloud([{ id: uuid(1), at: '2021-06-10T15:00:00Z' }], { partition: 'http://127.0.0.2:9' });
    isolateEnv({ BURROW_ICLOUD_ALBUM_URL: fake.url });
    await expect(albumAssets(icloudConfig()!)).rejects.toThrow('iCloud did not open the shared album (resolve)');
    expect(fake.seen.map((s) => s.path.split('/').pop())).toEqual(['resolve']);
  });
});

describe('the day the wall shows', () => {
  const asset = (n: number, takenAt: string, kind: 'image' | 'video' = 'image'): AlbumAsset => ({
    id: uuid(n).toLowerCase(), kind, takenAt, w: 4, h: 3, thumb: 'x', preview: 'x',
  });

  test('an earlier year\'s photo taken on today\'s date is a memory; this year\'s is not', () => {
    const today = albumToday([
      asset(1, '2023-12-18T10:00:00.000Z'), asset(2, '2020-12-18T23:59:00.000Z'), asset(3, '2026-12-18T09:00:00.000Z'), asset(4, '2022-12-17T10:00:00.000Z'),
    ], '2026-12-18');
    expect(today.album).toBeUndefined();
    expect(today.years.map((y) => [y.year, y.items.map((i) => i.id)])).toEqual([[2023, [uuid(1).toLowerCase()]], [2020, [uuid(2).toLowerCase()]]]);
    expect(today.total).toBe(2);
  });

  test('a day with no photo of its own deals a few of the album\'s photos, never a video, the same ones all day', () => {
    const all = Array.from({ length: 20 }, (_, i) => asset(i + 1, `${2010 + (i % 10)}-0${1 + (i % 9)}-1${i % 9}T10:00:00.000Z`));
    all.push(asset(99, '2015-03-03T10:00:00.000Z', 'video'));
    const one = albumToday(all, '2026-12-18');
    const again = albumToday([...all].reverse(), '2026-12-18');
    const other = albumToday(all, '2026-12-19');
    const ids = (t: typeof one) => t.years.flatMap((y) => y.items.map((i) => i.id)).sort();
    expect(one.album).toBe(true);
    expect(ids(one)).toHaveLength(ALBUM_PICKS);
    expect(ids(one)).toEqual(ids(again));
    expect(ids(one)).not.toEqual(ids(other));
    expect(ids(one)).not.toContain(uuid(99).toLowerCase());
    expect(one.years.map((y) => y.year)).toEqual([...one.years.map((y) => y.year)].sort((a, b) => b - a));
  });
});

describe('the wall, end to end', () => {
  function house(photos: Photo[]) {
    const fake = fakeIcloud(photos);
    const cache = mkdtempSync(join(tmpdir(), 'pensieve-icloud-cache-'));
    cleanups.push(() => rmSync(cache, { recursive: true, force: true }));
    isolateEnv({ BURROW_ICLOUD_ALBUM_URL: fake.url, BURROW_PENSIEVE_CACHE: cache });
    const app = createApp(':memory:');
    cleanups.push(() => app.db.close());
    seedUsers(app.db);
    const get = (path: string) => app.fetch(new Request(`http://burrow.local${path}`, { headers: { host: 'burrow.local' } }), '127.0.0.1');
    return { fake, app, get };
  }

  test('the album\'s photos reach the wall as "Del álbum", their pictures through the house server, and nothing of the owner leaves it', async () => {
    const today = localToday();
    const photos: Photo[] = [
      { id: uuid(1), at: '2019-03-03T15:00:00Z' }, { id: uuid(2), at: '2020-04-04T15:00:00Z' }, { id: uuid(3), at: '2021-05-05T15:00:00Z', kind: 'video' },
    ];
    const h = house(photos.filter((p) => p.at.slice(5, 10) !== today.slice(5, 10)));
    expect((await syncPensieve(h.app.db)).result).toBe('synced');
    const response = await h.get('/api/panel');
    const text = await response.text();
    const block = JSON.parse(text).blocks.pensieve;
    expect(block.status).toBe('ok');
    expect(block.album).toBe(true);
    expect(block.slides).toHaveLength(2);
    for (const secret of [OWNER_EMAIL, OWNER_NAME, TOKEN, ACCESS, h.fake.origin]) expect(text.includes(secret), secret).toBe(false);
    const picture = await h.get(block.slides[0].src);
    expect(picture.status).toBe(200);
    expect(picture.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(JPEG);
    // A photo the album no longer holds stops at the album's next read, even from the cache.
    const id = /\/asset\/([^/]+)\//.exec(block.slides[0].src)![1]!;
    h.fake.gone.add(id.toUpperCase());
    forgetAlbum();
    expect((await h.get(block.slides[0].src)).status).toBe(404);
  });

  test('a photo taken on today\'s date in an earlier year is "Un día como hoy" (no album mark)', async () => {
    const today = localToday();
    const year = Number(today.slice(0, 4)) - 3;
    const h = house([{ id: uuid(7), at: `${year}${today.slice(4)}T15:00:00Z` }, { id: uuid(8), at: '2019-01-15T15:00:00Z' }]);
    expect((await syncPensieve(h.app.db)).result).toBe('synced');
    const block = JSON.parse(await (await h.get('/api/panel')).text()).blocks.pensieve;
    expect(block.album).toBeUndefined();
    expect(block.slides.map((s: { year: number }) => s.year)).toEqual([year]);
  });

  test('when iCloud cannot be reached the sync fails without the link in its words', async () => {
    isolateEnv({ BURROW_ICLOUD_ALBUM_URL: `http://127.0.0.1:9/shared/album/${TOKEN}` });
    const app = createApp(':memory:');
    cleanups.push(() => app.db.close());
    const outcome = await syncPensieve(app.db);
    expect(outcome.result).toBe('failed');
    expect(outcome.error).toBe('iCloud could not be reached (records/resolve)');
    expect(JSON.stringify(outcome).includes(TOKEN)).toBe(false);
  });
});
