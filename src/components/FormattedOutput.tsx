import type { ReactNode } from 'react';

function renderCode(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((segment, i) => {
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${i}`}
          className="break-all rounded bg-[var(--cc-surface-alt)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--cc-accent)]"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    return segment;
  });
}

function renderInline(line: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*)/g);
  return tokens.flatMap((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`b-${idx}`} className="font-semibold text-[var(--cc-text)]">
          {renderCode(part.slice(2, -2), `b-${idx}`)}
        </strong>
      );
    }
    return renderCode(part, `t-${idx}`);
  });
}

/**
 * Safely renders structured plain-text / lightweight markdown final answers
 * without dangerouslySetInnerHTML or external markdown dependencies.
 */
export function FormattedOutput({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];

  const flushList = (key: string) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={key} className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--cc-text)]">
          {listItems}
        </ul>,
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`ul-${idx}`);
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ')) {
      flushList(`ul-${idx}`);
      const content = line.replace(/^#{2,3}\s+/, '');
      blocks.push(
        <h3 key={`h-${idx}`} className="pt-2 text-sm font-semibold text-[var(--cc-accent)] first:pt-0">
          {renderInline(content)}
        </h3>,
      );
      return;
    }

    if (line.startsWith('* ') || line.startsWith('- ')) {
      listItems.push(
        <li key={`li-${idx}`} className="break-words">
          {renderInline(line.slice(2))}
        </li>,
      );
      return;
    }

    flushList(`ul-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="break-words text-sm leading-relaxed text-[var(--cc-text)]">
        {renderInline(line)}
      </p>,
    );
  });

  flushList('ul-end');

  return <div className="space-y-2.5">{blocks}</div>;
}
