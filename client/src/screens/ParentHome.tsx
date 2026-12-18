/**
 * The parents' Today (2026-12-18, the approved phone mockup var/mockup-padres-2026-12-18.html):
 * a yellow band with the greeting and the weather, tonight's dinner (set or changed right here),
 * four quick doors, "Para vos" (what waits for a parent: a child's shop request, a child who is
 * done for the day) and today's agenda. Every block reads an API that already exists; a block
 * whose answer fails or is refused is simply left out, the page never breaks for one of them.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { api, call, isRefusal, type CalendarDayView, type MapWeather, type Person, type TasksFamilyPayload } from '../api.ts';
import { greeting, homeDateLine } from '../home-plan.ts';
import { currentWeather } from '../wall/weather/sky.ts';
import { readKoinFamily, sendAnswer, type AnswerReply, type KoinAsk } from './wall-settings/koin/koin-client.ts';
import './parent.css';

type Props = { me: Person; go: (href: string) => void };
type DinnerDay = { day: string; dish: string | null };
type DinnerState = { today: string; days: DinnerDay[] };

export const readDinner = () => call<DinnerState>('/api/m/grocery/dinner');
export const sendDinner = (day: string, dish: string) =>
  call<DinnerState>(`/api/m/grocery/dinner/${encodeURIComponent(day)}`, { method: 'PUT', body: JSON.stringify({ dish }) });

const QUICK: { label: string; href: string; picture: string }[] = [
  { label: 'Compras', href: '/grocery', picture: '/wall/kit/task/laundry.svg' },
  { label: 'Evento', href: '/calendar', picture: '/wall/kit/mark/countdown.svg' },
  { label: 'Nota', href: '/owlery', picture: '/wall/kit/mark/note.svg' },
  { label: 'Timer', href: '/casa', picture: '/wall/kit/mark/timer.svg' },
];

/** What waits for a parent, in words: one line per child who asked for a prize, then each child done for the day. */
export function waitingLines(asks: readonly KoinAsk[], family: TasksFamilyPayload | null, letters = 0): WaitingLine[] {
  const lines: WaitingLine[] = asks.map((ask) => ({
    key: `ask-${ask.seq}`,
    title: `${ask.name} pide ${ask.item_name}`,
    detail: `${ask.price} monedas · tiene ${ask.balance}`,
    ask,
  }));
  for (const list of family?.lists ?? []) {
    if (list.total > 0 && list.done === list.total) {
      lines.push({ key: `done-${list.id}`, title: `${list.name} terminó todo`, detail: `${list.done} de ${list.total} hoy` });
    }
  }
  if (letters > 0) {
    lines.push({ key: 'letters', title: letters === 1 ? 'Tenés 1 carta sin leer' : `Tenés ${letters} cartas sin leer`, detail: 'Tocá para abrir las cartas', href: '/owlery' });
  }
  return lines;
}

/** A parent's yes or no to a shop ask, said back in a line. */
export function answerWords(reply: AnswerReply, ask: KoinAsk, yes: boolean): string {
  if (reply.state === 'done') return yes ? `Listo: ${ask.name} tiene ${ask.item_name}.` : `Le devolvimos las monedas a ${ask.name}.`;
  return `${reply.by ?? 'Otro padre'} ya respondió este pedido.`;
}

type WaitingLine = { key: string; title: string; detail: string; ask?: KoinAsk; href?: string };

/** "viernes 18 de diciembre" with only its first letter raised. */
export function parentDateLine(now: Date): string {
  const words = homeDateLine(now).replace(' · ', ' ');
  return words.charAt(0).toLocaleUpperCase('es') + words.slice(1);
}

