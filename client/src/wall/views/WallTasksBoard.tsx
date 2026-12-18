/**
 * FAMILY's tasks board on the wall (mockup var/mockup-familia-eldia-2026-12-18.html, approved 2026-12-18): one row per
 * child, her face, count, progress and coins on the left, then the day's parts side by side (morning, afternoon,
 * evening, and "any time" when she has some), every task in its own part, done or not, so nothing moves when she ticks
 * it. The part that is now sits on white and says "ahora". A child with everything done reads "¡Listo por hoy!".
 *
 * The wall never scrolls (ISC-2): each part shows the rows its card has room for, the rest counted under it, and her
 * face opens the whole list. Rows are 64 px, the wall's touch size, though a row itself is no control: ticking needs
 * her PIN, which her face asks for.
 */
import type { TasksBoard } from '../../api.ts';
import { TASK_PART_LABEL, taskKey, type TaskPerson } from '../../tasks-client.ts';
import { TaskPersonMark, TaskPictureMark } from '../../screens/TaskMarks.tsx';
import { useWallPerson } from '../people/faces.tsx';
import './wall-tasks-board.css';

type BoardPerson = TasksBoard['lists'][number];
type BoardItem = BoardPerson['items'][number];
type Part = BoardItem['part'];

const PART_ORDER: readonly Part[] = ['morning', 'afternoon', 'evening', 'anytime'];
const SHORT_PART: Record<Part, string> = { ...TASK_PART_LABEL, anytime: 'Cuando quieras' };

/** The body under FAMILY's bar is 888 px tall; the cards share it, 16 px apart. */
export const BOARD_HEIGHT = 888 - 88;
export const ROW_PX = 64;
const CARD_CHROME = 12 * 2 + 6 * 2 + 34;

/** How many task rows each part of a card has room for, with `children` cards sharing the board. */
export function rowsPerPart(children: number): number {
  const n = Math.max(1, children);
  const card = (BOARD_HEIGHT - 16 * (n - 1)) / n;
  return Math.max(1, Math.floor((card - CARD_CHROME) / ROW_PX));
}

/** A zone task is named "<room> zone" (tasks/index.ts finds it by that word); the wall shows the room and a tag. */
export function zoneName(name: string): { name: string; zone: boolean } {
  const match = /^(.*\S)\s+zone$/i.exec(name);
  return match ? { name: match[1], zone: true } : { name, zone: false };
}

function Row({ item }: { item: BoardItem }) {
  const shown = zoneName(item.name);
  return (
    <li className={`twb-row${item.done ? ' is-done' : ''}`} data-done={item.done}>
      <span className="twb-box" aria-label={item.done ? 'hecha' : 'por hacer'}>
        {item.done ? <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7" /></svg> : null}
      </span>
      <TaskPictureMark picture={item.picture} name={item.name} size={40} />
      <span className="twb-name">{shown.name}</span>
      {shown.zone ? <em className="twb-tag">zona</em> : null}
      {item.flame ? <em className="twb-tag twb-flame" aria-label="hábito, racha viva">racha</em> : null}
      {item.your_turn ? <em className="twb-tag">te toca</em> : null}
    </li>
  );
}

function Kid({ person, current, rows, onFace }: { person: BoardPerson; current: Part; rows: number; onFace: (person: TaskPerson) => void }) {
  const color = useWallPerson(person.id)?.color;
  const total = person.items.length;
  const done = person.items.filter((item) => item.done).length;
  const left = total - done;
  const parts = PART_ORDER.map((part) => ({ part, items: person.items.filter((item) => item.part === part) })).filter((group) => group.items.length);
  const hidden = parts.reduce((sum, group) => sum + Math.max(0, group.items.length - rows), 0);
  const koin = person.koin?.balance;
  return (
    <article className="twb-kid" data-person-color={color} data-wall-kid={person.id}>
      <button type="button" className="twb-who" aria-label={`Abrir la lista de ${person.name} con un PIN`} onClick={() => onFace(person)}>
        <TaskPersonMark id={person.id} name={person.name} size={84} />
        <b className="twb-nm">{person.name}</b>
        <span className="twb-count"><b>{done}</b> de {total}</span>
        <span className="twb-bar" aria-hidden="true"><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></span>
        {hidden ? <span className="twb-more">{hidden === 1 ? '1 más' : `${hidden} más`} · tocá mi cara</span> : null}
        {typeof koin === 'number' ? <span className="twb-coin" aria-label={`${koin} monedas`}><i aria-hidden="true">K</i>{koin}</span> : null}
      </button>
      {total === 0 ? (
        <div className="twb-alldone is-empty"><div><b>Hoy no tenés nada en la lista.</b></div></div>
      ) : left === 0 ? (
        <div className="twb-alldone">
          <span className="twb-bigcheck" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span>
          <div><b>¡Listo por hoy, {person.name}!</b><span>{total === 1 ? 'La única cosa, hecha.' : `Las ${total} cosas hechas.`} Mañana arranca de nuevo.</span></div>
        </div>
      ) : (
        <div className="twb-parts" style={{ gridTemplateColumns: `repeat(${parts.length}, minmax(0, 1fr))` }} aria-label={`Tareas de ${person.name}`}>
          {parts.map((group) => {
            const now = group.part === current;
            const extra = group.items.length - rows;
            return (
              <section key={group.part} className={`twb-part${now ? ' is-now' : ''}`}>
                <h3>{SHORT_PART[group.part]}{now ? <em className="twb-now">ahora</em> : null}</h3>
                <ul>
                  {(extra > 0 ? group.items.slice(0, rows - 1) : group.items).map((item) => <Row key={taskKey(item)} item={item} />)}
                  {extra > 0 ? <li className="twb-row twb-rest">{`y ${extra + 1} más`}</li> : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function WallTasksBoard({ board, onFace, onParent }: { board: TasksBoard; onFace: (person: TaskPerson) => void; onParent: (person: TaskPerson) => void }) {
  const rows = rowsPerPart(board.lists.length);
  return (
    <section className="tasks-board twb" aria-label="Tablero de tareas" data-wall-fit="">
      <div className="twb-kids" style={{ gridTemplateRows: `repeat(${Math.max(1, board.lists.length)}, minmax(0, 1fr))` }}>
        {board.lists.map((person) => <Kid key={person.id} person={person} current={board.current_part} rows={rows} onFace={onFace} />)}
        {board.lists.length ? null : <p className="tasks-sub">Hoy no hay listas de tareas.</p>}
      </div>
      <footer className="twb-foot">
        <p>Tocá tu cara y después tu PIN para marcar tu lista.</p>
        <span className="twb-key">
          <span><span className="twb-box" aria-hidden="true" />por hacer</span>
          <span><span className="twb-box is-on" aria-hidden="true" />hecha</span>
          <span><em className="twb-tag">zona</em>la parte de la casa que te toca</span>
        </span>
        <div className="twb-parents">
          <span>Mamá o papá</span>
          {[{ id: 'mum', name: 'Mamá', glyph: 'M' }, { id: 'dad', name: 'Papá', glyph: 'D' }].map((person) => (
            <button key={person.id} type="button" className="twb-parent" aria-label={`Abrir con el PIN de ${person.name}`} onClick={() => onParent(person)}>
              <span aria-hidden="true">{person.name[0]}</span>
            </button>
          ))}
        </div>
      </footer>
    </section>
  );
}
