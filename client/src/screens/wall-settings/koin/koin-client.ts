/**
 * Burrow Koin on the parents' phone pages (run ISA wall-kit F9;
 * approved mockup beats-9-parents.html): the server's answers, typed here, and
 * the words the pages say. Lane G's file. Every call is to a route that answers
 * only a parent signed in on a phone (server/modules/tasks/koin-routes.ts).
 */
import { call } from '../../../api.ts';
import { houseTimeZone } from '../../../wall/home/header.ts';
import { randomKoinKey } from '../../../wall/koin/koin-wall.ts';
import { LOCALE } from '../../../../../shared/locale.ts';

export type KoinEntryKind = 'earn' | 'take_back' | 'give' | 'take' | 'hold' | 'refund' | 'spend';
export type KoinEntry = { seq: number; kind: KoinEntryKind; amount: number; at: string; day: string | null; task_name: string | null; reason: string | null };
export type KoinGirl = { id: string; name: string; glyph: string; earns: boolean; balance: number; history: KoinEntry[] };
export type KoinTask = { id: string; name: string; picture: string; who: string[]; mode: 'each' | 'turns'; parts: string[]; pays: number | null; needs_setting: boolean };
export type KoinItem = { id: string; name: string; picture: string; price: number };
export type KoinOutcome = 'yes' | 'no' | 'released';
export type KoinAsk = { seq: number; user_id: string; name: string; item_name: string; price: number; at: string; balance: number };
export type KoinAnswered = { seq: number; user_id: string; name: string; item_name: string; price: number; outcome: KoinOutcome; by: string | null; at: string };
export type KoinFamily = { people: KoinGirl[]; tasks: KoinTask[]; shop: KoinItem[]; asks: { waiting: KoinAsk[]; answered_today: KoinAnswered[] } };
export type AnswerReply = { state: 'done'; outcome: KoinOutcome; user_id: string } | { state: 'already'; outcome: KoinOutcome; by: string | null; user_id: string };
export type HandAnswer = { state: 'done' | 'already'; seq: number; balance: number } | { state: 'cannot_afford'; balance: number };

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
export const readKoinFamily = () => call<KoinFamily>('/api/m/tasks/koin/family');
export const sendPay = (task: string, koin: number) => call<{ id: string; pays: number | null }>(`/api/m/tasks/koin/pay/${encodeURIComponent(task)}`, json('PUT', { koin }));
export const sendEarns = (user: string, earns: boolean) => call<{ id: string; earns: boolean }>(`/api/m/tasks/koin/people/${encodeURIComponent(user)}`, json('PUT', { earns }));
export const sendHand = (body: { user_id: string; amount: number; reason: string; request_key: string }) => call<HandAnswer>('/api/m/tasks/koin/hand', json('POST', body));
export const sendNewItem = (item: Omit<KoinItem, 'id'>) => call<KoinItem>('/api/m/tasks/koin/items', json('POST', item));
export const sendItem = (id: string, item: Partial<Omit<KoinItem, 'id'>>) => call<KoinItem>(`/api/m/tasks/koin/items/${encodeURIComponent(id)}`, json('PATCH', item));
export const sendTakeOut = (id: string) => call<{ ok: true }>(`/api/m/tasks/koin/items/${encodeURIComponent(id)}/archive`, { method: 'POST' });
/** A parent's yes or no to one request: one tap, nothing else sent. */
export const sendAnswer = (seq: number, yes: boolean) => call<AnswerReply>(`/api/m/tasks/koin/requests/${seq}/${yes ? 'yes' : 'no'}`, { method: 'POST' });

/** What a parent's tap says back (ISC-140): done, or who answered first and how. */
export function answerReplyWords(reply: AnswerReply, item: string, girl: string): string {
  if (reply.state === 'done') return reply.outcome === 'yes' ? `Listo: ${girl} tiene ${item}.` : `Le devolvimos las monedas a ${girl}.`;
  if (reply.outcome === 'released') return `A ${girl} ya le habían devuelto las monedas de ${item} cuando se desmarcó una tarea.`;
  return `${reply.by ?? 'Otro padre'} ya ${reply.outcome === 'yes' ? 'lo aprobó' : 'lo rechazó'}.`;
}

/** An answered request in a line: "Yes, Sam, 3:50 PM" or "Sent back by Alex". */
export function answeredWords(a: KoinAnswered): string {
  const at = new Date(a.at).toLocaleTimeString(LOCALE, { timeZone: houseTimeZone(), hourCycle: 'h23', hour: 'numeric', minute: '2-digit' });
  if (a.outcome === 'yes') return `Aprobado por ${a.by ?? 'un padre'}, ${at}`;
  if (a.outcome === 'no') return `Rechazado por ${a.by ?? 'un padre'}, ${at}`;
  return `Devuelto al desmarcar una tarea, ${at}`;
}