export function ParentHome({ me, go }: Props) {
  const [now] = useState(() => new Date());
  const [dinner, setDinner] = useState<DinnerState | null>(null);
  const [asks, setAsks] = useState<KoinAsk[]>([]);
  const [family, setFamily] = useState<TasksFamilyPayload | null>(null);
  const [day, setDay] = useState<CalendarDayView | null>(null);
  const [weather, setWeather] = useState<MapWeather | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [said, setSaid] = useState('');
  const [letters, setLetters] = useState(0);

  function load() {
    readDinner().then(setDinner).catch(() => setDinner(null));
    readKoinFamily().then((f) => setAsks(f.asks.waiting)).catch(() => setAsks([]));
    api.tasksRequest<TasksFamilyPayload>('/family').then(setFamily).catch(() => setFamily(null));
    api.calendarToday().then(setDay).catch((error) => { if (isRefusal(error)) setDay(null); });
    api.home().then((h) => setLetters(h.widgets.owlery?.sealed ?? 0)).catch(() => setLetters(0));
    api.mapState().then((s) => setWeather(s.weather)).catch(() => setWeather(undefined));
  }
  useEffect(load, []);

  const tonight = dinner?.days.find((d) => d.day === dinner.today)?.dish ?? null;
  const sky = currentWeather(weather, now);
  const high = weather?.forecast?.[0]?.high;
  const lines = waitingLines(asks, family, letters);
  const events = day?.events ?? [];

  async function saveDinner(event: FormEvent) {
    event.preventDefault();
    const dish = draft.trim();
    if (!dish || !dinner) return;
    try {
      setDinner(await sendDinner(dinner.today, dish));
      setEditing(false);
      setDraft('');
      setSaid('Listo, ya está en la pared.');
    } catch {
      setSaid('No se pudo guardar la cena. Probá de nuevo.');
    }
  }

  async function answer(ask: KoinAsk, yes: boolean) {
    try {
      const reply = await sendAnswer(ask.seq, yes);
      setSaid(answerWords(reply, ask, yes));
    } catch {
      setSaid('No se pudo responder. Probá de nuevo.');
    }
    load();
  }

  const dinnerForm = (
    <form className="ph-add" onSubmit={saveDinner}>
      <input aria-label="La cena de hoy" placeholder="¿Qué comemos hoy?" value={draft} maxLength={120}
        onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" className="ph-plus" aria-label="Guardar la cena" disabled={!draft.trim()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </form>
  );

  return (
    <main className="ph" aria-labelledby="ph-hello">
      <header className="ph-band">
        <p className="ph-kick">{parentDateLine(now)}</p>
        <h1 id="ph-hello">{greeting(now)}, {me.name}</h1>
        {sky ? (
          <p className="ph-wx">
            <img src={`/wall/kit/wx/${sky.mark}.svg`} alt="" width="26" height="26" />
            {sky.temperature ? <b>{sky.temperature}</b> : null}
            <span>{sky.word}{high !== undefined && high !== null ? ` · máx. ${Math.round(high)}°` : ''}</span>
          </p>
        ) : null}
      </header>

      {dinner ? (
        <section className="ph-card ph-dinner" aria-label="Cena de hoy">
          <p className="ph-lbl">Cena de hoy</p>
          {tonight && !editing ? (
            <>
              <p className="ph-dish">{tonight}</p>
              <button type="button" className="ph-pill ph-sm" onClick={() => { setDraft(tonight); setEditing(true); }}>Cambiar</button>
            </>
          ) : (
            <>
              <p className="ph-dish">{tonight ? 'Cambiar la cena' : 'Todavía no hay cena'}</p>
              <p className="ph-hint">Escribila y aparece en la pared.</p>
              {dinnerForm}
            </>
          )}
        </section>
      ) : null}

      <nav className="ph-quick" aria-label="Atajos">
        {QUICK.map((q) => (
          <a key={q.label} href={q.href} onClick={(event) => { event.preventDefault(); go(q.href); }}>
            <img src={q.picture} alt="" width="30" height="30" />
            <span>{q.label}</span>
          </a>
        ))}
      </nav>

      {said ? <p className="ph-said" role="status">{said}</p> : null}

      <h2 className="ph-h2">Para vos {lines.length ? <em>{lines.length}</em> : null}</h2>
      {lines.length ? lines.map((line) => line.href ? (
        <a key={line.key} className="ph-card ph-ask ph-link" href={line.href} onClick={(event) => { event.preventDefault(); go(line.href!); }}>
          <b>{line.title}</b>
          <span>{line.detail}</span>
        </a>
      ) : (
        <section key={line.key} className="ph-card ph-ask">
          <b>{line.title}</b>
          <span>{line.detail}</span>
          {line.ask ? (
            <div className="ph-row2">
              <button type="button" className="ph-pill ph-dark" onClick={() => answer(line.ask!, true)}>Aprobar</button>
              <button type="button" className="ph-pill" onClick={() => answer(line.ask!, false)}>Ahora no</button>
            </div>
          ) : null}
        </section>
      )) : (
        <section className="ph-card ph-calm"><b>Nada esperando</b><span>Cuando un chico pida algo de la tienda, aparece acá.</span></section>
      )}

      <h2 className="ph-h2">Hoy en la agenda</h2>
      {events.length ? (
        <section className="ph-card ph-list">
          {events.map((event) => (
            <p key={event.id} className="ph-ev">
              <b>{event.all_day ? 'Todo el día' : event.start_label}</b>
              <span>{event.title}</span>
            </p>
          ))}
        </section>
      ) : (
        <section className="ph-card ph-calm"><b>Día libre</b><span>No hay nada en el calendario.</span></section>
      )}
    </main>
  );
}
