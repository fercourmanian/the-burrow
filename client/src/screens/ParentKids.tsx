/**
 * The parents' Chicos page (app de padres, paso 3; approved mockup
 * var/mockup-padres-2026-12-18.html). One card per child: their ring, their
 * coins and what is left in the part of the day that is now. A parent can
 * mark a task for a child (the server writes the parent in by_person), give
 * coins by hand, open the child's week, and answer the shop's asks.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { api, type FamilyPerson, type Person, type TasksFamilyPayload } from '../api.ts';
import { TASK_PART_LABEL } from '../tasks-client.ts';
import { TaskPictureMark } from './TaskMarks.tsx';
import { randomKoinKey } from '../wall/koin/koin-wall.ts';
import { readKoinFamily, sendAnswer, sendHand, type KoinFamily } from './wall-settings/koin/koin-client.ts';
import { answerWords, parentDateLine } from './ParentHome.tsx';
import '../wall/people/people.css';
import './parent.css';

type Props = { me: Person; go: (href: string) => void };
type Kid = TasksFamilyPayload['lists'][number];
type Part = TasksFamilyPayload['current_part'];
export type KidRow = { key: string; id: string; name: string; picture: string; part: Part; done: boolean; markable: boolean };
export type KidRows = { title: string; rows: KidRow[]; more: number };

export const KID_ROWS_MOST = 4;
const PART_NOW: Record<Part, string> = { morning: 'Mañana · ahora', afternoon: 'Tarde · ahora', evening: 'Noche · ahora', anytime: 'Hoy' };
const PART_SHORT: Record<Part, string> = { ...TASK_PART_LABEL, anytime: 'Cuando quieras' };
export const HAND_AMOUNTS = [1, 2, 5, 10] as const;

/** What a child's card lists: the part that is now (left to do first), else everything still open. */
export function kidRows(kid: Kid, now: Part): KidRows {
  const rows: KidRow[] = [];
  const seen = new Set<string>();
  const inNow = (part: Part) => part === now || part === 'anytime';
  for (const task of [...kid.habits, ...kid.zones]) {
    const provided = 'href' in task && !!task.href;
    for (const { part, state } of task.parts) {
      if (!inNow(part)) continue;
      seen.add(`${task.id}:${part}`);
      rows.push({ key: `${task.id}:${part}`, id: task.id, name: task.name.replace(/ zone$/i, ''), picture: task.picture, part, done: state === 'done', markable: !provided && state !== 'done' });
    }
  }
  for (const item of kid.open) {
    if (!inNow(item.part) || seen.has(`${item.id}:${item.part}`)) continue;
    rows.push({ key: `${item.id}:${item.part}`, id: item.id, name: item.name, picture: item.picture, part: item.part, done: false, markable: true });
  }
  let title = PART_NOW[now];
  let list = rows;
  if (!rows.some((row) => !row.done) && kid.open.length) {
    title = 'Pendientes';
    list = kid.open.map((item) => ({ key: `${item.id}:${item.part}`, id: item.id, name: item.name, picture: item.picture, part: item.part, done: false, markable: true }));
  }
  list = [...list.filter((row) => !row.done), ...list.filter((row) => row.done)];
  return { title, rows: list.slice(0, KID_ROWS_MOST), more: Math.max(0, list.length - KID_ROWS_MOST) };
}

/** "Tarde · gana 2 monedas", or only the part when the task pays nothing. */
export function markDetail(part: Part, pays: number | null | undefined): string {
  const when = PART_SHORT[part];
  if (!pays) return when;
  return `${when} · gana ${pays} ${pays === 1 ? 'moneda' : 'monedas'}`;
}

function Ring({ letter, done, total, color }: { letter: string; done: number; total: number; color?: string }) {
  const r = 25, c = 2 * Math.PI * r, part = total > 0 ? done / total : 0;
  return (
    <span className="pk-ring" data-person-color={color ?? 'charcoal'} aria-hidden="true">
      <svg viewBox="0 0 56 56" width="56" height="56">
        <circle className="pk-ring-track" cx="28" cy="28" r={r} />
        {part > 0 ? <circle className="pk-ring-done" cx="28" cy="28" r={r} strokeDasharray={`${c * part} ${c}`} transform="rotate(-90 28 28)" /> : null}
      </svg>
      <b>{letter}</b>
    </span>
  );
}

type Sheet =
  | { kind: 'mark'; kid: Kid; row: KidRow }
  | { kind: 'hand'; kid: Kid };

