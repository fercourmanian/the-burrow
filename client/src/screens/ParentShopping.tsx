/**
 * The parents' Compras page (app de padres, paso 4; approved mockup
 * var/mockup-padres-2026-12-18.html): the family's list, one field to add,
 * a tap to check off, and the week's dinners, each a tap to set or change.
 * The children keep the full Grocery page; this is the parents' phone.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { api, call, type GroceryItem, type GroceryState } from '../api.ts';
import { readDinner, sendDinner } from './ParentHome.tsx';
import './parent.css';

type DinnerDay = { day: string; dish: string | null };
type DinnerState = { today: string; days: DinnerDay[] };
const clearDinner = (day: string) => call<DinnerState>(`/api/m/grocery/dinner/${encodeURIComponent(day)}`, { method: 'DELETE' });

const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
/** "Hoy", "Mañana", then the weekday short: "Dom". */
export function dinnerDayWord(day: string, today: string): string {
  if (day === today) return 'Hoy';
  const at = new Date(`${day}T12:00:00Z`), base = new Date(`${today}T12:00:00Z`);
  if (Math.round((at.getTime() - base.getTime()) / 86400000) === 1) return 'Mañana';
  return DAY_SHORT[at.getUTCDay()]!;
}

/** "2 litros · pidió Mamá", "pidieron Mamá y Fran", or only the amount. */
export function itemLine(item: Pick<GroceryItem, 'qty_note' | 'added_by_name' | 'requesters'>): string {
  const who = [...new Set([item.added_by_name, ...item.requesters].filter(Boolean))];
  const asked = who.length === 0 ? '' : who.length === 1 ? `pidió ${who[0]}` : `pidieron ${who.slice(0, -1).join(', ')} y ${who.at(-1)}`;
  return [item.qty_note?.trim(), asked].filter(Boolean).join(' · ');
}

export function ParentShopping() {
  const [list, setList] = useState<GroceryState | null>(null);
  const [dinner, setDinner] = useState<DinnerState | null>(null);
  const [draft, setDraft] = useState('');
  const [said, setSaid] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [dish, setDish] = useState('');

  function load() {
    api.groceryState().then(setList).catch(() => setSaid('No se pudo abrir la lista.'));
    readDinner().then(setDinner).catch(() => setDinner(null));
  }
  useEffect(load, []);

  async function add(event: FormEvent) {
    event.preventDefault();
    const name = draft.trim();
    if (!name) return;
    try {
      await api.addGroceryItem(name);
      setDraft('');
      setSaid(`Agregaste ${name}.`);
    } catch {
      setSaid('No se pudo agregar. Probá de nuevo.');
    }
    load();
  }

  async function checkOff(item: GroceryItem) {
    try {
      await api.checkOffGroceryItem(item.id);
      setSaid(`Listo: ${item.name} ya está.`);
    } catch {
      setSaid('No se pudo tachar. Probá de nuevo.');
    }
    load();
  }

  async function saveDish(event: FormEvent, day: string) {
    event.preventDefault();
    const words = dish.trim();
    try {
      setDinner(words ? await sendDinner(day, words) : await clearDinner(day));
      setEditing(null);
      setSaid(words ? 'Listo, ya está en la pared.' : 'Sacaste la cena de ese día.');
    } catch {
      setSaid('No se pudo guardar la cena. Probá de nuevo.');
    }
  }

  const items = list?.items ?? [];
  return (
    <main className="ph pk" aria-labelledby="ps-title">
      <header className="pk-head">
        <p className="ph-kick">La lista de la familia</p>
        <h1 id="ps-title">Compras</h1>
      </header>
      <form className="ph-add ps-add" onSubmit={add}>
        <input aria-label="Qué hay que comprar" placeholder="Agregar a la lista…" value={draft} maxLength={120} list="ps-history"
          onChange={(event) => setDraft(event.target.value)} />
        <button type="submit" className="ph-plus" aria-label="Agregar a la lista" disabled={!draft.trim()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <datalist id="ps-history">{(list?.history_names ?? []).slice(0, 40).map((name) => <option key={name} value={name} />)}</datalist>
      </form>
      {said ? <p className="ph-said" role="status">{said}</p> : null}

      {items.length ? (
        <section className="ph-card" aria-label="La lista">
          <ul className="pk-rows">
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className="pk-row ps-item" aria-label={`Tachar ${item.name}`} onClick={() => checkOff(item)}>
                  <i className="pk-box" aria-hidden="true" />
                  <span><b>{item.name}</b>{itemLine(item) ? <small>{itemLine(item)}</small> : null}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : list ? (
        <section className="ph-card ph-calm"><b>La lista está vacía</b><span>Lo que agreguen acá o en la pared aparece en esta lista.</span></section>
      ) : null}

      {dinner ? (
        <>
          <h2 className="ph-h2">Cenas de la semana</h2>
          <section className="ph-card" aria-label="Cenas de la semana">
            {dinner.days.map((d) => editing === d.day ? (
              <form key={d.day} className="ps-din ps-din-edit" onSubmit={(event) => saveDish(event, d.day)}>
                <b>{dinnerDayWord(d.day, dinner.today)}</b>
                <div className="ph-add">
                  <input aria-label={`La cena de ${dinnerDayWord(d.day, dinner.today)}`} placeholder="¿Qué comemos?" value={dish} maxLength={120} autoFocus
                    onChange={(event) => setDish(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setEditing(null); }} />
                  <button type="submit" className="ph-plus" aria-label="Guardar la cena">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </button>
                </div>
              </form>
            ) : (
              <button key={d.day} type="button" className="ps-din" onClick={() => { setDish(d.dish ?? ''); setEditing(d.day); }}
                aria-label={d.dish ? `Cambiar la cena de ${dinnerDayWord(d.day, dinner.today)}: ${d.dish}` : `Elegir la cena de ${dinnerDayWord(d.day, dinner.today)}`}>
                <b>{dinnerDayWord(d.day, dinner.today)}</b>
                <span className={d.dish ? '' : 'ps-empty'}>{d.dish ?? 'Sin decidir · tocá para elegir'}</span>
              </button>
            ))}
          </section>
        </>
      ) : null}
    </main>
  );
}
