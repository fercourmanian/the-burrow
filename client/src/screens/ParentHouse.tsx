/**
 * The parents' La casa page (app de padres, paso 4; approved mockup
 * var/mockup-padres-2026-12-18.html): the house's scenes, its lights counted
 * by floor with one tap to switch a floor off, and what is playing, with
 * back, play or pause, next, the volume and the speaker. The full map stays
 * at /map.
 */
import { useEffect, useRef, useState } from 'react';
import { api, type MapDevice, type MapSpell, type MapSpellVerb, type MapState, type MusicRoom } from '../api.ts';
import { roomWord, sceneWord } from '../wall/map/words-es.ts';
import './parent.css';

type Props = { go: (href: string) => void };
type FloorLights = { floor: 1 | 2; name: string; lit: MapDevice[]; total: number };

export const FLOOR_NAME: Record<1 | 2, string> = { 1: 'Planta baja', 2: 'Planta alta' };

export function spellVerb(entityId: string): MapSpellVerb | null {
  const domain = entityId.slice(0, entityId.indexOf('.'));
  if (domain === 'scene') return 'scene.turn_on';
  if (domain === 'script') return 'script.turn_on';
  if (domain === 'automation') return 'automation.trigger';
  return null;
}

/** The house's lights, counted per floor: only floors that have a light. */
export function floorLights(devices: readonly MapDevice[]): FloorLights[] {
  return ([1, 2] as const).map((floor) => {
    const lights = devices.filter((d) => d.kind === 'light' && d.floor === floor);
    return { floor, name: FLOOR_NAME[floor], lit: lights.filter((d) => d.state === 'on'), total: lights.length };
  }).filter((f) => f.total > 0);
}

/** "8 luces prendidas", "1 luz prendida", "Todo apagado". */
export function litWords(n: number): string {
  if (n === 0) return 'Todo apagado';
  return n === 1 ? '1 luz prendida' : `${n} luces prendidas`;
}

/** The speaker to show first: one that plays, else the house's chosen one, else the first that can play. */
export function firstRoom(rooms: readonly MusicRoom[], target: string | null): MusicRoom | null {
  return rooms.find((r) => r.state === 'Playing') ?? rooms.find((r) => r.id === target) ?? rooms.find((r) => r.playable) ?? rooms[0] ?? null;
}

