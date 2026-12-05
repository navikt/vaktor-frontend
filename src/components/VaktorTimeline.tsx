import { useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment'
import {
    Alert,
    BodyShort,
    Box,
    Button,
    DatePicker,
    Detail,
    Heading,
    HStack,
    Loader,
    Popover,
    Search,
    Switch,
    Tag,
    ToggleGroup,
} from '@navikt/ds-react'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, InformationSquareIcon } from '@navikt/aksel-icons'
import GroupDetailsModal from './GroupDetailsModal'
import ItemDetailsModal from './ItemDetailsModal'
import TimelineHoverCard, { formatShiftTime, shiftKind } from './utils/TimelineHoverCard'
import Overview from './OverviewNoTimeline'
import { Schedules, Vaktlag } from '../types/types'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { colorPicker, personShade, setBorderColor, setTextColor } from './utils/SetColors'
import { formatTimestamp, getBytterForVakt, getEffectiveSegments } from '../utils/bytter'
import { Coverage, coverageIntervals, formatCoverage, parseCoverage } from '../utils/coverage'
import { getHolidayName } from '../utils/holidays'

type ViewMode = 'uke' | '2uker' | 'maned' | 'egen'
type Range = { start: number; end: number }
type BarKind = 'vakt' | 'bytte'
type TypeFilter = 'alle' | 'fast' | 'midlertidig'
type DateRange = { from: Date | undefined; to?: Date | undefined }

type Bar = {
    key: string
    kind: BarKind
    start: number
    end: number
    schedule: Schedules
    lane: number
}

type Row = {
    group: Vaktlag
    color: string
    personColors: Map<string, string>
    bars: Bar[]
    coverage: Coverage | null
    lanes: number
    current?: Bar
}

const PHONE_USER_ID = 'A123456'
const SIDEBAR_WIDTH = 260
const LANE_HEIGHT = 34
const ROW_PADDING = 6
const MIN_ROW_HEIGHT = 60
const DAY_MS = 24 * 60 * 60 * 1000

const rangeFor = (mode: ViewMode, anchor: moment.Moment): Range => {
    if (mode === 'maned') {
        const start = anchor.clone().startOf('month')
        return { start: start.valueOf(), end: start.clone().add(1, 'month').valueOf() }
    }
    const start = anchor.clone().startOf('isoWeek')
    return {
        start: start.valueOf(),
        end: start
            .clone()
            .add(mode === '2uker' ? 2 : 1, 'week')
            .valueOf(),
    }
}

const shiftRange = (mode: ViewMode, range: Range, direction: 1 | -1): Range => {
    if (mode === 'egen') {
        const days = Math.max(1, Math.round((range.end - range.start) / DAY_MS))
        return {
            start: moment(range.start)
                .add(direction * days, 'day')
                .valueOf(),
            end: moment(range.end)
                .add(direction * days, 'day')
                .valueOf(),
        }
    }
    const unit = mode === 'maned' ? 'month' : 'week'
    const amount = mode === '2uker' ? 2 : 1
    return rangeFor(mode, moment(range.start).add(direction * amount, unit))
}

const rangeTitle = (range: Range) => {
    const start = moment(range.start)
    const last = moment(range.end - 1)
    if (start.isSame(start.clone().startOf('month')) && last.isSame(start, 'month') && moment(range.end).isSame(start.clone().add(1, 'month'))) {
        const title = start.format('MMMM YYYY')
        return title.charAt(0).toUpperCase() + title.slice(1)
    }
    const weeks = start.isoWeek() === last.isoWeek() ? `Uke ${start.isoWeek()}` : `Uke ${start.isoWeek()}–${last.isoWeek()}`
    return `${weeks} · ${start.format('D. MMM')} – ${last.format('D. MMM YYYY')}`
}

const groupPriority = (type: string) => (type === 'Midlertidlig' ? 3 : type.includes('Delvis dekning') ? 2 : 1)

const displayName = (schedule: Schedules) => (schedule.user.id === PHONE_USER_ID ? schedule.group.phone : schedule.user.name)

