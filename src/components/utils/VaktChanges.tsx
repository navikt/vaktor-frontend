import { ReactNode } from 'react'
import { BodyShort, CopyButton, Detail, HStack, VStack } from '@navikt/ds-react'
import { FirstAidKitIcon, LayersIcon, RecycleIcon } from '@navikt/aksel-icons'
import { OverlappingSchedule, Schedules } from '../../types/types'
import { BytteIndex, formatTimestamp, getBytterForVakt, getEffectiveSegments, Interval } from '../../utils/bytter'

type Span = { id: string; start: number; end: number; label: string }

export type ChangeModel = {
    start: number
    end: number
    totalSec: number
    remaining: Interval[]
    remainingSec: number
    bytter: Span[]
    bistand: Span[]
    overlaps: Span[]
    hasChanges: boolean
}

const clip = (s: number, e: number, start: number, end: number): [number, number] | null => {
    const a = Math.max(s, start)
    const b = Math.min(e, end)
    return b > a ? [a, b] : null
}

export const buildChangeModel = (
    vakt: Schedules,
    others: Schedules[],
    overlapping: OverlappingSchedule[],
    groupName: (groupId: string) => string,
    index?: BytteIndex
): ChangeModel => {
    const { start_timestamp: start, end_timestamp: end } = vakt
    const isOrdinary = vakt.type === 'ordinær vakt'
    const bytterSchedules = isOrdinary ? getBytterForVakt(vakt, others, index) : []
    const remaining: Interval[] = end <= start ? [] : isOrdinary ? getEffectiveSegments(vakt, bytterSchedules) : [[start, end] as Interval]

    const toSpan = (s: { id: string; start_timestamp: number; end_timestamp: number }, label: string): Span | null => {
        const c = clip(s.start_timestamp, s.end_timestamp, start, end)
        return c ? { id: s.id, start: c[0], end: c[1], label } : null
    }

    const bytter = bytterSchedules.map((b) => toSpan(b, b.user.name)).filter((s): s is Span => !!s)
    const bistand = (vakt.vakter ?? [])
        .filter((v) => v.type === 'bistand' || v.type === 'bakvakt')
        .map((b) => toSpan(b, b.user.name))
        .filter((s): s is Span => !!s)
    const overlaps = overlapping.map((o) => toSpan(o, groupName(o.group_id))).filter((s): s is Span => !!s)

    return {
        start,
        end,
        totalSec: Math.max(end - start, 0),
        remaining,
        remainingSec: remaining.reduce((sum, [a, b]) => sum + (b - a), 0),
        bytter,
        bistand,
        overlaps,
        hasChanges: bytter.length + bistand.length + overlaps.length > 0,
    }
}

export const formatHours = (sec: number) => `${(Math.round((sec / 3600) * 10) / 10).toLocaleString('no-NO')} t`

const COLORS = {
    remaining: 'var(--ax-bg-success-strong)',
    bytte: 'var(--ax-bg-warning-strong)',
    bistand: 'var(--ax-bg-info-strong)',
    overlap: 'var(--ax-bg-danger-strong)',
}

const pctOf = (m: ChangeModel) => {
    const span = Math.max(m.end - m.start, 1)
    return (ts: number) => ((ts - m.start) / span) * 100
}

export const changeSummary = (m: ChangeModel) =>
    [
        m.bytter.length > 0 && `${m.bytter.length} ${m.bytter.length === 1 ? 'bytte' : 'bytter'}`,
        m.bistand.length > 0 && `${m.bistand.length} bistand`,
        m.overlaps.length > 0 && 'dobbeltvakt',
    ]
        .filter(Boolean)
        .join(' · ')

const Swatch = ({ color }: { color: string }) => (
    <span aria-hidden style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: color }} />
)

