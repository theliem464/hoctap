import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

const PALETTES = [
  'from-cobalt to-[#5b8def]',
  'from-coral to-amber',
  'from-sage to-[#45b3a4]',
  'from-plum to-[#9a78e0]',
  'from-[#b4235a] to-[#e26a8d]',
  'from-[#8a6a12] to-[#d8b04a]',
  'from-[#1f7a3d] to-[#5fbf7f]',
  'from-[#334155] to-[#64748b]',
];

const SIZES = {
  xs: 'h-6 w-6 text-[9px]',
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
};

function paletteFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTES[hash % PALETTES.length]!;
}

export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-bold text-white shadow-sm ring-2 ring-card',
        paletteFor(name),
        SIZES[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