export function ParentHouse({ go }: Props) {
  const [house, setHouse] = useState<MapState | null>(null);
  const [rooms, setRooms] = useState<MusicRoom[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState('');
  const picked = useRef(false);

  function load() {
    api.mapState().then(setHouse).catch(() => setHouse(null));
    api.musicRooms().then((m) => {
      setRooms(m.rooms);
      if (!picked.current) setRoomId(firstRoom(m.rooms, m.target)?.id ?? null);
    }).catch(() => setRooms([]));
  }
  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);

  const spells = [...(house?.spells ?? [])].sort((a, b) => a.sort - b.sort);
  const floors = floorLights(house?.devices ?? []);
  const room = rooms.find((r) => r.id === roomId) ?? null;
  const shownVolume = volume ?? Math.round((room?.volume ?? 0) * 100);

  async function cast(spell: MapSpell) {
    const verb = spellVerb(spell.entity_id);
    if (!verb) return;
    setBusy(`spell-${spell.id}`);
    try {
      await api.castMapSpell(spell.entity_id, verb);
      setSaid(`Listo: ${sceneWord(spell.display_name)}.`);
    } catch {
      setSaid('No se pudo poner la escena. Probá de nuevo.');
    }
    setBusy('');
    load();
  }

  async function floorOff(f: FloorLights) {
    setBusy(`floor-${f.floor}`);
    const results = await Promise.allSettled(f.lit.map((d) => api.mapPower(d.entity_id, 'off')));
    const failed = results.filter((r) => r.status === 'rejected').length;
    setSaid(failed ? `No se pudieron apagar ${failed} de ${f.lit.length} luces.` : `Listo: apagaste ${f.name.toLowerCase()}.`);
    setBusy('');
    load();
  }

  async function control(action: string, value?: unknown) {
    if (!room) return;
    setBusy(`music-${action}`);
    try {
      await api.musicControl({ room: room.id, action, ...(value === undefined ? {} : { value }) });
      if (action === 'pause') setSaid(`En pausa en ${roomWord(room.name)}.`);
      if (action === 'play') setSaid(`Sonando en ${roomWord(room.name)}.`);
    } catch (error) {
      setSaid(error instanceof Error && error.message ? error.message : 'No se pudo manejar la música.');
    }
    setBusy('');
    setVolume(null);
    load();
  }

  const playing = room?.state === 'Playing';
  return (
    <main className="ph pk" aria-labelledby="pc-title">
      <header className="pk-head">
        <p className="ph-kick">Luces, escenas y música</p>
        <h1 id="pc-title">La casa</h1>
      </header>
      {said ? <p className="ph-said" role="status">{said}</p> : null}

      {spells.length ? (
        <div className="pc-scenes" role="group" aria-label="Escenas">
          {spells.map((spell, index) => (
            <button key={spell.id} type="button" className={`pc-scene${index === 0 ? ' ph-dark' : ''}`} disabled={busy === `spell-${spell.id}`} onClick={() => cast(spell)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" /></svg>
              {sceneWord(spell.display_name)}
            </button>
          ))}
        </div>
      ) : null}

      <section className="ph-card" aria-label="Luces">
        {floors.length ? floors.map((f) => (
          <div key={f.floor} className="pc-floor">
            <div><b>{f.name}</b><span>{litWords(f.lit.length)}</span></div>
            {f.lit.length ? <button type="button" className="ph-pill ph-sm" disabled={busy === `floor-${f.floor}`} onClick={() => floorOff(f)}>Apagar</button> : null}
          </div>
        )) : <p className="ph-hint">Todavía no hay luces conectadas.</p>}
        <button type="button" className="ph-pill pk-wide" onClick={() => go('/map')}>Ver el mapa</button>
      </section>

      <h2 className="ph-h2">{playing ? 'Sonando' : 'Música'}</h2>
      {room ? (
        <section className="ph-card pc-music" aria-label="Música">
          <div className="pc-now">
            {room.art ? <img className="pc-art" src={room.art} alt="" width="56" height="56" /> : <span className="pc-disc" aria-hidden="true" />}
            <div>
              <b>{room.title || 'Nada sonando'}</b>
              <span>{[room.artist, roomWord(room.name)].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          {room.playable ? (
            <>
              <div className="pc-ctl">
                <button type="button" aria-label="Anterior" onClick={() => control('back')} disabled={!!busy}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12M18 6l-8 6 8 6z" /></svg>
                </button>
                <button type="button" className="pc-play" aria-label={playing ? 'Pausar' : 'Reproducir'} onClick={() => control(playing ? 'pause' : 'play')} disabled={!!busy}>
                  {playing
                    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>
                    : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" /></svg>}
                </button>
                <button type="button" aria-label="Siguiente" onClick={() => control('next')} disabled={!!busy}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 6v12M6 6l8 6-8 6z" /></svg>
                </button>
              </div>
              <label className="pc-vol">
                <span>Volumen</span>
                <input type="range" min={0} max={100} value={shownVolume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  onPointerUp={(event) => control('volume', Number(event.currentTarget.value) / 100)}
                  onKeyUp={(event) => control('volume', Number(event.currentTarget.value) / 100)} />
              </label>
            </>
          ) : <p className="ph-hint">{room.reason ?? 'Este parlante no se puede manejar ahora.'}</p>}
          {rooms.length > 1 ? (
            <label className="pc-spk">
              <span>Parlante</span>
              <select value={room.id} onChange={(event) => { picked.current = true; setVolume(null); setRoomId(event.target.value); }}>
                {rooms.map((r) => <option key={r.id} value={r.id}>{roomWord(r.name)}{r.state === 'Playing' ? ' · sonando' : ''}</option>)}
              </select>
            </label>
          ) : null}
          <button type="button" className="ph-pill pk-wide" onClick={() => go('/music')}>Elegir música</button>
        </section>
      ) : (
        <section className="ph-card ph-calm"><b>Sin parlantes</b><span>Cuando conecten la música de la casa, aparece acá.</span></section>
      )}
    </main>
  );
}
