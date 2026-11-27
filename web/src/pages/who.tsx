// Small pieces several pages share: names for ids (from the graph), the mark for whoever did something, and the
// "couldn't load" card. Kept apart from the Activity page so the first screen doesn't carry that whole page.
import { useMemo } from 'react';
import { CircleAlert, Shield } from 'lucide-react';
import { useApi } from '../lib/api';
import { PROVIDER_NAMES } from '../lib/words';
import { Button, Card, IconCircle } from '../ui';
import { BrandLogo } from '../brand/BrandLogo';

// --- names for ids, from the graph ---------------------------------------------------------------------
export interface Names { name: (id?: string | null) => string | undefined; href: (id?: string | null) => string | undefined; project: (id?: string | null) => string | undefined }
export function useNames(): Names {
  const g = useApi<any>('/api/graph', { live: false });
  return useMemo(() => {
    const map = new Map<string, { name: string; href: string }>();
    for (const p of g.data?.projects ?? []) {
      map.set(p.id, { name: p.name, href: `/projects/${p.id}` });
      for (const e of p.environments ?? []) for (const s of e.services ?? []) map.set(s.id, { name: s.name, href: `/projects/${p.id}/services/${s.id}` });
    }
    for (const s of g.data?.servers ?? []) map.set(s.id, { name: s.name, href: `/servers/${s.id}` });
    return { name: (id) => (id ? map.get(id)?.name : undefined), href: (id) => (id ? map.get(id)?.href : undefined), project: (id) => (id ? map.get(id)?.name : undefined) };
  }, [g.data]);
}

// the logo for whoever did something: an AI app's own logo, Warden's shield, or a person's initial
const BY_NAME = new Map(Object.entries(PROVIDER_NAMES).map(([id, n]) => [n, id]));
export function WhoMark({ who, size = 36 }: { who: string; size?: number }) {
  const brand = BY_NAME.get(who);
  if (brand) return <span className="grid shrink-0 place-items-center rounded-full bg-raised" style={{ width: size, height: size }}><BrandLogo id={brand} size={size * 0.48} /></span>;
  if (who === 'Warden') return <IconCircle size={size} tone="dark"><Shield size={size * 0.44} /></IconCircle>;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-lime font-semibold text-lime-ink" style={{ width: size, height: size, fontSize: size * 0.38 }}>{who.charAt(0).toUpperCase()}</span>;
}

export function LoadError({ what, reload }: { what: string; reload: () => void }) {
  return (
    <Card className="flex flex-wrap items-center gap-4 p-5">
      <IconCircle tone="bad"><CircleAlert size={20} /></IconCircle>
      <p className="min-w-0 grow basis-[220px] text-[14px]">Couldn’t load {what}. <span className="text-muted">Is Unit7 still running?</span></p>
      <Button variant="soft" onClick={reload}>Try again</Button>
    </Card>
  );
}
