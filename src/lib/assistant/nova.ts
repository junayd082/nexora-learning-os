/**
 * Helpers for Nova's AI fallback (students). Pure functions, unit-tested.
 * Nova's own rules answer first; only questions they can't answer reach the AI, and only
 * after personal details are stripped. No student name, id or email is ever sent.
 */
import type { Brief } from '@/components/companion/brain';

const MAX_QUESTION = 600;

/** Removes things a student shouldn't share with an AI service (emails, phone numbers, long digit runs, links). */
export function redactPII(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email removed]')
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/(\+?\d[\d\s().-]{7,}\d)/g, '[number removed]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUESTION);
}

/** A compact, identity-free description of the student's classes for the agent's Class Help subagent. */
export function briefToContext(brief: Brief | null, now = new Date()): string {
  if (!brief || !brief.classes?.length) return 'No class information available.';
  const day = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : ` (due ${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/Chicago' })})`;
  };
  const lines = brief.classes.slice(0, 8).map((c) => {
    const today = c.items.slice(0, 8).map((i) => `${i.tag ? i.tag.replace('_', ' ') + ' - ' : ''}${i.title}`).join('; ') || 'nothing posted';
    const due = c.due.filter((i) => i.status !== 'returned').slice(0, 8).map((i) => `${i.title}${day(i.due_at)}`).join('; ') || 'nothing due';
    const missed = c.missed.slice(0, 6).map((i) => i.title).join('; ') || 'none';
    const update = c.update?.body ? ` Teacher update: ${c.update.body.slice(0, 200)}.` : '';
    return `Class: ${c.name}${c.section ? ` (${c.section})` : ''}. Today: ${today}. Due: ${due}. Missed last class: ${missed}.${update}`;
  });
  return `Date: ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/Chicago' })}. ${lines.join(' ')}`;
}

/** The single message NEXORA sends to the Nova agent. */
export function novaPrompt(brief: Brief | null, question: string, now = new Date()): string {
  return `[Class info from NEXORA] ${briefToContext(brief, now)}\nStudent asks: ${redactPII(question)}`;
}
