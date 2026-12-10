# Teacher Assistant (pilot)

A teacher-only assistant at `/assistant` with two interchangeable engines, so they can be compared on the same questions:

| Engine | Where the agent lives | How NEXORA reaches it |
|---|---|---|
| **Agentforce** | Salesforce org, agent `NEXORA_Teacher_Assistant` (router + subagents: General FAQ, Roster Sheets, Off Topic, Ambiguous Question) | Agent API, headless: client-credentials token → agent id looked up by developer name → session → messages |
| **Claude** | Anthropic API, rules in `src/lib/assistant/claude.ts` mirroring the agent's instructions | `@anthropic-ai/sdk`, conversation history sent by the page |

## Safety
- Off unless `ASSISTANT_ENABLED=1`. Signed-in educators only (`viewer.isEducator`); students get 403.
- No database writes. Nothing is stored; the only student data sent is first names a teacher types into a request.
- Salesforce secret is server-only (`SF_CLIENT_SECRET`, never `NEXT_PUBLIC_`).

## Configure (Vercel → Settings → Environment Variables, Preview first)
`ASSISTANT_ENABLED=1`, `SF_MY_DOMAIN_URL`, `SF_CLIENT_ID`, `SF_CLIENT_SECRET`, optional `SF_AGENT_DEVELOPER_NAME`, plus the existing `ANTHROPIC_API_KEY` for the Claude engine.

## Salesforce setup (done once)
1. Agent activated in Agentforce Builder.
2. External Client App **NEXORA Agent API**: OAuth scopes `api`, `refresh_token offline_access`, `chatbot_api`, `sfap_api`; Client Credentials Flow on; JWT-based access tokens for named users; Run As = org admin user.

## Tests
`tests/assistant.test.mjs` runs the whole Agent API flow against a fake Salesforce (token, lookup, session, message, 401 refresh, end session).