const assignLanes = (bars: Bar[], firstLane: number) => {
    const laneEnds: number[] = []
    bars.sort((a, b) => a.start - b.start || b.end - a.end).forEach((bar) => {
        let lane = laneEnds.findIndex((end) => end <= bar.start)
        if (lane === -1) lane = laneEnds.length
        laneEnds[lane] = bar.end
        bar.lane = firstLane + lane
    })
    return laneEnds.length
}

const parseJson = (res: Response) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
}

const buildBars = (vakter: Schedules[]): Bar[] => {
    const bars: Bar[] = []
    const replacements = new Map<string, Schedules>()

    vakter.forEach((vakt) => {
        const bistand = (vakt.vakter ?? []).filter(
            (v) =>
                v.type === 'bistand' &&
                v.group_id === vakt.group_id &&
                v.start_timestamp < vakt.end_timestamp &&
                v.end_timestamp > vakt.start_timestamp
        )
        const vaktReplacements = [...getBytterForVakt(vakt), ...bistand]
        getEffectiveSegments(vakt, vaktReplacements).forEach(([start, end], i) =>
            bars.push({ key: `${vakt.id}-${i}`, kind: 'vakt', start, end, schedule: vakt, lane: 0 })
        )
        vaktReplacements.forEach((r) => replacements.set(r.id, r))
    })

    replacements.forEach((r) => bars.push({ key: r.id, kind: 'bytte', start: r.start_timestamp, end: r.end_timestamp, schedule: r, lane: 0 }))
    return bars
}

const PeriodPicker = ({ range, onChange }: { range: Range; onChange: (range: Range) => void }) => {
    const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
    const [open, setOpen] = useState(false)
    const [selected, setSelected] = useState<DateRange | undefined>()

    return (
        <>
            <Button
                ref={setAnchor}
                size="small"
                variant="tertiary"
                icon={<CalendarIcon aria-hidden />}
                aria-expanded={open}
                onClick={() => {
                    setSelected({ from: new Date(range.start), to: new Date(range.end - 1) })
                    setOpen(!open)
                }}
            >
                Velg periode
            </Button>
            <Popover open={open} anchorEl={anchor} onClose={() => setOpen(false)} placement="bottom-end">
                <Popover.Content>
                    <DatePicker.Standalone
                        mode="range"
                        showWeekNumber
                        fromDate={new Date('2022-10-01')}
                        toDate={moment().add(2, 'year').toDate()}
                        defaultMonth={new Date(range.start)}
                        selected={selected}
                        onSelect={(value) => {
                            setSelected(value)
                            if (value?.from && value?.to && value.from.getTime() !== value.to.getTime()) {
                                onChange({
                                    start: moment(value.from).startOf('day').valueOf(),
                                    end: moment(value.to).add(1, 'day').startOf('day').valueOf(),
                                })
                                setOpen(false)
                            }
                        }}
                    />
                </Popover.Content>
            </Popover>
        </>
    )
}

const Legend = () => {
    const swatch = (bg: string, border: string) => (
        <span
            aria-hidden
            style={{
                display: 'inline-block',
                width: 20,
                height: 12,
                background: bg,
                border: `1px solid ${border}`,
                borderRadius: 'var(--ax-radius-4)',
            }}
        />
    )
    return (
        <HStack gap="space-16" align="center" style={{ marginTop: 'var(--ax-space-12)' }}>
            <HStack gap="space-6" align="center">
                {swatch('var(--ax-bg-neutral-moderate)', 'var(--ax-border-neutral)')}
                <Detail>Vakt (farge per vaktlag, nyanse per person)</Detail>
            </HStack>
            <HStack gap="space-6" align="center">
                {swatch('var(--ax-bg-neutral-softA)', 'var(--ax-border-neutral-subtleA)')}
                <Detail>Helg / helligdag</Detail>
            </HStack>
            <HStack gap="space-6" align="center">
                <span aria-hidden style={{ display: 'inline-block', width: 2, height: 14, background: 'var(--ax-border-danger-strong)' }} />
                <Detail>Nå</Detail>
            </HStack>
            <HStack gap="space-6" align="center">
                {swatch('transparent', 'var(--ax-border-accent)')}
                <Detail>Dine vakter</Detail>
            </HStack>
        </HStack>
    )
}