export function ParentKids({ me, go }: Props) {
  const [now] = useState(() => new Date());
  const [family, setFamily] = useState<TasksFamilyPayload | null>(null);
  const [koin, setKoin] = useState<KoinFamily | null>(null);
  const [people, setPeople] = useState<FamilyPerson[]>([]);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState<number>(2);
  const [reason, setReason] = useState('');

  function load() {
    api.tasksRequest<TasksFamilyPayload>('/family').then((f) => { setFamily(f); setProblem(''); })
      .catch(() => setProblem('No se pudieron abrir las listas de los chicos.'));
    readKoinFamily().then(setKoin).catch(() => setKoin(null));
    api.people().then(setPeople).catch(() => setPeople([]));
  }
  useEffect(load, []);
  useEffect(() => {
    if (!sheet) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setSheet(null); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [sheet]);

  const members = new Set(people.filter((p) => p.role === 'member').map((p) => p.id));
  const kids = (family?.lists ?? []).filter((list) => !people.length || members.has(list.id));
  const asks = koin?.asks.waiting ?? [];
  const purse = (id: string) => koin?.people.find((p) => p.id === id);
  const pays = (id: string) => koin?.tasks.find((t) => t.id === id)?.pays ?? null;
  const shopPicture = (name: string) => koin?.shop.find((item) => item.name === name)?.picture;

  async function markDone(kid: Kid, row: KidRow) {
    setBusy(true);
    try {
      await api.tasksRequest('/marks', 'POST', { task_id: row.id, user_id: kid.id, part: row.part, done: true });
      setSaid(`Listo: marcaste "${row.name}" por ${kid.name}.`);
      setSheet(null);
    } catch (error) {
      setSaid(error instanceof Error && error.message ? `No se pudo marcar: ${error.message}` : 'No se pudo marcar. Probá de nuevo.');
    }
    setBusy(false);
    load();
  }

  async function giveCoins(event: FormEvent, kid: Kid) {
    event.preventDefault();
    const why = reason.trim();
    if (!why) return;
    setBusy(true);
    try {
      const reply = await sendHand({ user_id: kid.id, amount, reason: why, request_key: randomKoinKey('hand') });
      setSaid(reply.state === 'cannot_afford' ? `${kid.name} no tiene tantas monedas.` : `Listo: ${kid.name} tiene ${reply.balance} monedas.`);
      setSheet(null);
      setReason('');
    } catch {
      setSaid('No se pudieron dar las monedas. Probá de nuevo.');
    }
    setBusy(false);
    load();
  }

  async function answer(index: number, yes: boolean) {
    const ask = asks[index];
    if (!ask) return;
    try {
      setSaid(answerWords(await sendAnswer(ask.seq, yes), ask, yes));
    } catch {
      setSaid('No se pudo responder. Probá de nuevo.');
    }
    load();
  }

  return (
    <main className="ph pk" aria-labelledby="pk-title">
      <div className="pk-page" inert={!!sheet}>
        <header className="pk-head">
          <p className="ph-kick">{parentDateLine(now)}</p>
          <h1 id="pk-title">Chicos</h1>
        </header>
        {said ? <p className="ph-said" role="status">{said}</p> : null}
        {problem ? <p className="ph-said" role="alert">{problem}</p> : null}
        {family && !kids.length ? <section className="ph-card ph-calm"><b>Todavía no hay chicos</b><span>Agregalos en Más · La familia.</span></section> : null}

        {kids.map((kid) => {
          const person = people.find((p) => p.id === kid.id);
          const wallet = purse(kid.id);
          const list = kidRows(kid, family!.current_part);
          const finished = kid.total > 0 && kid.done === kid.total;
          return (
            <section key={kid.id} className="ph-card pk-kid" aria-label={kid.name}>
              <div className="pk-kh">
                <Ring letter={kid.name.charAt(0).toLocaleUpperCase('es')} done={kid.done} total={kid.total} color={person?.color} />
                <div className="pk-who">
                  <h2>{kid.name}</h2>
                  <span>{kid.total ? `${kid.done} de ${kid.total} hoy` : 'Nada para hoy'}</span>
                </div>
                {wallet?.earns ? (
                  <p className="pk-coins" aria-label={`${wallet.balance} monedas`}>
                    <img src="/wall/kit/koin-small.svg" alt="" width="24" height="24" />
                    <b>{wallet.balance}</b>
                  </p>
                ) : null}
              </div>
              {finished ? <p className="pk-part">Terminó todo por hoy</p> : list.rows.length ? (
                <>
                  <p className="pk-part">{list.title}</p>
                  <ul className="pk-rows">
                    {list.rows.map((row) => (
                      <li key={row.key}>
                        <button type="button" className={`pk-row${row.done ? ' is-done' : ''}`} disabled={!row.markable}
                          aria-label={row.done ? `${row.name}, hecha` : row.markable ? `Marcar ${row.name} por ${kid.name}` : row.name}
                          onClick={() => setSheet({ kind: 'mark', kid, row })}>
                          <i className="pk-box" aria-hidden="true">{row.done ? <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : null}</i>
                          <TaskPictureMark picture={row.picture} name={row.name} size={30} />
                          <span>{row.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {list.more ? <p className="pk-more">y {list.more} más</p> : null}
                </>
              ) : null}
              <div className="ph-row2">
                {wallet?.earns ? <button type="button" className="ph-pill ph-dark" onClick={() => { setAmount(2); setReason(''); setSheet({ kind: 'hand', kid }); }}>Dar monedas</button> : null}
                <button type="button" className="ph-pill" onClick={() => go(`/tasks/keeper?user=${encodeURIComponent(kid.id)}`)}>Ver la semana</button>
              </div>
            </section>
          );
        })}

        <h2 className="ph-h2">Pedidos de la tienda {asks.length ? <em>{asks.length}</em> : null}</h2>
        {asks.length ? (
          <section className="ph-card pk-shop-list">
            {asks.map((ask, index) => {
              const picture = shopPicture(ask.item_name);
              return (
                <div key={ask.seq} className="pk-shop">
                  {picture ? <img src={`/wall/kit/shop/${picture}.svg`} alt="" width="34" height="34" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
                  <div><b>{ask.item_name}</b><span>{ask.name} · {ask.price} monedas · tiene {ask.balance}</span></div>
                  <div className="pk-shop-do">
                    <button type="button" className="ph-pill ph-sm ph-dark" onClick={() => answer(index, true)}>Aprobar</button>
                    <button type="button" className="ph-pill ph-sm" onClick={() => answer(index, false)}>Ahora no</button>
                  </div>
                </div>
              );
            })}
          </section>
        ) : (
          <section className="ph-card ph-calm"><b>Ningún pedido</b><span>Cuando pidan algo de la tienda, aparece acá.</span></section>
        )}
        <a className="pk-edit" href="/tasks/family" onClick={(event) => { event.preventDefault(); go('/tasks/family'); }}>Cambiar las listas de tareas</a>
      </div>

      {sheet ? createPortal(
        <div className="pk-veil" onClick={(event) => { if (event.target === event.currentTarget) setSheet(null); }}>
          <section className="pk-sheet" role="dialog" aria-modal="true" aria-labelledby="pk-sheet-title">
            <span className="pk-grab" aria-hidden="true" />
            {sheet.kind === 'mark' ? (
              <>
                <p className="ph-kick" id="pk-sheet-title">Marcar por {sheet.kid.name}</p>
                <div className="pk-st">
                  <TaskPictureMark picture={sheet.row.picture} name={sheet.row.name} size={44} />
                  <div><b>{sheet.row.name}</b><span>{markDetail(sheet.row.part, pays(sheet.row.id))}</span></div>
                </div>
                <p className="ph-hint">Queda anotado que lo marcó {me.name}.</p>
                <button type="button" className="ph-pill ph-dark pk-wide" disabled={busy} onClick={() => markDone(sheet.kid, sheet.row)}>Marcar como hecha</button>
                <button type="button" className="ph-pill pk-wide pk-ghost" onClick={() => setSheet(null)}>Cancelar</button>
              </>
            ) : (
              <form onSubmit={(event) => giveCoins(event, sheet.kid)}>
                <p className="ph-kick" id="pk-sheet-title">Dar monedas a {sheet.kid.name}</p>
                <div className="pk-amounts" role="group" aria-label="Cuántas monedas">
                  {HAND_AMOUNTS.map((n) => (
                    <button key={n} type="button" className="pk-amount" aria-pressed={amount === n} onClick={() => setAmount(n)}>{n}</button>
                  ))}
                </div>
                <input className="pk-why" aria-label="Por qué" placeholder="¿Por qué? Ej.: ayudó a poner la mesa" maxLength={140}
                  value={reason} onChange={(event) => setReason(event.target.value)} />
                <button type="submit" className="ph-pill ph-dark pk-wide" disabled={busy || !reason.trim()}>Dar {amount} {amount === 1 ? 'moneda' : 'monedas'}</button>
                <button type="button" className="ph-pill pk-wide pk-ghost" onClick={() => setSheet(null)}>Cancelar</button>
              </form>
            )}
          </section>
        </div>,
        document.body,
      ) : null}
    </main>
  );
}
