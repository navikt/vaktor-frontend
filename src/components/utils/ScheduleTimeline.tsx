import { useMemo, useState, ReactNode } from 'react'
import { BodyShort, Detail, Popover } from '@navikt/ds-react'
import { Buildings3Icon, FirstAidKitIcon, RecycleIcon, WaitingRoomIcon } from '@navikt/aksel-icons'
import { Schedules } from '../../types/types'
import { findVaktForBytte, formatTimestamp, getBytterForVakt, getEffectiveSegments, isBytte } from '../../utils/bytter'

type Kind = 'vakt' | 'bistand' | 'bytte'

type Period = {
    key: string
    kind: Kind
    start: number
    end: number
    schedule: Schedules
    details: string[]
    lane: number
}

type Row = { label: string; icon: ReactNode; periods: Period[]; lanes: number }

const assignLanes = (periods: Period[]) => {
    const laneEnds: number[] = []
    periods.forEach((p) => {
        let lane = laneEnds.findIndex((end) => end <= p.start)
        if (lane === -1) lane = laneEnds.length
        laneEnds[lane] = p.end
        p.lane = lane
    })
    return Math.max(1, laneEnds.length)
}

const KIND_STYLE: Record<Kind, { label: string; bg: string; border: string; text: string; icon: ReactNode }> = {
    vakt: {
        label: 'Vakt',
        bg: 'var(--ax-bg-success-moderate)',
        border: 'var(--ax-border-success)',
        text: 'var(--ax-text-success)',
        icon: <WaitingRoomIcon aria-hidden />,
    },
    bistand: {
        label: 'Bistand',
        bg: 'var(--ax-bg-info-moderate)',
        border: 'var(--ax-border-info)',
        text: 'var(--ax-text-info)',
        icon: <FirstAidKitIcon aria-hidden />,
    },
    bytte: {
        label: 'Bytte',
        bg: 'var(--ax-bg-warning-moderate)',
        border: 'var(--ax-border-warning)',
        text: 'var(--ax-text-warning)',
        icon: <RecycleIcon aria-hidden />,
    },
}

const DAY = 24 * 60 * 60
const ROW_HEIGHT = 32
const LANE_GAP = 4
const LABEL_WIDTH = 120

const range = (s: Schedules) => `${formatTimestamp(s.start_timestamp)} – ${formatTimestamp(s.end_timestamp)}`

const buildRows = (schedules: Schedules[]): Row[] => {
    const ordinary = schedules.filter((s) => s.type === 'ordinær vakt')
    const bistand = schedules.filter((s) => s.type === 'bistand' || s.type === 'bakvakt')

    const bytter = new Map<string, Schedules>()
    schedules.filter(isBytte).forEach((b) => bytter.set(b.id, b))
    ordinary.forEach((v) => getBytterForVakt(v).forEach((b) => bytter.set(b.id, b)))
    const alleBytter = Array.from(bytter.values())

    const vaktPeriods: Period[] = ordinary.flatMap((vakt) => {
        const vaktBytter = getBytterForVakt(vakt, [...ordinary, ...alleBytter])
        const details =
            vaktBytter.length > 0 ? [`Opprinnelig: ${range(vakt)}`, ...vaktBytter.map((b) => `Bytte til ${b.user.name}: ${range(b)}`)] : []
        return getEffectiveSegments(vakt, vaktBytter).map(([start, end], i) => ({
            key: `${vakt.id}-${i}`,
            kind: 'vakt' as const,
            start,
            end,
            schedule: vakt,
            details,
            lane: 0,
        }))
    })

    const byttePeriods: Period[] = alleBytter.map((b) => {
        const fra = findVaktForBytte(b, ordinary)
        return {
            key: b.id,
            kind: 'bytte',
            start: b.start_timestamp,
            end: b.end_timestamp,
            schedule: b,
            details: fra ? [`Bytte fra ${fra.user.name}`] : [],
            lane: 0,
        }
    })

    const bistandPeriods: Period[] = bistand.map((b) => ({
        key: b.id,
        kind: 'bistand',
        start: b.start_timestamp,
        end: b.end_timestamp,
        schedule: b,
        details: [],
        lane: 0,
    }))

    const byStart = (a: Period, b: Period) => a.start - b.start || b.end - a.end
    const vaktRow = [...vaktPeriods, ...byttePeriods].sort(byStart)
    const bistandRow = bistandPeriods.sort(byStart)

    return [
        { label: 'Vakter', icon: <Buildings3Icon aria-hidden />, periods: vaktRow, lanes: assignLanes(vaktRow) },
        { label: 'Bistand', icon: <FirstAidKitIcon aria-hidden />, periods: bistandRow, lanes: assignLanes(bistandRow) },
    ]
}

const buildTicks = (min: number, max: number) => {
    const step = Math.max(1, Math.ceil((max - min) / DAY / 8))
    const ticks: number[] = []
    const d = new Date(min * 1000)
    d.setHours(0, 0, 0, 0)
    for (; d.getTime() / 1000 <= max; d.setDate(d.getDate() + step)) {
        const ts = d.getTime() / 1000
        if (ts >= min) ticks.push(ts)
    }
    return ticks
}

