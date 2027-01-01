import type { SuperChatMessage } from './types';

/** Inert Markdown for copy and review. Excludes thinking and tool payloads. */
export function messageSource(message: SuperChatMessage): string {
  return typeof message.text === 'string' && message.text
    ? message.text
    : (message.content
        ?.map((block) => {
          if (block.type === 'code' && block.text) {
            return `\`\`\`${block.language ?? ''}\n${block.text}\n\`\`\``;
          }
          if (block.type === 'text' && block.text) {
            return block.text;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n\n') ?? '');
}
