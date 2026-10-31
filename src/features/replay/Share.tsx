import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceData } from '../../kernel/model/types';
import {
  addNote, deleteNote, deleteShare, gistPage, listShares, NEW_TOKEN_URL, login, saveLogin, savedLogin, shareLink, shareRace, slimReplay, SHARE_VERSION,
  type GistRef, type GitHubLogin, type MyShare, type Note,
} from '../../kernel/share/gist';
import { Modal } from '../../ui/kit/Dialog';
import * as fmt from '../../ui/kit/format';
import { savedCorrections } from './corrections';
import { raceName, type RaceSource } from './load';

// Sharing a race as a link, and notes on it: both through GitHub gists (kernel/share/gist.ts).


const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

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
      GitHub: {l.login} · <button class="linkbtn" onClick={() => { saveLogin(null); onLogout(); }}>log out</button>
    </span>
  );
}

/** A link with Copy: the button turns into "Copied…" for a moment. */
function LinkBox({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      // A pop on every copy, not just the first.
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        btn.current?.animate([
          { transform: 'scale(.92)', boxShadow: '0 0 0 0 rgba(184,242,58,.6)' },
          { transform: 'scale(1.06)', offset: .5 },
          { transform: 'scale(1)', boxShadow: '0 0 0 8px rgba(184,242,58,0)' },
        ], { duration: 350, easing: 'ease-out' });
      }
      timer.current = window.setTimeout(() => setCopied(null), 2000);
    } catch { setCopied(false); }
  };
  useEffect(() => { void copy(); return () => clearTimeout(timer.current); }, [link]);
  return (
    <>
      <div class="share-row">
        <input class="mono share-input" readOnly value={link} onFocus={(e) => (e.currentTarget as HTMLInputElement).select()} aria-label="Share link" />
        <button ref={btn} class={'btn copy-btn' + (copied ? ' copied' : '')} onClick={() => void copy()}>
          {copied ? <><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={3} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>Copied…</> : 'Copy'}
        </button>
      </div>
      <p class="mono dim" role="status">{copied === false ? 'Copying was blocked: select the link and copy it.' : ''}<span class="sr-only">{copied ? 'Copied.' : ''}</span></p>
    </>
  );
}

/** What a share window shares: a race or a scouting report. */
export interface ShareWhat {
  /** "race", "scouting report". */
  noun: string;
  /** What goes along, for the hints: ", with your power corrections". */
  extra: string;
  /** The page the link opens. */
  page: 'replay' | 'fixture' | 'team';
  /** The gist it was opened from, if it was shared. */
  from: GistRef | null;
  share(l: GitHubLogin): Promise<GistRef>;
}

