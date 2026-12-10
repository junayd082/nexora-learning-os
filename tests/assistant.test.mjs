import test from 'node:test';
import assert from 'node:assert/strict';
import { configFromEnv, createAgentforceClient, replyText } from '../src/lib/assistant/agentforce.ts';

const CFG = { myDomain: 'https://acme.my.salesforce.com', clientId: 'id', clientSecret: 'secret', agentDeveloperName: 'NEXORA_Teacher_Assistant' };
const ok = (body) => new Response(JSON.stringify(body), { status: 200 });

function fakeSalesforce({ tokenFailsOnce = false } = {}) {
  const calls = [];
  let tokens = 0;
  let sessionCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body, headers: init.headers });
    const u = String(url);
    if (u.endsWith('/services/oauth2/token')) {
      tokens++;
      return ok({ access_token: `tok${tokens}`, instance_url: 'https://acme.my.salesforce.com' });
    }
    if (u.includes('/query?q=')) return ok({ records: [{ Id: '0XxAGENT' }] });
    if (u.endsWith('/agents/0XxAGENT/sessions')) {
      sessionCalls++;
      if (tokenFailsOnce && sessionCalls === 1) return new Response('expired', { status: 401 });
      return ok({ sessionId: 'S1', messages: [{ type: 'Inform', message: 'Hi teacher' }] });
    }
    if (u.endsWith('/sessions/S1/messages')) return ok({ messages: [{ type: 'Inform', message: 'Here is your sheet' }] });
    if (u.endsWith('/sessions/S1') && init.method === 'DELETE') return ok({ messages: [{ type: 'SessionEnded' }] });
    return new Response('not found', { status: 404 });
  };
  return { fetchImpl, calls, tokenCount: () => tokens };
}

test('configFromEnv requires domain, id and secret, and trims the trailing slash', () => {
  assert.equal(configFromEnv({}), null);
  const cfg = configFromEnv({ SF_MY_DOMAIN_URL: 'https://acme.my.salesforce.com/', SF_CLIENT_ID: 'a', SF_CLIENT_SECRET: 'b' });
  assert.equal(cfg.myDomain, 'https://acme.my.salesforce.com');
  assert.equal(cfg.agentDeveloperName, 'NEXORA_Teacher_Assistant');
});

test('start session: token, agent lookup by developer name, then session with bypassUser', async () => {
  const sf = fakeSalesforce();
  const af = createAgentforceClient(CFG, sf.fetchImpl);
  const { sessionId, greeting } = await af.startSession();
  assert.equal(sessionId, 'S1');
  assert.equal(greeting, 'Hi teacher');
  const query = sf.calls.find((c) => c.url.includes('/query?q='));
  assert.match(decodeURIComponent(query.url), /DeveloperName = 'NEXORA_Teacher_Assistant'/);
  const start = sf.calls.find((c) => c.url.endsWith('/sessions'));
  const body = JSON.parse(start.body);
  assert.equal(body.bypassUser, true);
  assert.equal(body.instanceConfig.endpoint, CFG.myDomain);
});

test('send message uses the sequenceId and returns the reply text', async () => {
  const sf = fakeSalesforce();
  const af = createAgentforceClient(CFG, sf.fetchImpl);
  const reply = await af.sendMessage('S1', 3, 'attendance sheet');
  assert.equal(reply, 'Here is your sheet');
  const send = sf.calls.find((c) => c.url.endsWith('/messages'));
  assert.deepEqual(JSON.parse(send.body), { message: { sequenceId: 3, type: 'Text', text: 'attendance sheet' } });
});

test('token and agent id are cached across calls', async () => {
  const sf = fakeSalesforce();
  const af = createAgentforceClient(CFG, sf.fetchImpl);
  await af.startSession();
  await af.startSession();
  assert.equal(sf.tokenCount(), 1);
  assert.equal(sf.calls.filter((c) => c.url.includes('/query?q=')).length, 1);
});

test('a 401 refreshes the token once and retries', async () => {
  const sf = fakeSalesforce({ tokenFailsOnce: true });
  const af = createAgentforceClient(CFG, sf.fetchImpl);
  const { sessionId } = await af.startSession();
  assert.equal(sessionId, 'S1');
  assert.equal(sf.tokenCount(), 2);
});

test('end session sends the end reason header', async () => {
  const sf = fakeSalesforce();
  const af = createAgentforceClient(CFG, sf.fetchImpl);
  await af.endSession('S1');
  const del = sf.calls.find((c) => c.method === 'DELETE');
  assert.equal(del.headers['x-session-end-reason'], 'UserRequest');
});

test('replyText joins agent messages and ignores entries without text', () => {
  assert.equal(replyText([{ message: 'a' }, { type: 'SessionEnded' }, { message: ' b ' }]), 'a\n\nb');
  assert.equal(replyText(null), '');
});
