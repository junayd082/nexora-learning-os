# Nova AI (student pilot) — OFF until approved

Nova keeps answering from her own rules first. Only a question the rules can't answer goes to the
**Nova Student Assistant** agent (Agentforce, headless Agent API), and only when `NOVA_AI_ENABLED=1`.

## What is and isn't sent
| Sent to Salesforce | Never sent |
|---|---|
| The question, with emails, phone numbers and links removed | Student name, email, user id, grades, attendance |
| Class names, today's item titles, due titles and dates, the pinned teacher update (from `nova_brief`, read on the server with the student's own permissions) | Safety messages (see below) |

Each question is its own short agent session, ended right after the reply; no chat history is kept.

## Safety is decided by rules, not AI
`SAFETY` in `src/components/companion/brain.ts` catches "not safe", self-harm, abuse and bullying
phrases (English and Spanish) **before** anything else, in the browser and again on the server. Nova
answers with a fixed caring message: tell a trusted adult or the counselor, 911 if in danger, 988, and
Childhelp 1-800-422-4453. Reason: in testing, the Agentforce platform's own content filter answered
"I don't feel safe at home" with "Sorry, I can't assist with that", which a student must never see.

## Agent (Salesforce)
Service agent `Nova_Student_Assistant`: Agent Router → Class Help (logistics only, from the class
info), Tutor (hints and practice examples, never answers to graded work), Career Coach, Student
Safety (backup), General FAQ (greetings and "what can you do"), Off Topic, Ambiguous Question.
Retail template subagents (orders, deliveries, customer verification, escalation) were removed.

## Turn on (only after district / CTE director approval)
Vercel → Environment Variables: `NOVA_AI_ENABLED=1` plus the same `SF_MY_DOMAIN_URL`,
`SF_CLIENT_ID`, `SF_CLIENT_SECRET` used by the teacher assistant. Optional
`SF_NOVA_AGENT_DEVELOPER_NAME` (default `Nova_Student_Assistant`). Start with Preview, one class.

## Limits
Free Developer Edition: ~150 AI answers per hour across the org. Fine for a one-class pilot; a
district rollout needs a production Salesforce org.

## Tests
`tests/nova.test.mjs`: safety phrases caught (and ordinary CAD questions not), PII redaction, class
context contains no student name, prompt format.
