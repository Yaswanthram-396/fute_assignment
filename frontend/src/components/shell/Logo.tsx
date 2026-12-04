import { Building2 } from 'lucide-react'

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`flex size-8 items-center justify-center rounded-lg ${inverted ? 'bg-white/15 text-white' : 'bg-brand text-white'}`}>
        <Building2 className="size-[18px]" aria-hidden />
      </div>
      <div className="leading-tight">
        <div className={`text-sm font-semibold ${inverted ? 'text-white' : 'text-ink'}`}>Project Change Desk</div>
        <div className={`text-[11px] ${inverted ? 'text-white/70' : 'text-muted'}`}>Real-estate change management</div>
      </div>
    </div>
  )
}