/** A price a parent types: a whole number from 1 to the shop's most. */
export function priceCheck(raw: string): { ok: true; price: number } | { ok: false; why: string } {
  const price = Number(raw);
  return /^[0-9]{1,5}$/.test(raw.trim()) && Number.isInteger(price) && price >= 1 && price <= 10000 ? { ok: true, price } : { ok: false, why: 'Un precio entero, de 1 a 10000.' };
}

/** The most one tick pays, and the most one hand entry gives or takes (the server's limits). */
export const KOIN_MOST_PAY = 500;
export const KOIN_MOST_BY_HAND = 1000;

/** Her balance in words. A debt is said as a debt, whole: never hidden, never rounded (ISC-88). */
export function koinWords(balance: number): string {
  return balance < 0 ? `debe ${-balance}` : `${balance} ${balance === 1 ? 'moneda' : 'monedas'}`;
}

/** What a task pays, in words. */
export function payWords(task: Pick<KoinTask, 'pays' | 'needs_setting'>): string {
  if (task.needs_setting) return 'No es un número entero: ponelo de nuevo';
  return task.pays === null ? 'No paga nada' : `Paga ${task.pays} ${task.pays === 1 ? 'moneda' : 'monedas'}`;
}

/** The next pay one tap of More or Less makes, held to 0 to 500. */
export function stepPay(pays: number | null, by: 1 | -1): number {
  return Math.min(KOIN_MOST_PAY, Math.max(0, (pays ?? 0) + by));
}

/** The girl's tasks: hers alone, hers among others, or hers to take in turns. */
export function tasksOf(family: KoinFamily, girl: string): KoinTask[] {
  return family.tasks.filter((task) => task.who.includes(girl));
}

/** What a parent's hand entry says before it is sent, or why it cannot be sent. */
export function handCheck(girl: KoinGirl, give: boolean, amount: number, reason: string): { ok: true; label: string; after: number } | { ok: false; why: string } {
  if (!Number.isInteger(amount) || amount < 1 || amount > KOIN_MOST_BY_HAND) return { ok: false, why: `Elegí un número entero de 1 a ${KOIN_MOST_BY_HAND}.` };
  if (!reason.trim()) return { ok: false, why: 'Decí por qué. El motivo se lee en la pared.' };
  if (reason.trim().length > 140) return { ok: false, why: 'El motivo tiene que tener menos de 140 letras.' };
  if (give && !girl.earns) return { ok: false, why: `${girl.name} no está ganando monedas. Activá sus monedas primero.` };
  if (!give && amount > girl.balance) return { ok: false, why: girl.balance > 0 ? `${girl.name} tiene ${girl.balance}. No se puede quedar en negativo.` : `${girl.name} no tiene monedas para sacar.` };
  return { ok: true, label: give ? `Darle ${amount} a ${girl.name}` : `Sacarle ${amount} a ${girl.name}`, after: girl.balance + (give ? amount : -amount) };
}

/** One history line, in words a parent reads. */
export function entryWords(entry: KoinEntry): string {
  const n = Math.abs(entry.amount);
  switch (entry.kind) {
    case 'earn': return `+${n} por ${entry.task_name ?? 'una tarea'}`;
    case 'take_back': return `-${n}, ${entry.task_name ?? 'una tarea'} desmarcada o devuelta`;
    case 'give': return `+${n} a mano: ${entry.reason ?? ''}`;
    case 'take': return `-${n} a mano: ${entry.reason ?? ''}`;
    case 'hold': return `-${n} apartadas para un pedido`;
    case 'refund': return `+${n} devueltas de un pedido`;
    case 'spend': return 'Un pedido aprobado';
  }
}

/**
 * What a page says when a send failed. Only an answer from the house refusing it (a status in
 * the 400s, which the house sends before it writes anything) is a definite no. A lost answer, an
 * answer that could not be read, or a fault in the house may have come after the write, so the
 * page says it is not sure, never that it was not saved, and how to try again safely.
 */
export function sendFailureWords(error: unknown, retry: string): string {
  const status = (error as { status?: unknown } | null)?.status;
  if (error instanceof Error && typeof status === 'number' && status >= 400 && status < 500) return `${error.message} No se guardó.`;
  return `La casa no respondió bien, así que no sabemos si se guardó. ${retry}`;
}

/** A fresh key for one hand entry; the page keeps it across retries until the server answers. */
export const newRequestKey = () => randomKoinKey('hand');