export const Fordeling = ({ model }: { model: ChangeModel }) => {
    const pct = pctOf(model)
    const bytteSec = model.bytter.reduce((sum, b) => sum + (b.end - b.start), 0)
    const block = (key: string, s: number, e: number, color: string, top: number, height: number, title: string) => (
        <span
            key={key}
            title={`${title}: ${formatTimestamp(s)} – ${formatTimestamp(e)}`}
            style={{
                position: 'absolute',
                left: `${pct(s)}%`,
                width: `${Math.max(pct(e) - pct(s), 0.5)}%`,
                top,
                height,
                background: color,
                borderRadius: 3,
            }}
        />
    )
    return (
        <VStack gap="space-6">
            <div style={{ position: 'relative', height: 16, borderRadius: 4, background: 'var(--ax-bg-neutral-moderate)', overflow: 'hidden' }}>
                {model.remaining.map(([s, e], i) => block(`r${i}`, s, e, COLORS.remaining, 2, 12, 'Egen vakt'))}
                {model.bytter.map((b) => block(`b${b.id}`, b.start, b.end, COLORS.bytte, 2, 12, `Bytte · ${b.label}`))}
                {model.bistand.map((b) => block(`s${b.id}`, b.start, b.end, COLORS.bistand, 12, 4, `Bistand · ${b.label}`))}
                {model.overlaps.map((o) => block(`o${o.id}`, o.start, o.end, COLORS.overlap, 0, 4, `Overlapp · ${o.label}`))}
            </div>
            <HStack gap="space-12" wrap>
                <HStack gap="space-4" align="center">
                    <Swatch color={COLORS.remaining} />
                    <Detail>{formatHours(model.remainingSec)} egen vakt</Detail>
                </HStack>
                {model.bytter.length > 0 && (
                    <HStack gap="space-4" align="center">
                        <Swatch color={COLORS.bytte} />
                        <Detail>{formatHours(bytteSec)} bytte</Detail>
                    </HStack>
                )}
                {model.bistand.length > 0 && (
                    <HStack gap="space-4" align="center">
                        <Swatch color={COLORS.bistand} />
                        <Detail>Bistand ({model.bistand.length})</Detail>
                    </HStack>
                )}
                {model.overlaps.length > 0 && (
                    <HStack gap="space-4" align="center">
                        <Swatch color={COLORS.overlap} />
                        <Detail>Overlapp ({model.overlaps.length})</Detail>
                    </HStack>
                )}
            </HStack>
        </VStack>
    )
}

const ChangeItem = ({ icon, type, span }: { icon: ReactNode; type: string; span: Span }) => (
    <HStack
        as="li"
        gap="space-8"
        align="start"
        wrap={false}
        style={{ padding: 'var(--ax-space-6) 0', borderTop: '1px solid var(--ax-border-neutral-subtleA)' }}
    >
        <span aria-hidden style={{ display: 'flex', fontSize: 20, flexShrink: 0 }}>
            {icon}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
            <BodyShort size="small">
                {type} · <b>{span.label}</b>
            </BodyShort>
            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                {formatTimestamp(span.start)} – {formatTimestamp(span.end)}
            </Detail>
        </div>
        <BodyShort size="small" weight="semibold" style={{ whiteSpace: 'nowrap' }}>
            {formatHours(span.end - span.start)}
        </BodyShort>
        <CopyButton size="xsmall" copyText={span.id} title={`Kopier ID ${span.id}`} />
    </HStack>
)

export const ChangeList = ({ model }: { model: ChangeModel }) => (
    <VStack as="ul" gap="space-0" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {model.bytter.map((b) => (
            <ChangeItem key={b.id} icon={<RecycleIcon style={{ color: 'var(--ax-text-warning)' }} />} type="Bytte" span={b} />
        ))}
        {model.bistand.map((b) => (
            <ChangeItem key={b.id} icon={<FirstAidKitIcon style={{ color: 'var(--ax-text-info)' }} />} type="Bistand" span={b} />
        ))}
        {model.overlaps.map((o) => (
            <ChangeItem key={o.id} icon={<LayersIcon style={{ color: 'var(--ax-text-danger)' }} />} type="Overlapp" span={o} />
        ))}
    </VStack>
)