function VaktorTimeline() {
    const { user } = useAuth()
    const { theme } = useTheme()
    const isDarkMode = theme === 'dark'

    const [groups, setGroups] = useState<Vaktlag[] | null>(null)
    const [schedules, setSchedules] = useState<Schedules[]>([])
    const [loadedKey, setLoadedKey] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const [mode, setMode] = useState<ViewMode>('uke')
    const [range, setRange] = useState<Range>(() => rangeFor('uke', moment()))
    const [now, setNow] = useState(() => Date.now())

    const [searchFilter, setSearchFilter] = useState('')
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('alle')
    const [onlyMine, setOnlyMine] = useState(false)

    const [selectedGroup, setSelectedGroup] = useState<Vaktlag | null>(null)
    const [selectedBar, setSelectedBar] = useState<{ bar: Bar; color: string } | null>(null)
    const [hovered, setHovered] = useState<{ bar: Bar; color: string; rect: DOMRect } | null>(null)
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const cancelHide = () => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = null
    }
    const scheduleHide = (key?: string) => {
        cancelHide()
        hideTimer.current = setTimeout(() => setHovered((h) => (!key || h?.bar.key === key ? null : h)), 150)
    }

    useEffect(() => {
        if (!hovered) return
        const clear = () => setHovered(null)
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setHovered(null)
        }
        window.addEventListener('scroll', clear, true)
        window.addEventListener('resize', clear)
        window.addEventListener('keydown', onKey)
        return () => {
            window.removeEventListener('scroll', clear, true)
            window.removeEventListener('resize', clear)
            window.removeEventListener('keydown', onKey)
        }
    }, [hovered])

    useEffect(() => () => cancelHide(), [])

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000)
        return () => clearInterval(timer)
    }, [])

    useEffect(() => {
        fetch('/api/groups_simple')
            .then(parseJson)
            .then((data) => setGroups(Array.isArray(data) ? data : []))
            .catch(() => setError('Kunne ikke hente vaktlag'))
    }, [])

    useEffect(() => {
        const controller = new AbortController()
        const key = `${range.start}-${range.end}`
        const start = Math.floor(range.start / 1000) - 7 * 24 * 60 * 60
        const end = Math.floor(range.end / 1000)
        fetch(`/api/schedules_with_limit?start_timestamp=${start}&end_timestamp=${end}`, { signal: controller.signal })
            .then(parseJson)
            .then((data) => {
                setSchedules(Array.isArray(data) ? data : [])
                setError(null)
                setLoadedKey(key)
            })
            .catch((e) => {
                if (e.name === 'AbortError') return
                setSchedules([])
                setError('Kunne ikke hente vakter')
                setLoadedKey(key)
            })
        return () => controller.abort()
    }, [range.start, range.end])

    const isLoading = loadedKey !== `${range.start}-${range.end}`
    const showCurrent = !isLoading && !error && now >= range.start && now < range.end
    const myGroupIds = useMemo(() => new Set((user?.groups ?? []).map((g) => g.id)), [user])
    const myUserId = user?.id?.toUpperCase()

    const rows: Row[] = useMemo(() => {
        if (!groups) return []
        const rangeStart = range.start / 1000
        const rangeEnd = range.end / 1000
        const nowSec = now / 1000
        const query = searchFilter.trim().toLowerCase()

        const ordinaryByGroup = new Map<string, Schedules[]>()
        schedules
            .filter((s) => s.type === 'ordinær vakt')
            .forEach((s) => ordinaryByGroup.set(s.group_id, [...(ordinaryByGroup.get(s.group_id) ?? []), s]))

        return [...groups]
            .sort((a, b) => groupPriority(a.type) - groupPriority(b.type) || a.name.localeCompare(b.name))
            .filter((g) => (typeFilter === 'midlertidig' ? g.type === 'Midlertidlig' : typeFilter === 'fast' ? g.type !== 'Midlertidlig' : true))
            .filter((g) => !onlyMine || myGroupIds.has(g.id))
            .map((group, index) => {
                const coverage = parseCoverage(group.type)
                const allBars = buildBars(ordinaryByGroup.get(group.id) ?? []).flatMap((bar) =>
                    coverage
                        ? coverageIntervals(coverage, bar.start, bar.end).map(([start, end], i) => ({ ...bar, key: `${bar.key}-c${i}`, start, end }))
                        : [bar]
                )
                const current = allBars.find((b) => b.start <= nowSec && nowSec < b.end)
                const bars = allBars.filter((b) => b.start < rangeEnd && b.end > rangeStart)
                const lanes = assignLanes(bars, 0)
                const color = colorPicker(index, isDarkMode)
                const personColors = new Map<string, string>()
                ;[...bars]
                    .sort((a, b) => a.start - b.start)
                    .forEach((b) => {
                        if (!personColors.has(b.schedule.user_id))
                            personColors.set(b.schedule.user_id, personShade(color, personColors.size, isDarkMode))
                    })
                return { group, color, personColors, bars, coverage, lanes: Math.max(1, lanes), current }
            })
            .filter(
                (row) =>
                    !query ||
                    row.group.name.toLowerCase().includes(query) ||
                    row.bars.some((b) => displayName(b.schedule).toLowerCase().includes(query))
            )
    }, [groups, schedules, range, now, searchFilter, typeFilter, onlyMine, myGroupIds, isDarkMode])

    const days = useMemo(() => {
        const result: Array<{ start: number; end: number; date: moment.Moment; holiday?: string; weekend: boolean; today: boolean }> = []
        for (let d = moment(range.start).startOf('day'); d.valueOf() < range.end; d = d.clone().add(1, 'day')) {
            const date = d.clone()
            result.push({
                start: Math.max(date.valueOf(), range.start),
                end: Math.min(date.clone().add(1, 'day').valueOf(), range.end),
                date,
                holiday: getHolidayName(date.toDate()),
                weekend: date.isoWeekday() >= 6,
                today: date.isSame(moment(now), 'day'),
            })
        }
        return result
    }, [range, now])

    const weeks = useMemo(() => {
        const result: Array<{ week: number; start: number; end: number }> = []
        days.forEach((d) => {
            const last = result[result.length - 1]
            if (last && last.week === d.date.isoWeek()) last.end = d.end
            else result.push({ week: d.date.isoWeek(), start: d.start, end: d.end })
        })
        return result
    }, [days])

    if (schedules.length > 0 && schedules[0].user_id === PHONE_USER_ID && groups) return <Overview groups={groups} />

    const span = range.end - range.start
    const pct = (ms: number) => ((ms - range.start) / span) * 100
    const pctSec = (sec: number) => pct(sec * 1000)
    const query = searchFilter.trim().toLowerCase()
    const nowVisible = now >= range.start && now < range.end
    const dayFormat = mode === 'uke' ? 'ddd D.M' : mode === '2uker' ? 'dd D' : 'D'

    const changeMode = (next: ViewMode) => {
        setMode(next)
        if (next !== 'egen') setRange(rangeFor(next, moment(range.start)))
    }

    const renderBar = (bar: Bar, row: Row, offset: number) => {
        const rangeStartSec = range.start / 1000
        const rangeEndSec = range.end / 1000
        const start = Math.max(bar.start, rangeStartSec)
        const end = Math.min(bar.end, rangeEndSec)
        const cutLeft = bar.start < rangeStartSec
        const cutRight = bar.end > rangeEndSec
        const name = displayName(bar.schedule)
        const isMine = bar.schedule.user_id?.toUpperCase() === myUserId
        const dimmed = !!query && !row.group.name.toLowerCase().includes(query) && !name.toLowerCase().includes(query)
        const color = row.personColors.get(bar.schedule.user_id) ?? row.color
        const radius = 'var(--ax-radius-8)'
        const isHovered = hovered?.bar.key === bar.key
        const samePerson = !!hovered && !isHovered && hovered.bar.schedule.user_id === bar.schedule.user_id
        const showHover = (target: HTMLElement) => {
            cancelHide()
            setHovered({ bar, color, rect: target.getBoundingClientRect() })
        }
        const hideHover = () => scheduleHide(bar.key)

        return (
            <button
                key={bar.key}
                type="button"
                className="timeline-bar"
                aria-label={`${name}${isMine ? ' (deg)' : ''}, ${formatShiftTime(bar.start)} til ${formatShiftTime(bar.end)}. Vis detaljer`}
                onClick={() => {
                    cancelHide()
                    setHovered(null)
                    setSelectedBar({ bar, color })
                }}
                onMouseEnter={(e) => showHover(e.currentTarget)}
                onMouseLeave={hideHover}
                onFocus={(e) => showHover(e.currentTarget)}
                onBlur={hideHover}
                style={{
                    position: 'absolute',
                    left: `${pctSec(start)}%`,
                    width: `${pctSec(end) - pctSec(start)}%`,
                    top: offset + bar.lane * LANE_HEIGHT,
                    height: LANE_HEIGHT - 6,
                    minWidth: 6,
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 'var(--ax-space-4)',
                    padding: '0 var(--ax-space-8)',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    font: 'inherit',
                    fontSize: 'var(--ax-font-size-small)',
                    textAlign: 'left',
                    background: color,
                    color: setTextColor(color, isDarkMode),
                    borderWidth: 1,
                    borderColor: setBorderColor(color, isDarkMode),
                    borderStyle: `solid ${cutRight ? 'dashed' : 'solid'} solid ${cutLeft ? 'dashed' : 'solid'}`,
                    borderRadius: `${cutLeft ? 0 : radius} ${cutRight ? 0 : radius} ${cutRight ? 0 : radius} ${cutLeft ? 0 : radius}`,
                    boxShadow:
                        [
                            isMine ? 'inset 0 0 0 2px var(--ax-border-accent)' : '',
                            samePerson ? '0 0 0 2px var(--ax-border-strong)' : '',
                            isHovered ? '0 6px 16px rgba(0, 0, 0, 0.25)' : '',
                        ]
                            .filter(Boolean)
                            .join(', ') || undefined,
                    transform: isHovered ? 'translateY(-1px)' : undefined,
                    opacity: dimmed && !isHovered ? 0.35 : 1,
                    zIndex: isHovered ? 3 : samePerson ? 2 : 1,
                }}
            >
                {cutLeft && <ChevronLeftIcon aria-hidden style={{ flexShrink: 0 }} />}
                <span style={{ fontWeight: isMine ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {name}
                    {isMine ? ' (deg)' : ''}
                </span>
                {cutRight && <ChevronRightIcon aria-hidden style={{ flexShrink: 0, marginLeft: 'auto' }} />}
            </button>
        )
    }

    const gridMinWidth = SIDEBAR_WIDTH + 560
    const goToday = () => {
        const next = mode === 'egen' ? 'uke' : mode
        setMode(next)
        setRange(rangeFor(next, moment()))
    }

    return (
        <div style={{ marginTop: 'var(--ax-space-24)' }}>
            <Box
                background="raised"
                borderColor="neutral-subtle"
                borderWidth="1"
                borderRadius="12"
                padding="space-12"
                style={{ marginBottom: 'var(--ax-space-12)' }}
            >
                <HStack justify="space-between" align="center" gap="space-12" wrap>
                    <HStack gap="space-8" align="center" wrap={false}>
                        <HStack gap="space-2" wrap={false}>
                            <Button
                                size="small"
                                variant="tertiary"
                                data-color="neutral"
                                icon={<ChevronLeftIcon title="Forrige periode" />}
                                onClick={() => setRange(shiftRange(mode, range, -1))}
                            />
                            <Button size="small" variant="secondary" data-color="neutral" onClick={goToday}>
                                I dag
                            </Button>
                            <Button
                                size="small"
                                variant="tertiary"
                                data-color="neutral"
                                icon={<ChevronRightIcon title="Neste periode" />}
                                onClick={() => setRange(shiftRange(mode, range, 1))}
                            />
                        </HStack>
                        <Heading level="2" size="small" aria-live="polite" style={{ whiteSpace: 'nowrap' }}>
                            {rangeTitle(range)}
                        </Heading>
                        {isLoading && <Loader size="small" title="Henter vakter" />}
                    </HStack>

                    <HStack gap="space-8" align="center" wrap>
                        <ToggleGroup value={mode} onChange={(v) => changeMode(v as ViewMode)} size="small" aria-label="Visning">
                            <ToggleGroup.Item value="uke" label="Uke" />
                            <ToggleGroup.Item value="2uker" label="2 uker" />
                            <ToggleGroup.Item value="maned" label="Måned" />
                            {mode === 'egen' && <ToggleGroup.Item value="egen" label="Egendefinert" />}
                        </ToggleGroup>
                        <PeriodPicker
                            range={range}
                            onChange={(next) => {
                                setMode('egen')
                                setRange(next)
                            }}
                        />
                    </HStack>
                </HStack>

                <HStack
                    gap="space-12"
                    align="center"
                    wrap
                    style={{
                        marginTop: 'var(--ax-space-12)',
                        paddingTop: 'var(--ax-space-12)',
                        borderTop: '1px solid var(--ax-border-neutral-subtle)',
                    }}
                >
                    <form role="search" style={{ width: 280 }} onSubmit={(e) => e.preventDefault()}>
                        <Search
                            label="Søk etter vaktlag eller person"
                            hideLabel
                            placeholder="Søk etter vaktlag eller person"
                            variant="simple"
                            size="small"
                            onChange={setSearchFilter}
                        />
                    </form>
                    <ToggleGroup value={typeFilter} onChange={(v) => setTypeFilter(v as TypeFilter)} size="small" aria-label="Vaktlagstype">
                        <ToggleGroup.Item value="alle" label="Alle" />
                        <ToggleGroup.Item value="fast" label="Faste" />
                        <ToggleGroup.Item value="midlertidig" label="Midlertidige" />
                    </ToggleGroup>
                    <Switch size="small" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)}>
                        Bare mine vaktlag
                    </Switch>
                </HStack>
            </Box>

            {error && (
                <Alert variant="error" size="small" style={{ marginBottom: 'var(--ax-space-8)' }}>
                    {error}
                </Alert>
            )}

            {!groups ? (
                <Loader size="large" title="Henter vaktlag" />
            ) : (
                <div
                    style={{
                        minWidth: gridMinWidth,
                        overflow: 'clip',
                        border: '1px solid var(--ax-border-neutral-subtle)',
                        borderRadius: 'var(--ax-radius-8)',
                        background: 'var(--ax-bg-default)',
                    }}
                >
                    <div style={{ position: 'relative' }}>
                        <div
                            style={{
                                position: 'sticky',
                                top: 0,
                                zIndex: 3,
                                display: 'flex',
                                background: 'var(--ax-bg-raised)',
                                borderBottom: '1px solid var(--ax-border-neutral-subtle)',
                            }}
                        >
                            <div
                                style={{
                                    width: SIDEBAR_WIDTH,
                                    flexShrink: 0,
                                    position: 'sticky',
                                    left: 0,
                                    zIndex: 1,
                                    background: 'var(--ax-bg-raised)',
                                    borderRight: '1px solid var(--ax-border-neutral-subtle)',
                                    display: 'flex',
                                    alignItems: 'end',
                                    padding: 'var(--ax-space-8) var(--ax-space-12)',
                                    boxSizing: 'border-box',
                                }}
                            >
                                <BodyShort size="small" weight="semibold">
                                    Vaktlag ({rows.length})
                                </BodyShort>
                            </div>
                            <div style={{ flex: 1, position: 'relative', height: 52 }}>
                                {weeks.map((w) => (
                                    <Detail
                                        key={`${w.week}-${w.start}`}
                                        weight="semibold"
                                        style={{
                                            position: 'absolute',
                                            top: 4,
                                            left: `${pct(w.start)}%`,
                                            width: `${pct(w.end) - pct(w.start)}%`,
                                            paddingLeft: 'var(--ax-space-6)',
                                            boxSizing: 'border-box',
                                            borderLeft: '1px solid var(--ax-border-neutral-subtle)',
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                        }}
                                    >
                                        Uke {w.week}
                                    </Detail>
                                ))}
                                {days.map((d) => (
                                    <Detail
                                        key={d.start}
                                        title={d.holiday}
                                        style={{
                                            position: 'absolute',
                                            bottom: 4,
                                            left: `${pct(d.start)}%`,
                                            width: `${pct(d.end) - pct(d.start)}%`,
                                            textAlign: 'center',
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            color: d.today
                                                ? 'var(--ax-text-accent)'
                                                : d.holiday || d.date.isoWeekday() === 7
                                                  ? 'var(--ax-text-danger)'
                                                  : 'var(--ax-text-neutral-subtle)',
                                            fontWeight: d.today ? 700 : 400,
                                        }}
                                    >
                                        {d.date.format(dayFormat)}
                                    </Detail>
                                ))}
                            </div>
                        </div>

                        <div style={{ position: 'relative' }}>
                            <div
                                aria-hidden
                                style={{ position: 'absolute', top: 0, bottom: 0, left: SIDEBAR_WIDTH, right: 0, pointerEvents: 'none' }}
                            >
                                {days.map((d) => (
                                    <div
                                        key={d.start}
                                        style={{
                                            position: 'absolute',
                                            top: 0,
                                            bottom: 0,
                                            left: `${pct(d.start)}%`,
                                            width: `${pct(d.end) - pct(d.start)}%`,
                                            borderLeft: '1px solid var(--ax-border-neutral-subtleA)',
                                            background: d.today
                                                ? 'var(--ax-bg-accent-soft)'
                                                : d.weekend || d.holiday
                                                  ? 'var(--ax-bg-neutral-softA)'
                                                  : undefined,
                                        }}
                                    />
                                ))}
                                {nowVisible && (
                                    <div
                                        style={{
                                            position: 'absolute',
                                            top: 0,
                                            bottom: 0,
                                            left: `${pct(now)}%`,
                                            width: 2,
                                            marginLeft: -1,
                                            background: 'var(--ax-border-danger-strong)',
                                            zIndex: 2,
                                        }}
                                    />
                                )}
                            </div>

                            {rows.length === 0 && <BodyShort style={{ padding: 'var(--ax-space-16)' }}>Ingen vaktlag matcher filteret.</BodyShort>}

                            {rows.map((row) => {
                                const typeLabel =
                                    row.group.type === 'Midlertidlig'
                                        ? 'Midlertidig'
                                        : row.coverage
                                          ? formatCoverage(row.coverage)
                                          : row.group.type.match(/\(([^)]+)\)/)?.[1]
                                const contentHeight = row.lanes * LANE_HEIGHT - 6
                                const areaHeight = Math.max(contentHeight + ROW_PADDING * 2, MIN_ROW_HEIGHT)
                                const offset = (areaHeight - contentHeight) / 2
                                return (
                                    <div key={row.group.id} style={{ display: 'flex', borderBottom: '1px solid var(--ax-border-neutral-subtleA)' }}>
                                        <div
                                            style={{
                                                width: SIDEBAR_WIDTH,
                                                flexShrink: 0,
                                                position: 'sticky',
                                                left: 0,
                                                zIndex: 2,
                                                background: 'var(--ax-bg-raised)',
                                                borderRight: '1px solid var(--ax-border-neutral-subtle)',
                                                borderLeft: `4px solid ${row.color}`,
                                                padding: 'var(--ax-space-6) var(--ax-space-12)',
                                                boxSizing: 'border-box',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                justifyContent: 'center',
                                                gap: 2,
                                            }}
                                        >
                                            <Button
                                                size="xsmall"
                                                variant="tertiary"
                                                onClick={() => setSelectedGroup(row.group)}
                                                icon={<InformationSquareIcon aria-hidden />}
                                                iconPosition="right"
                                                style={{
                                                    maxWidth: '100%',
                                                    justifyContent: 'flex-start',
                                                    overflow: 'hidden',
                                                    alignSelf: 'flex-start',
                                                }}
                                            >
                                                <span
                                                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}
                                                >
                                                    {row.group.name}
                                                </span>
                                            </Button>
                                            <HStack gap="space-6" align="center" style={{ paddingLeft: 'var(--ax-space-8)' }}>
                                                {showCurrent && (
                                                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                                        {row.current
                                                            ? `Nå: ${displayName(row.current.schedule)}`
                                                            : row.coverage
                                                              ? 'Utenfor vakttid nå'
                                                              : 'Ingen på vakt nå'}
                                                    </Detail>
                                                )}
                                                {typeLabel && (
                                                    <Tag
                                                        size="xsmall"
                                                        variant="outline"
                                                        data-color={row.group.type === 'Midlertidlig' ? 'meta-purple' : 'neutral'}
                                                    >
                                                        {typeLabel}
                                                    </Tag>
                                                )}
                                            </HStack>
                                        </div>
                                        <div style={{ position: 'relative', flex: 1, height: areaHeight, alignSelf: 'center' }}>
                                            {hovered &&
                                                row.bars.some((b) => b.key === hovered.bar.key) &&
                                                [hovered.bar.start, hovered.bar.end]
                                                    .filter((t) => t * 1000 > range.start && t * 1000 < range.end)
                                                    .map((t) => (
                                                        <div
                                                            key={t}
                                                            aria-hidden
                                                            style={{
                                                                position: 'absolute',
                                                                top: 0,
                                                                bottom: 0,
                                                                left: `${pctSec(t)}%`,
                                                                borderLeft: '1px dashed var(--ax-border-strong)',
                                                                pointerEvents: 'none',
                                                                zIndex: 0,
                                                            }}
                                                        />
                                                    ))}
                                            {row.bars.map((bar) => renderBar(bar, row, offset))}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            )}

            <Legend />

            {selectedGroup && (
                <GroupDetailsModal
                    onClose={() => setSelectedGroup(null)}
                    groupName={selectedGroup.name}
                    groupType={selectedGroup.type}
                    groupTelephone={selectedGroup.phone}
                    color={rows.find((r) => r.group.id === selectedGroup.id)?.color}
                />
            )}
            {selectedBar && (
                <ItemDetailsModal
                    onClose={() => setSelectedBar(null)}
                    schedule={selectedBar.bar.schedule}
                    name={displayName(selectedBar.bar.schedule)}
                    kind={shiftKind(selectedBar.bar.schedule, selectedBar.bar.kind)}
                    start={selectedBar.bar.start}
                    end={selectedBar.bar.end}
                    color={selectedBar.color}
                    canEdit={user.id.toUpperCase() === selectedBar.bar.schedule.user.id}
                />
            )}
            {hovered && (
                <TimelineHoverCard
                    name={displayName(hovered.bar.schedule)}
                    isMine={hovered.bar.schedule.user_id?.toUpperCase() === myUserId}
                    groupName={hovered.bar.schedule.group.name}
                    kind={shiftKind(hovered.bar.schedule, hovered.bar.kind)}
                    start={hovered.bar.start}
                    end={hovered.bar.end}
                    color={hovered.color}
                    anchor={hovered.rect}
                    onMouseEnter={cancelHide}
                    onMouseLeave={() => scheduleHide()}
                />
            )}
        </div>
    )
}

export default VaktorTimeline
