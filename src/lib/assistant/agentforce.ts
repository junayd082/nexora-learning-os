/**
 * Agentforce Agent API client (headless).
 *
 * NEXORA's server talks to the "NEXORA Teacher Assistant" agent in Salesforce:
 *   1. client-credentials token from the org's My Domain
 *   2. agent id looked up by developer name (so a rebuilt agent never breaks NEXORA)
 *   3. start a session, send messages with an increasing sequenceId, end the session
 *
 * Server-only: the client secret never reaches the browser. No external deps, and
 * `fetch` is injectable so the whole flow is unit-tested without Salesforce.
 */

export type AgentforceConfig = {
  myDomain: string; // e.g. https://acme.my.salesforce.com (no trailing slash)
  clientId: string;
  clientSecret: string;
  agentDeveloperName: string; // e.g. NEXORA_Teacher_Assistant
  apiBase?: string; // default https://api.salesforce.com
  apiVersion?: string; // default v65.0
};

type FetchLike = typeof fetch;

export class AgentforceError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export function configFromEnv(env: Record<string, string | undefined> = process.env): AgentforceConfig | null {
  const myDomain = env.SF_MY_DOMAIN_URL?.replace(/\/+$/, '');
  const clientId = env.SF_CLIENT_ID;
  const clientSecret = env.SF_CLIENT_SECRET;
  if (!myDomain || !clientId || !clientSecret) return null;
  return {
    myDomain,
    clientId,
    clientSecret,
    agentDeveloperName: env.SF_AGENT_DEVELOPER_NAME || 'NEXORA_Teacher_Assistant',
  };
}

export function createAgentforceClient(cfg: AgentforceConfig, fetchImpl: FetchLike = fetch) {
  const apiBase = (cfg.apiBase ?? 'https://api.salesforce.com').replace(/\/+$/, '');
  const apiVersion = cfg.apiVersion ?? 'v65.0';
  let token: { value: string; instanceUrl: string; expires: number } | null = null;
  let agentId: string | null = null;

  async function json(res: Response, what: string) {
    const text = await res.text();
    if (!res.ok) throw new AgentforceError(`${what} failed (${res.status}): ${text.slice(0, 300)}`, res.status);
    return text ? JSON.parse(text) : {};
  }

  async function getToken(force = false) {
    if (!force && token && token.expires > Date.now()) return token;
    const res = await fetchImpl(`${cfg.myDomain}/services/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: cfg.clientId, client_secret: cfg.clientSecret }),
    });
    const body = await json(res, 'Token request');
    if (!body.access_token) throw new AgentforceError('Token response had no access_token');
    // Salesforce doesn't always return expires_in for this flow; refresh well inside the default session timeout.
    token = { value: body.access_token, instanceUrl: (body.instance_url || cfg.myDomain).replace(/\/+$/, ''), expires: Date.now() + 25 * 60_000 };
    return token;
  }

  /** Calls `fn` with a token; on a 401 it fetches a fresh token once and retries. */
  async function withToken<T>(fn: (t: NonNullable<typeof token>) => Promise<T>): Promise<T> {
    try {
      return await fn(await getToken());
    } catch (e) {
      if (e instanceof AgentforceError && e.status === 401) return fn(await getToken(true));
      throw e;
    }
  }

  async function getAgentId() {
    if (agentId) return agentId;
    const name = cfg.agentDeveloperName.replace(/'/g, '');
    const q = encodeURIComponent(`SELECT Id FROM BotDefinition WHERE DeveloperName = '${name}' LIMIT 1`);
    const body = await withToken(async (t) =>
      json(await fetchImpl(`${t.instanceUrl}/services/data/${apiVersion}/query?q=${q}`, { headers: { Authorization: `Bearer ${t.value}` } }), 'Agent lookup'));
    const id = body.records?.[0]?.Id;
    if (!id) throw new AgentforceError(`No agent with developer name ${cfg.agentDeveloperName}. Is it activated?`);
    agentId = id as string;
    return agentId;
  }

  async function startSession(): Promise<{ sessionId: string; greeting: string }> {
    const id = await getAgentId();
    const body = await withToken(async (t) =>
      json(await fetchImpl(`${apiBase}/einstein/ai-agent/v1/agents/${id}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.value}` },
        body: JSON.stringify({
          externalSessionKey: crypto.randomUUID(),
          instanceConfig: { endpoint: cfg.myDomain },
          streamingCapabilities: { chunkTypes: ['Text'] },
          bypassUser: true,
        }),
      }), 'Start session'));
    if (!body.sessionId) throw new AgentforceError('Start session returned no sessionId');
    return { sessionId: body.sessionId, greeting: replyText(body.messages) };
  }

  async function sendMessage(sessionId: string, sequenceId: number, text: string): Promise<string> {
    const body = await withToken(async (t) =>
      json(await fetchImpl(`${apiBase}/einstein/ai-agent/v1/sessions/${encodeURIComponent(sessionId)}/messages`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${t.value}` },
        body: JSON.stringify({ message: { sequenceId, type: 'Text', text } }),
      }), 'Send message'));
    return replyText(body.messages);
  }

  async function endSession(sessionId: string) {
    await withToken(async (t) =>
      json(await fetchImpl(`${apiBase}/einstein/ai-agent/v1/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        headers: { 'x-session-end-reason': 'UserRequest', Authorization: `Bearer ${t.value}` },
      }), 'End session'));
  }

  return { getToken, getAgentId, startSession, sendMessage, endSession };
}

/** Joins the text of the agent's reply messages (Inform/Text), ignoring system entries. */
export function replyText(messages: unknown): string {
  if (!Array.isArray(messages)) return '';
  return messages
    .filter((m) => m && typeof m === 'object' && typeof (m as { message?: unknown }).message === 'string')
    .map((m) => (m as { message: string }).message.trim())
    .filter(Boolean)
    .join('\n\n');
}
