/**
 * POST /api/nova — Nova's AI fallback for questions her rules can't answer.
 * Off unless NOVA_AI_ENABLED=1. Signed-in users only. The class brief is read on the server
 * (with the user's own permissions), never trusted from the browser. Safety messages are
 * answered by Nova's fixed rules and are never sent to an AI service.
 * Each question is its own short Agentforce session: no conversation history is kept anywhere.
 */
import { NextResponse } from 'next/server';
import { getViewer } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { configFromEnv, createAgentforceClient } from '@/lib/assistant/agentforce';
import { novaPrompt } from '@/lib/assistant/nova';
import { SAFETY, type Brief } from '@/components/companion/brain';

export const runtime = 'nodejs';
export const maxDuration = 60;

let client: ReturnType<typeof createAgentforceClient> | null = null;
function nova() {
  if (client) return client;
  const cfg = configFromEnv({ ...process.env, SF_AGENT_DEVELOPER_NAME: process.env.SF_NOVA_AGENT_DEVELOPER_NAME || 'Nova_Student_Assistant' });
  if (!cfg) return null;
  client = createAgentforceClient(cfg);
  return client;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s?]/g, ' ').replace(/\s+/g, ' ').trim();

export async function POST(req: Request) {
  if (process.env.NOVA_AI_ENABLED !== '1') return NextResponse.json({ error: 'off' }, { status: 404 });
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });

  let question = '';
  try {
    const body = await req.json();
    question = typeof body?.question === 'string' ? body.question.trim().slice(0, 600) : '';
  } catch { /* fall through */ }
  if (!question) return NextResponse.json({ error: 'Ask a question.' }, { status: 400 });
  if (SAFETY.test(norm(question))) return NextResponse.json({ safety: true });

  const af = nova();
  if (!af) return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const supabase = await createClient();
  const { data } = await supabase.rpc('nova_brief');
  const brief = (data ?? null) as Brief | null;

  const started = Date.now();
  let sessionId = '';
  try {
    sessionId = (await af.startSession()).sessionId;
    const reply = await af.sendMessage(sessionId, 1, novaPrompt(brief, question));
    return NextResponse.json({ reply: reply || null, ms: Date.now() - started });
  } catch (e) {
    console.error('[nova-ai]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable', ms: Date.now() - started }, { status: 502 });
  } finally {
    if (sessionId) af.endSession(sessionId).catch(() => {});
  }
}
