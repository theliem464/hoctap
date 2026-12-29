import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { cn } from '@/lib/cn';

/**
 * Schema sanitize: mặc định GitHub + cho phép class `math-inline` / `math-display`
 * mà remark-math gắn lên thẻ <code>. rehype-sanitize chạy TRƯỚC rehype-katex để
 * HTML/LaTeX độc hại bị loại bỏ trước khi KaTeX render.
 */
const sanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./, 'math-inline', 'math-display']],
  },
};

const remarkPlugins = [remarkGfm, remarkMath];
const rehypePlugins = [
  [rehypeSanitize, sanitizeSchema],
  [rehypeKatex, { strict: false, throwOnError: false, trust: false }],
];

export function Markdown({
  content,
  className,
  compact = false,
}: {
  content: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('prose-vohoc', compact && 'prose-compact', className)}>
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins as never}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
