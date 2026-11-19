import { useState } from 'preact/hooks';
import { badToken, login, NEW_TOKEN_URL, saveLogin, TOKENS_URL, type GitHubLogin } from '../../kernel/share/gist';
import { changed } from './settings';

// This browser's GitHub login: the token sharing and notes need (kernel/share/gist.ts).

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** GitHub turned the token down (deleted, ran out, regenerated): ask for a current one in place, keeping what was being done. */
export const turnedDown = badToken;

/**
 * Asks for a GitHub token, checks it and keeps it in this browser. With `stale`, the saved token GitHub
 * turned down: it says so and asks for its replacement, no logging out first.
 */
export function TokenForm({ why, stale, onLogin }: { why: string; stale?: GitHubLogin | null; onLogin(l: GitHubLogin): void }) {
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
      {stale ? (
        <p class="hint share-err" role="alert">
          GitHub no longer accepts the token saved here for <b>{stale.login}</b> on {location.host}: it was deleted, ran out, or was regenerated
          (each address of the site, with or without www, keeps its own). GitHub shows a token only once, so: open{' '}
          <a class="linkbtn" href={TOKENS_URL} target="_blank" rel="noopener">your tokens on GitHub</a>, click "Race Replay", <b>Regenerate token</b>, copy it and paste it here.
          No such token there? <a class="linkbtn" href={NEW_TOKEN_URL} target="_blank" rel="noopener">Make a new one</a>.
        </p>
      ) : (
      <p class="hint">
        {why} needs a GitHub token that may write gists. <a class="linkbtn" href={NEW_TOKEN_URL} target="_blank" rel="noopener">Make one on GitHub</a>:
        it's filled in already (gists only, for a year), so just generate it and paste it here. It stays in this browser and is only sent to GitHub.
      </p>
      )}
      <div class="share-row">
        <input class="mono share-input" type="password" autocomplete="off" spellcheck={false} placeholder="github_pat_…" value={token} onInput={(e) => setToken((e.currentTarget as HTMLInputElement).value)} aria-label="GitHub token" />
        <button class="btn" type="submit" disabled={busy || !token.trim()}>{busy ? 'Checking…' : stale ? 'Use this token' : 'Log in'}</button>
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

