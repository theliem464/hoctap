import {
  Atom,
  Binary,
  BookOpen,
  FlaskConical,
  Globe2,
  Grid3x3,
  Sigma,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  integral: Sigma,
  matrix: Grid3x3,
  atom: Atom,
  binary: Binary,
  book: BookOpen,
  flask: FlaskConical,
  globe: Globe2,
  sigma: Sigma,
};

export function SubjectIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? BookOpen;
  return <Icon className={className} aria-hidden="true" />;
}
