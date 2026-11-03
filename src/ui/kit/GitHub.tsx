import { useState } from 'preact/hooks';
import { login, NEW_TOKEN_URL, saveLogin, type GitHubLogin } from '../../kernel/share/gist';
import { changed } from './settings';

// This browser's GitHub login: the token sharing, notes and the move model need (kernel/share/gist.ts).

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Asks for a GitHub token, checks it and keeps it in this browser. */
export function TokenForm({ why, onLogin }: { why: string; onLogin(l: GitHubLogin): void }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const l = await login(token.trim());
      saveLogin(l);
      onLogin(l);
      changed();
    } catch (x) {
      setErr(errText(x));
    }
    setBusy(false);
  };
  return (
    <form class="share-login" onSubmit={(e) => void submit(e)}>
      <p class="hint">
        {why} needs a GitHub token that may write gists. <a class="linkbtn" href={NEW_TOKEN_URL} target="_blank" rel="noopener">Make one on GitHub</a>:
        it's filled in already (gists only, for a year), so just generate it and paste it here. It stays in this browser and is only sent to GitHub.
      </p>
      <div class="share-row">
        <input class="mono share-input" type="password" autocomplete="off" spellcheck={false} placeholder="github_pat_…" value={token} onInput={(e) => setToken((e.currentTarget as HTMLInputElement).value)} aria-label="GitHub token" />
        <button class="btn" type="submit" disabled={busy || !token.trim()}>{busy ? 'Checking…' : 'Log in'}</button>
      </div>
      {err && <p class="hint share-err" role="alert">{err}</p>}
    </form>
  );
}

export function Who({ l, onLogout }: { l: GitHubLogin; onLogout(): void }) {
  return (
    <span class="mono dim share-who">
      GitHub: {l.login} · <button class="linkbtn" onClick={() => { saveLogin(null); onLogout(); changed(); }}>log out</button>
    </span>
  );
}

