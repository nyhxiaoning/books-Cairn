import type { ChatMessage } from './types';
import { escapeXml } from './xml';

export interface ContextInput {
  readonly book: { readonly title: string; readonly author?: string; readonly chapterCount: number };
  readonly summary?: string;
  readonly messages: readonly ChatMessage[];
}

export function buildContext(input: ContextInput): string {
  const conversation = input.messages.map((message) => {
    const attrs = message.role === 'tool'
      ? ` name="${escapeXml(message.name)}" result_id="${escapeXml(message.resultId)}"` : '';
    return `<message role="${message.role}"${attrs}>${escapeXml(message.text)}</message>`;
  }).join('');
  return `<reading_context><current_book title="${escapeXml(input.book.title)}"${input.book.author ? ` author="${escapeXml(input.book.author)}"` : ''} chapter_count="${input.book.chapterCount}"/><prior_summary>${escapeXml(input.summary ?? '')}</prior_summary><conversation>${conversation}</conversation></reading_context>`;
}

export function completeTurnBoundary(messages: readonly ChatMessage[], target: number): number {
  if (messages.length === 0 || messages[messages.length - 1]?.role !== 'assistant') return 0;
  const start = Math.max(0, Math.min(target, messages.length - 1));
  for (let idx = start; idx < messages.length; idx += 1) {
    if (messages[idx]?.role === 'user') return idx;
  }
  return 0;
}

export function retainedMessages(messages: readonly ChatMessage[], recentCount: number): readonly ChatMessage[] {
  const boundary = completeTurnBoundary(messages, messages.length - recentCount);
  return messages.slice(boundary);
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