const ScheduleTimeline = ({ schedules }: { schedules: Schedules[] }) => {
    const rows = useMemo(() => buildRows(schedules), [schedules])
    const [active, setActive] = useState<{ period: Period; anchor: HTMLElement } | null>(null)

    const all = rows.flatMap((r) => r.periods)
    if (all.length === 0) return null

    const min = Math.min(...all.map((p) => p.start))
    const max = Math.max(...all.map((p) => p.end))
    const span = Math.max(max - min, 1)
    const pct = (ts: number) => ((ts - min) / span) * 100
    const ticks = buildTicks(min, max)

    return (
        <div className="min-w-[800px]" style={{ marginTop: 'var(--ax-space-8)' }}>
            <div style={{ display: 'flex' }} aria-hidden>
                <div style={{ width: LABEL_WIDTH, flexShrink: 0 }} />
                <div style={{ position: 'relative', flex: 1, height: 24 }}>
                    {ticks.map((t) => (
                        <Detail
                            as="span"
                            key={t}
                            style={{
                                position: 'absolute',
                                left: `${pct(t)}%`,
                                transform: pct(t) < 3 ? 'none' : pct(t) > 97 ? 'translateX(-100%)' : 'translateX(-50%)',
                                color: 'var(--ax-text-neutral-subtle)',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {new Date(t * 1000).toLocaleDateString('no-NB', { day: '2-digit', month: '2-digit' })}
                        </Detail>
                    ))}
                </div>
            </div>

            {rows.map((row) => (
                <div key={row.label} style={{ display: 'flex', alignItems: 'center', marginTop: 'var(--ax-space-8)' }}>
                    <BodyShort
                        as="div"
                        size="small"
                        style={{ width: LABEL_WIDTH, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 'var(--ax-space-8)' }}
                    >
                        {row.icon}
                        {row.label}
                    </BodyShort>
                    <ul
                        aria-label={row.label}
                        style={{
                            position: 'relative',
                            flex: 1,
                            height: row.lanes * ROW_HEIGHT + (row.lanes - 1) * LANE_GAP,
                            margin: 0,
                            padding: 0,
                            listStyle: 'none',
                            backgroundColor: 'var(--ax-bg-neutral-soft)',
                            borderRadius: 'var(--ax-radius-4)',
                            backgroundImage: ticks
                                .map(
                                    (t) =>
                                        `linear-gradient(to right, transparent calc(${pct(t)}% - 0.5px), var(--ax-border-neutral-subtle) calc(${pct(t)}% - 0.5px), var(--ax-border-neutral-subtle) calc(${pct(t)}% + 0.5px), transparent calc(${pct(t)}% + 0.5px))`
                                )
                                .join(', '),
                        }}
                    >
                        {row.periods.map((p) => {
                            const style = KIND_STYLE[p.kind]
                            const label = `${style.label}: ${p.schedule.user.name}, ${formatTimestamp(p.start)} – ${formatTimestamp(p.end)}`
                            const isActive = active?.period.key === p.key
                            return (
                                <li key={p.key}>
                                    <button
                                        type="button"
                                        aria-label={label}
                                        aria-expanded={isActive}
                                        title={label}
                                        onClick={(e) => setActive(isActive ? null : { period: p, anchor: e.currentTarget })}
                                        style={{
                                            position: 'absolute',
                                            top: p.lane * (ROW_HEIGHT + LANE_GAP),
                                            height: ROW_HEIGHT,
                                            left: `${pct(p.start)}%`,
                                            width: `${pct(p.end) - pct(p.start)}%`,
                                            minWidth: 4,
                                            boxSizing: 'border-box',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 'var(--ax-space-4)',
                                            padding: '0 var(--ax-space-4)',
                                            overflow: 'hidden',
                                            backgroundColor: style.bg,
                                            border: `1px solid ${style.border}`,
                                            borderRadius: 'var(--ax-radius-4)',
                                            color: style.text,
                                            font: 'inherit',
                                            fontSize: 'var(--ax-font-size-small)',
                                            whiteSpace: 'nowrap',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <span style={{ display: 'flex', flexShrink: 0 }}>{style.icon}</span>
                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.schedule.user.name}</span>
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                </div>
            ))}

            <Popover open={active !== null} anchorEl={active?.anchor ?? null} onClose={() => setActive(null)} placement="top">
                {active && (
                    <Popover.Content>
                        <BodyShort weight="semibold">{active.period.schedule.user.name}</BodyShort>
                        <BodyShort size="small">{KIND_STYLE[active.period.kind].label}</BodyShort>
                        <BodyShort size="small">Start: {formatTimestamp(active.period.start)}</BodyShort>
                        <BodyShort size="small">Slutt: {formatTimestamp(active.period.end)}</BodyShort>
                        {active.period.details.map((d) => (
                            <Detail key={d} style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                {d}
                            </Detail>
                        ))}
                    </Popover.Content>
                )}
            </Popover>
        </div>
    )
}

export default ScheduleTimeline
