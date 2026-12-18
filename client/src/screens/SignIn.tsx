import { useState } from 'react';
import { api } from '../api.ts';
import { Masthead } from '../ui.tsx';

const LAST_USERNAME = 'burrow:last-username';

export function SignIn({ onDone }: { onDone: () => void }) {
  const [username, setUsername] = useState(() => localStorage.getItem(LAST_USERNAME) ?? '');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const houseName = useHouseName();

  async function attempt() {
    if (busy) return;
    const normalizedUsername = username.trim().toLowerCase();
    setBusy(true);
    setNote('');
    try {
      await api.signIn(normalizedUsername, password);
      localStorage.setItem(LAST_USERNAME, normalizedUsername);
      onDone();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'eso no funcionó');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="weave" />
      <div className="inner touch">
        <Masthead title={houseName ?? undefined} sub="entrar" />
        <div className="signin">
          <form
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              void attempt();
            }}
          >
            <label className="label" htmlFor="signin-username">Usuario</label>
            <input
              className="field"
              id="signin-username"
              name="username"
              type="text"
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="first.last"
              required
              value={username}
              onChange={(event) => setUsername(event.currentTarget.value)}
            />
            <label className="label" htmlFor="signin-password">Contraseña</label>
            <input
              className="field"
              id="signin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="password"
              required
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
            <button className="cta" type="submit" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar'}
            </button>
          </form>
          <p className="notice" aria-live="polite">{note}</p>
        </div>
      </div>
    </div>
  );
}

/** Where the house's name is kept on this device once someone has signed in on it (App.tsx writes it). */
export const LAST_HOUSE_NAME = 'burrow:house-name';

/**
 * The house's own name for the sign-in page. Signed out, the page asks the
 * network nothing before the form is sent (test/signin-ui.test.ts), and the
 * server tells no one anything: the name is the one this device kept the last
 * time someone signed in on it. A device that never has keeps the wordmark.
 */
function useHouseName(): string | null {
  // Read once, on the first render; the tab's title follows the same name.
  const [name] = useState<string | null>(() => {
    try {
      const kept = localStorage.getItem(LAST_HOUSE_NAME)?.trim() || null;
      if (kept) document.title = kept;
      return kept;
    } catch {
      return null;
    }
  });
  return name;
}
