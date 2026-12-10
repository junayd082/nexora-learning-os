'use client';

import { useState } from 'react';

type Engine = 'agentforce' | 'claude';
type Msg = { role: 'user' | 'assistant'; content: string; engine?: Engine; ms?: number; error?: boolean };

const ENGINES: { id: Engine; label: string }[] = [
  { id: 'agentforce', label: 'Agentforce' },
  { id: 'claude', label: 'Claude' },
];

export default function AssistantChat() {
  const [engine, setEngine] = useState<Engine>('agentforce');
  const [threads, setThreads] = useState<Record<Engine, Msg[]>>({ agentforce: [], claude: [] });
  const [session, setSession] = useState<{ id: string; next: number } | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const msgs = threads[engine];

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    setText('');
    setBusy(true);
    const history = msgs.filter((m) => !m.error).map(({ role, content }) => ({ role, content }));
    setThreads((t) => ({ ...t, [engine]: [...t[engine], { role: 'user', content: message }] }));
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, message, history, sessionId: session?.id, sequenceId: session?.next }),
      });
      const data = await res.json();
      if (engine === 'agentforce' && data.sessionId) setSession({ id: data.sessionId, next: data.nextSequenceId });
      const reply: Msg = res.ok
        ? { role: 'assistant', content: data.reply || '(no reply)', engine, ms: data.ms }
        : { role: 'assistant', content: data.error || 'Something went wrong.', engine, ms: data.ms, error: true };
      setThreads((t) => ({ ...t, [engine]: [...t[engine], reply] }));
    } catch {
      setThreads((t) => ({ ...t, [engine]: [...t[engine], { role: 'assistant', content: 'Network error. Try again.', engine, error: true }] }));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setThreads((t) => ({ ...t, [engine]: [] }));
    if (engine === 'agentforce') setSession(null);
  }

  return (
    <div className="card p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Engine">
          {ENGINES.map((e) => (
            <button key={e.id} type="button" role="tab" aria-selected={engine === e.id}
              className={engine === e.id ? 'btn-primary btn-sm' : 'btn btn-sm'} onClick={() => setEngine(e.id)}>
              {e.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-ghost btn-sm" onClick={reset}>New conversation</button>
      </div>

      <div className="min-h-[240px] space-y-3" aria-live="polite">
        {msgs.length === 0 && (
          <p className="text-sm text-muted">Try: “Make a weekly attendance sheet for 3rd period. Students: Ava, Ben, Carlos”</p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-md bg-line/40 p-3' : 'max-w-[95%] rounded-md border border-line p-3'}>
            <pre className={`whitespace-pre-wrap font-sans text-sm ${m.error ? 'text-red-600' : ''}`}>{m.content}</pre>
            {m.role === 'assistant' && m.ms != null && (
              <div className="mt-1 text-2xs text-faint">{m.engine} · {(m.ms / 1000).toFixed(1)} s</div>
            )}
          </div>
        ))}
        {busy && <p className="text-sm text-muted">Thinking…</p>}
      </div>

      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea className="textarea min-h-[64px] flex-1" value={text} maxLength={4000}
          placeholder="Ask the assistant…" aria-label="Message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
