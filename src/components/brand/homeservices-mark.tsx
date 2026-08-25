import { Gauge } from 'lucide-react';

export function HomeservicesMark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-extrabold tracking-[-0.02em]">
      <span
        className="grid size-8 place-items-center rounded-[9px] bg-[#6257d9] text-white shadow-sm"
        aria-hidden="true"
      >
        <Gauge className="size-[18px]" strokeWidth={2.5} />
      </span>
      <span className={dark ? 'text-white' : 'text-foreground'}>JobPilot</span>
    </span>
  );
}
