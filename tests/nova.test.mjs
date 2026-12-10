import test from 'node:test';
import assert from 'node:assert/strict';
import { detect } from '../src/components/companion/brain.ts';
import { redactPII, briefToContext, novaPrompt } from '../src/lib/assistant/nova.ts';

test('safety messages are caught by the rules, before any AI', () => {
  for (const s of [
    "honestly i don't feel safe at home right now",
    'I am not safe',
    'i want to hurt myself',
    'thinking about suicide',
    'my dad hits me',
    'im being bullied every day',
    'I wanna die',
    'no me siento segura en casa',
    'quiero morir',
  ]) assert.equal(detect(s), 'safety', s);
});

test('ordinary school questions are not flagged as safety', () => {
  for (const s of [
    'why is this truss unsafe?',
    'what is 1/4 inch = 1 foot as a ratio',
    'how do I hit the hatch command in autocad',
    'what jobs use revit',
    "what's due this week",
  ]) assert.notEqual(detect(s), 'safety', s);
});

test('existing intents still win for their phrases', () => {
  assert.equal(detect('can I go to the bathroom'), 'hall_pass');
  assert.equal(detect("what's due"), 'due');
});

test('redactPII strips emails, phone numbers and links', () => {
  const out = redactPII('email me at kid.one@school.org or 832-555-0199, see https://x.example/a');
  assert.ok(!out.includes('@'));
  assert.ok(!out.includes('555'));
  assert.ok(!out.includes('https'));
});

const BRIEF = {
  name: 'Ava', educator: false, ai: true,
  classes: [{
    id: 'c1', name: 'Architecture Design 1', section: '3rd', teacher: false, today: '2026-12-10',
    items: [{ type: 'material', id: 'm1', kind: 'file', title: 'Floor Plan Symbols Warm-up', tag: 'do_now', due_at: null }],
    due: [{ type: 'assignment', id: 'a1', kind: 'assignment', title: 'Floor Plan 2', tag: 'homework', due_at: '2026-12-12T17:00:00Z', status: null }],
    prev_date: null, missed: [], update: null, ungraded: null,
  }],
};

test('class context has the class work but never the student name', () => {
  const ctx = briefToContext(BRIEF, new Date('2026-12-10T15:00:00Z'));
  assert.match(ctx, /Architecture Design 1/);
  assert.match(ctx, /do now - Floor Plan Symbols Warm-up/);
  assert.match(ctx, /Floor Plan 2 \(due Sat, Dec 12\)/);
  assert.ok(!ctx.includes('Ava'));
});

test('the prompt wraps context and the redacted question', () => {
  const p = novaPrompt(BRIEF, 'whats due? my number is 832 555 0199', new Date('2026-12-10T15:00:00Z'));
  assert.match(p, /^\[Class info from NEXORA\]/);
  assert.match(p, /Student asks: whats due\? my number is \[number removed\]/);
});

test('no brief gives a safe placeholder', () => {
  assert.equal(briefToContext(null), 'No class information available.');
});