/** Shares a race or scouting report in a public gist (a new version of it, if this browser shared it before) and shows the link. */
export function ShareWindow({ what: w, onShared, onClose }: { what: ShareWhat; onShared(g: GistRef): void; onClose(): void }) {
  const [me, setMe] = useState(savedLogin);
  const [gist, setGist] = useState<GistRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const from = w.from;
  const link = (g: GistRef) => shareLink(g, location.href, w.page);

  const share = async (l: GitHubLogin) => {
    setBusy(true);
    setErr('');
    try {
      const g = await w.share(l);
      setGist(g);
      onShared(g);
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  };

  return (
    <Modal title={`Share this ${w.noun}`} onClose={onClose} class="share-panel">
      {from && !gist && (
        <>
          <p class="hint">This {w.noun} was shared by <b>{from.owner}</b>. Its link:</p>
          <LinkBox link={link(from)} />
        </>
      )}
      {gist ? (
        <>
          <p class="hint">
            Shared on GitHub{w.extra}. Anyone with the link can open it, no login needed; notes need a GitHub token.
            {' '}<a class="linkbtn" href={gistPage(gist)} target="_blank" rel="noopener">The gist</a>
          </p>
          <LinkBox link={link(gist)} />
        </>
      ) : me ? (
        <>
          <p class="hint">
            {from ? `Or share your own copy${w.extra}: a fork of it on your GitHub account.` : `The ${w.noun} goes into a public gist on your GitHub account${w.extra}. Sharing it again later updates the same link.`}
          </p>
          <button class="btn primary" onClick={() => void share(me)} disabled={busy}>{busy ? 'Uploading…' : from ? 'Share my copy' : 'Share'}</button>
        </>
      ) : (
        <TokenForm why="Sharing" onLogin={(l) => { setMe(l); void share(l); }} />
      )}
      {err && <p class="hint share-err" role="alert">Could not share: {err}</p>}
      {me && <MyShares me={me} open={gist ?? from} />}
      {me && <Who l={me} onLogout={() => setMe(null)} />}
    </Modal>
  );
}

const PAGE_WORDS: Record<MyShare['page'], string> = { replay: 'race', fixture: 'fixture', team: 'team' };
/** A filter box from this many shares on. */
const FILTER_FROM = 6;

/** Your shares in two columns: scouting reports (fixtures and teams) and races. */
const COLUMNS: [string, MyShare['page'][]][] = [['Fixtures', ['fixture', 'team']], ['Results', ['replay']]];
/** Latest race first; a share whose title has no date by the day it was shared. */
const byEvent = (a: MyShare, b: MyShare) => (b.event ?? b.created.slice(0, 10)).localeCompare(a.event ?? a.created.slice(0, 10)) || b.updated.localeCompare(a.updated);

/** The logged-in user's shares, from any browser: to find an older one, or delete one that's out of date. */
function MyShares({ me, open }: { me: GitHubLogin; open: GistRef | null }) {
  const [shown, setShown] = useState(false);
  const [list, setList] = useState<MyShare[] | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const load = async () => {
    setErr('');
    try { setList(await listShares(me)); } catch (e) { setErr(errText(e)); }
  };
  const toggle = () => { if (!shown && !list) void load(); setShown(!shown); };
  const remove = async (x: MyShare) => {
    setBusy(x.gist.id);
    setErr('');
    try {
      await deleteShare(me, x.gist);
      setList((l) => l?.filter((y) => y.gist.id !== x.gist.id) ?? null);
    } catch (e) {
      setErr(`Could not delete: ${errText(e)}`);
    }
    setBusy(null);
    setAsking(null);
  };
  const copy = async (x: MyShare) => {
    try { await navigator.clipboard.writeText(shareLink(x.gist, location.href, x.page)); setCopied(x.gist.id); setTimeout(() => setCopied(null), 1500); } catch { /* the link is there to open */ }
  };

  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  /** A share; a fixture whose day has gone by is marked raced. */
  const row = (x: MyShare) => {
    const raced = x.page !== 'replay' && !!x.event && x.event < today;
    const here = open?.id === x.gist.id;
    const shared = x.updated.slice(0, 10) !== x.created.slice(0, 10) ? `updated ${fmt.date(x.updated)}` : `shared ${fmt.date(x.created)}`;
    return (
      <li key={x.gist.id} class={'myshare' + (raced ? ' past' : '')}>
        <div class="myshare-main">
          <a class="myshare-title" href={shareLink(x.gist, location.href, x.page)} target={here ? undefined : '_blank'} rel="noopener" title={x.title}>{x.title.replace(/^Scouting /, '') || '(untitled)'}</a>
          <span class="mono dim">{raced ? 'raced · ' : ''}{x.page === 'team' ? 'team · ' : ''}{shared}{x.notes ? ` · ${x.notes} ${x.notes === 1 ? 'note' : 'notes'}` : ''}{here ? ' · open now' : ''}</span>
        </div>
        {asking === x.gist.id ? (
          <span class="myshare-acts">
            <span class="hint">Delete for everyone{x.notes ? `, with its ${x.notes} ${x.notes === 1 ? 'note' : 'notes'}` : ''}?</span>
            <button class="btn danger" onClick={() => void remove(x)} disabled={busy === x.gist.id}>{busy === x.gist.id ? 'Deleting…' : 'Delete'}</button>
            <button class="btn" onClick={() => setAsking(null)}>Keep</button>
          </span>
        ) : (
          <span class="myshare-acts">
            <button class="btn" onClick={() => void copy(x)}>{copied === x.gist.id ? 'Copied' : 'Copy link'}</button>
            <a class="btn" href={gistPage(x.gist)} target="_blank" rel="noopener" title="The gist on GitHub">Gist</a>
            <button class="btn" onClick={() => setAsking(x.gist.id)} aria-label={`Delete ${x.title}`}>Delete</button>
          </span>
        )}
      </li>
    );
  };
  const rows = (list ?? []).filter((x) => words.every((w) => `${x.title} ${PAGE_WORDS[x.page]}`.toLowerCase().includes(w)));

  return (
    <div class={'myshares' + (shown ? ' open' : '')}>
      <button class="linkbtn myshares-toggle" onClick={toggle} aria-expanded={shown}>
        {shown ? '▾' : '▸'} Your shares{list ? ` (${list.length})` : ''}
      </button>
      {shown && (
        <>
          {list === null && !err && <p class="hint">Loading…</p>}
          {list?.length === 0 && <p class="hint">Nothing shared yet.</p>}
          {list && list.length >= FILTER_FROM && (
            <input class="share-input myshares-filter" type="search" placeholder="Find a share: team, route, date…" value={filter} onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)} aria-label="Find a share" />
          )}
          {list && list.length > 0 && (
            <div class="myshares-cols">
              {COLUMNS.map(([name, pages]) => {
                const col = rows.filter((x) => pages.includes(x.page)).sort(byEvent);
                return (
                  <section key={name} class="myshares-col" aria-label={name}>
                    <h3 class="lbl myshares-head">{name} <span class="mono dim">{col.length}</span></h3>
                    <ul class="myshares-list">
                      {col.map((x) => row(x))}
                      {col.length === 0 && <li class="hint">{words.length ? 'No share matches.' : 'None.'}</li>}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
          {err && <p class="hint share-err" role="alert">{err}</p>}
        </>
      )}
    </div>
  );
}

/** Sharing a race: its replay data, the riders' profiles and this browser's power corrections. */
export function raceShare(race: RaceData, source: RaceSource): ShareWhat {
  const title = `${raceName(race)} · ${fmt.date(race.date)}`;
  return {
    noun: 'race', extra: ', with your power corrections', page: 'replay', from: source.gist,
    share: (l) => shareRace(l, { v: SHARE_VERSION, eventId: race.eventId, replay: slimReplay(source.html), profiles: source.profiles, corrections: savedCorrections(race.eventId) }, title, source.gist),
  };
}

/** Notes on a share: the gist's comments; on a race each about a moment and a rider, or the race as a whole. */
export function NotesPanel({ gist, notes, loadErr, t, rider, nameOf, onAdded, onRemoved, onPick, onClose }: {
  gist: GistRef;
  /** null while loading. */
  notes: Note[] | null;
  loadErr: string;
  /** Now in the race, for a note about this moment; null on a scouting report (notes about it as a whole). */
  t: number | null;
  /** The rider followed: a new note is about them. */
  rider: { id: number; name: string } | null;
  nameOf(id: number): string;
  onAdded(n: Note): void;
  onRemoved(id: number): void;
  /** Jump to a note's moment (and rider). */
  onPick(n: Note): void;
  onClose(): void;
}) {
  const [me, setMe] = useState(savedLogin);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [atNow, setAtNow] = useState(true);
  const [busy, setBusy] = useState(false);
  // Opened to write (the N key, or the button): straight into the box.
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); }, [!!me]);

  const add = async (e: Event) => {
    e.preventDefault();
    if (!me || busy || !text.trim()) return;
    setBusy(true);
    setErr('');
    try {
      onAdded(await addNote(gist, me, atNow && t !== null ? { t, rider, text: text.trim() } : { t: null, rider: null, text: text.trim() }));
      onClose();
      return;
    } catch (x) {
      setErr(errText(x));
    }
    setBusy(false);
  };
  const remove = async (n: Note) => {
    if (!me) return;
    try {
      await deleteNote(gist, me, n.id);
      onRemoved(n.id);
    } catch (x) {
      setErr(errText(x));
    }
  };

  // Notes about a moment in race order, then the ones about the whole race.
  const sorted = [...(notes ?? [])].sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity) || a.at.localeCompare(b.at));

  return (
    <Modal title="Notes" onClose={onClose} class="share-panel">
      <p class="hint">
        Notes on this {t === null ? 'report' : 'race'}, kept as comments on <a class="linkbtn" href={gistPage(gist)} target="_blank" rel="noopener">its gist</a>.
        {t !== null && ' They pop up on the map and the timeline; click a time to jump there.'}
      </p>
      {notes === null && !loadErr && <p class="hint">Loading…</p>}
      {loadErr && <p class="hint share-err" role="alert">Could not load the notes: {loadErr}</p>}
      {notes?.length === 0 && <p class="hint">No notes yet.</p>}
      <ul class="notes">
        {sorted.map((n) => (
          <li key={n.id} class="note">
            <div class="note-head">
              {n.avatar && <img src={`${n.avatar}&s=40`} alt="" width={20} height={20} />}
              <b>{n.author}</b>
              {n.t !== null && <button class="linkbtn mono" onClick={() => onPick(n)} title="Jump there">{fmt.clock(n.t)}</button>}
              {n.rider !== null && <span class="note-rider">{nameOf(n.rider)}</span>}
              <span class="mono dim">{fmt.date(n.at)}</span>
              {me?.login === n.author && <button class="linkbtn note-del" onClick={() => void remove(n)}>delete</button>}
            </div>
            <div class="note-text">{n.text}</div>
          </li>
        ))}
      </ul>
      {me ? (
        <form class="note-form" onSubmit={(e) => void add(e)}>
          <textarea ref={box} class="share-input note-input" rows={3} maxLength={4000} placeholder={`${t === null ? 'How to race them, who to watch…' : 'What happened, what to do next time…'} (${MAC ? '⌘↵' : 'Ctrl+Enter'} adds it)`} value={text}
            onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
            // ⌘↵ (Ctrl+Enter elsewhere) adds the note.
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void add(e); }}
            aria-label="Note"
            aria-keyshortcuts="Meta+Enter Control+Enter"
          />
          <div class="share-row">
            {t !== null ? (
              <label class="hint">
                <input type="checkbox" checked={atNow} onChange={() => setAtNow(!atNow)} /> at <span class="mono">{fmt.clock(t)}</span>{rider && <>, on {rider.name}</>}
              </label>
            ) : <span />}
            <button class="btn" type="submit" disabled={busy || !text.trim()} title={`Add note (${MAC ? '⌘↵' : 'Ctrl+Enter'})`}>{busy ? 'Adding…' : 'Add note'}</button>
          </div>
        </form>
      ) : (
        <TokenForm why="Adding notes" onLogin={setMe} />
      )}
      {err && <p class="hint share-err" role="alert">{err}</p>}
      {me && <Who l={me} onLogout={() => setMe(null)} />}
    </Modal>
  );
}
