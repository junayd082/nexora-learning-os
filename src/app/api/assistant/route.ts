/**
 * POST /api/assistant — Teacher Assistant (pilot).
 * Body: { engine: 'agentforce' | 'claude', message: string, sessionId?: string, sequenceId?: number, history?: Turn[] }
 * Off unless ASSISTANT_ENABLED=1, and only for signed-in educators. Student data never leaves NEXORA
 * except the names a teacher types into a request.
 */
import { NextResponse } from 'next/server';
import { getViewer } from '@/lib/data';
import { configFromEnv, createAgentforceClient } from '@/lib/assistant/agentforce';
import { askClaude, claudeEnabled, type Turn } from '@/lib/assistant/claude';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_MESSAGE = 4000;
let agentforce: ReturnType<typeof createAgentforceClient> | null = null;

function getAgentforce() {
  if (agentforce) return agentforce;
  const cfg = configFromEnv();
  if (!cfg) return null;
  agentforce = createAgentforceClient(cfg);
  return agentforce;
}

export async function POST(req: Request) {
  if (process.env.ASSISTANT_ENABLED !== '1') return NextResponse.json({ error: 'The assistant is not enabled.' }, { status: 404 });
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!viewer.isEducator) return NextResponse.json({ error: 'The assistant is for teachers only.' }, { status: 403 });

  let body: { engine?: string; message?: unknown; sessionId?: unknown; sequenceId?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : '';
  if (!message) return NextResponse.json({ error: 'Type a message.' }, { status: 400 });
  const engine = body.engine === 'claude' ? 'claude' : 'agentforce';
  const started = Date.now();

  try {
    if (engine === 'claude') {
      if (!claudeEnabled()) return NextResponse.json({ error: 'Claude is not configured.' }, { status: 503 });
      const history = (Array.isArray(body.history) ? body.history : [])
        .filter((t): t is Turn => !!t && typeof t === 'object' && ['user', 'assistant'].includes((t as Turn).role) && typeof (t as Turn).content === 'string')
        .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_MESSAGE) }));
      const reply = await askClaude(history, message);
      return NextResponse.json({ engine, reply, ms: Date.now() - started });
    }

    const af = getAgentforce();
    if (!af) return NextResponse.json({ error: 'Agentforce is not configured.' }, { status: 503 });
    let sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : '';
    let sequenceId = Number.isInteger(body.sequenceId) && (body.sequenceId as number) > 0 ? (body.sequenceId as number) : 1;
    if (!sessionId) {
      sessionId = (await af.startSession()).sessionId;
      sequenceId = 1;
    }
    const reply = await af.sendMessage(sessionId, sequenceId, message);
    return NextResponse.json({ engine, reply, sessionId, nextSequenceId: sequenceId + 1, ms: Date.now() - started });
  } catch (e) {
    console.error('[assistant]', engine, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'The assistant could not answer right now. Try again.', engine, ms: Date.now() - started }, { status: 502 });
  }
}
