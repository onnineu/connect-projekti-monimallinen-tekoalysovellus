import { Check, Copy } from 'lucide-react';
import { memo, useRef, type ComponentProps } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useCopy } from '../lib/useCopy.ts';

function CodeBlock({ children }: ComponentProps<'pre'>) {
  const block = useRef<HTMLPreElement>(null);
  const { copied, copy } = useCopy();
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-canvas">
      <div className="flex justify-end border-b border-line px-1.5 py-1">
        <button
          type="button"
          onClick={() => copy(block.current?.innerText ?? '')}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-soft hover:bg-raised hover:text-ink"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Kopioitu' : 'Kopioi koodi'}
        </button>
      </div>
      <pre ref={block} tabIndex={0}>
        {children}
      </pre>
    </div>
  );
}

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  // Vastaus ei saa ladata kuvia ulkoa ilman käyttäjän lupaa: kuva näytetään linkkinä.
  img: ({ src, alt }) => (
    <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noopener noreferrer">
      {alt || 'Avaa kuva'}
    </a>
  ),
  pre: CodeBlock,
  table: ({ children }) => (
    <div className="overflow-x-auto" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};

/** react-markdown ei suorita HTML:ää, joten mallin vastaus ei voi tuoda sivulle omaa koodia. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="answer">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
