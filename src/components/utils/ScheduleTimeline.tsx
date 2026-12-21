import { useMemo, useState, ReactNode } from 'react'
import { BodyShort, Detail, Popover } from '@navikt/ds-react'
import { Buildings3Icon, FirstAidKitIcon, RecycleIcon, WaitingRoomIcon } from '@navikt/aksel-icons'
import { Schedules } from '../../types/types'
import { findVaktForBytte, formatTimestamp, getBytterForVakt, getEffectiveSegments, isBytte } from '../../utils/bytter'
import { axisDays, axisWeeks } from '../../utils/timeAxis'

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

const MAX_DAY_LABELS = 45

const line = (pos: number, color: string, width = 1) =>
    `linear-gradient(to right, transparent calc(${pos}% - ${width / 2}px), ${color} calc(${pos}% - ${width / 2}px), ${color} calc(${pos}% + ${width / 2}px), transparent calc(${pos}% + ${width / 2}px))`
const band = (from: number, to: number, color: string) =>
    `linear-gradient(to right, transparent ${from}%, ${color} ${from}%, ${color} ${to}%, transparent ${to}%)`

type TimelineProps = {
    schedules: Schedules[]
    onSelect?: (schedule: Schedules) => void
    /** Viser «nå»-linje når tidspunktet er innenfor tidslinja. */
    now?: number
}

const ScheduleTimeline = ({ schedules, onSelect, now }: TimelineProps) => {
    const rows = useMemo(() => buildRows(schedules), [schedules])
    const [active, setActive] = useState<{ period: Period; anchor: HTMLElement } | null>(null)

    const all = rows.flatMap((r) => r.periods)
    if (all.length === 0) return null

    const min = Math.min(...all.map((p) => p.start))
    const max = Math.max(...all.map((p) => p.end))
    const span = Math.max(max - min, 1)
    const pct = (ts: number) => ((ts - min) / span) * 100
    const ticks = buildTicks(min, max)
    const days = axisDays(min, max)
    const weeks = axisWeeks(min, max)
    const showDays = days.length <= MAX_DAY_LABELS
    const nowPct = now !== undefined && now > min && now < max ? pct(now) : null
    const gridImage = [
        ...(showDays ? days.slice(1).map((d) => line(pct(d.start), 'var(--ax-border-neutral-subtleA)')) : []),
        ...weeks.slice(1).map((w) => line(pct(w.start), 'var(--ax-border-neutral-subtle)')),
        ...(showDays ? [] : ticks.map((t) => line(pct(t), 'var(--ax-border-neutral-subtle)'))),
        ...days.filter((d) => d.weekend).map((d) => band(pct(d.start), pct(d.end), 'color-mix(in srgb, var(--ax-border-neutral) 22%, transparent)')),
    ].join(', ')
    const centered = (a: number, b: number) => ({
        position: 'absolute' as const,
        left: `${pct(a)}%`,
        width: `${pct(b) - pct(a)}%`,
        textAlign: 'center' as const,
    })

    return (
        <div className="min-w-[800px]" style={{ marginTop: 'var(--ax-space-8)', position: 'relative' }}>
            <div style={{ display: 'flex' }} aria-hidden>
                <div style={{ width: LABEL_WIDTH, flexShrink: 0 }} />
                <div style={{ position: 'relative', flex: 1, height: showDays ? 40 : 24 }}>
                    {showDays ? (
                        <>
                            {weeks.map((w) => (
                                <Detail
                                    as="span"
                                    key={w.start}
                                    weight="semibold"
                                    style={{
                                        ...centered(w.start, w.end),
                                        top: 0,
                                        color: 'var(--ax-text-neutral-subtle)',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        borderLeft: '1px solid var(--ax-border-neutral-subtle)',
                                    }}
                                >
                                    {pct(w.end) - pct(w.start) > 6 ? `Uke ${w.week}` : ''}
                                </Detail>
                            ))}
                            {days.map((d) => {
                                const isToday = now !== undefined && now >= d.start && now < d.end
                                return (
                                    <Detail
                                        as="span"
                                        key={d.start}
                                        title={isToday ? `I dag, ${d.date.format('dddd D. MMMM')}` : d.date.format('dddd D. MMMM')}
                                        style={{
                                            ...centered(d.start, d.end),
                                            top: 20,
                                            color: d.weekend ? 'var(--ax-text-neutral-subtle)' : 'var(--ax-text-neutral)',
                                            fontWeight: d.date.isoWeekday() === 1 ? 600 : undefined,
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                        }}
                                    >
                                        {isToday ? (
                                            <span
                                                style={{
                                                    padding: '0 var(--ax-space-4)',
                                                    borderRadius: 'var(--ax-radius-4)',
                                                    background: 'var(--ax-bg-danger-strong)',
                                                    color: 'var(--ax-text-danger-contrast)',
                                                    fontWeight: 600,
                                                }}
                                            >
                                                {d.date.format('D')}
                                            </span>
                                        ) : d.end - d.start >= DAY / 2 ? (
                                            d.date.format('D')
                                        ) : (
                                            ''
                                        )}
                                    </Detail>
                                )
                            })}
                        </>
                    ) : (
                        ticks.map((t) => (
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
                        ))
                    )}
                </div>
            </div>
            {nowPct !== null && (
                <div
                    aria-hidden
                    style={{
                        position: 'absolute',
                        top: showDays ? 40 : 24,
                        bottom: 0,
                        left: `calc(${LABEL_WIDTH}px + (100% - ${LABEL_WIDTH}px) * ${nowPct / 100})`,
                        width: 2,
                        marginLeft: -1,
                        background: 'var(--ax-bg-danger-strong)',
                        zIndex: 2,
                        pointerEvents: 'none',
                    }}
                />
            )}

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
                            backgroundImage: gridImage || undefined,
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
                                        aria-expanded={onSelect ? undefined : isActive}
                                        title={label}
                                        onClick={(e) =>
                                            onSelect ? onSelect(p.schedule) : setActive(isActive ? null : { period: p, anchor: e.currentTarget })
                                        }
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
