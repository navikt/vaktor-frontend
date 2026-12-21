import {
    BodyShort,
    Button,
    Detail,
    Heading,
    HelpText,
    HStack,
    InlineMessage,
    Modal,
    MonthPicker,
    Select,
    Tag,
    ToggleGroup,
    useMonthpicker,
    VStack,
} from '@navikt/ds-react'
import {
    ArrowUndoIcon,
    CalculatorIcon,
    CalendarIcon,
    CheckmarkCircleIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    CheckmarkIcon,
    ClockIcon,
    HourglassIcon,
    SackKronerIcon,
} from '@navikt/aksel-icons'
import moment from 'moment'
import { useEffect, useState } from 'react'
import { Schedules } from '../types/types'
import { useTheme } from '../context/ThemeContext'
import { getCostSummary, WAITING_FOR_CALCULATION } from '../utils/avstemming'
import ErrorModal from './utils/ErrorModal'
import AvstemmingBoard from './utils/AvstemmingBoard'
import AvstemmingHeader, { formatKr } from './utils/AvstemmingHeader'
import { useNextDeadline } from './utils/NextDeadlineBox'
import DeadlineBox from './utils/DeadlineBox'
import { APPROVAL_FLOW_NODES, ApprovalPipeline, ApprovalProcess } from './utils/ApprovalFlow'
import { statusLabel } from './utils/StatusTag'

type PeriodFilter = 'maned' | 'ar'
type QuickFilter = { kind: 'step'; index: number } | { kind: 'ready' } | { kind: 'upcoming' } | { kind: 'historical' } | null

const STATUS_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8]
const TYPE_LABEL: Record<string, string> = { 'ordinær vakt': 'Ordinær vakt', bytte: 'Bytte', bistand: 'Bistand', bakvakt: 'Bistand' }

const nowSec = () => Date.now() / 1000
const isFuture = (vakt: Schedules) => vakt.start_timestamp > nowSec()
const isOngoing = (vakt: Schedules) => vakt.start_timestamp <= nowSec() && vakt.end_timestamp > nowSec()
const canApproveOwn = (vakt: Schedules) => vakt.approve_level === 0 && vakt.end_timestamp <= nowSec()
const canDisproveOwn = (vakt: Schedules) => vakt.approve_level === 1

const callSchedule = async (action: 'confirm_schedule' | 'disprove_schedule', id: string) => {
    const res = await fetch(`/api/${action}?schedule_id=${id}`)
    if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(`Serverfeil ${res.status}: ${data.message || data.detail || 'ingen detaljer'}`)
    }
    return res.json()
}

const OwnActions = ({
    vakt,
    loading,
    onApprove,
    onDisprove,
    compact = false,
}: {
    vakt: Schedules
    loading: boolean
    onApprove: (id: string) => void
    onDisprove: (id: string) => void
    compact?: boolean
}) => {
    const approvable = canApproveOwn(vakt)
    const disprovable = canDisproveOwn(vakt)
    const reason =
        vakt.approve_level === 0 && !approvable
            ? 'Du kan godkjenne når vakta er ferdig.'
            : vakt.approve_level === 1
              ? 'Godkjent av deg. Du kan trekke godkjenningen til vaktsjef har godkjent.'
              : null

    if (compact) {
        if (approvable)
            return (
                <Button
                    size="small"
                    data-color="success"
                    icon={<CheckmarkIcon aria-hidden />}
                    loading={loading}
                    onClick={() => onApprove(vakt.id)}
                    aria-label={`Godkjenn vakt ${moment(vakt.start_timestamp * 1000).format('DD.MM')} i ${vakt.group.name}`}
                >
                    Godkjenn
                </Button>
            )
        if (disprovable)
            return (
                <Button
                    size="small"
                    variant="tertiary"
                    data-color="danger"
                    icon={<ArrowUndoIcon aria-hidden />}
                    disabled={loading}
                    onClick={() => onDisprove(vakt.id)}
                    aria-label={`Trekk godkjenning for vakt ${moment(vakt.start_timestamp * 1000).format('DD.MM')} i ${vakt.group.name}`}
                >
                    Angre
                </Button>
            )
        return null
    }

    return (
        <VStack gap="space-8">
            {(approvable || disprovable) && (
                <HStack gap="space-8" wrap>
                    {approvable && (
                        <Button
                            size="small"
                            data-color="success"
                            icon={<CheckmarkIcon aria-hidden />}
                            loading={loading}
                            onClick={() => onApprove(vakt.id)}
                        >
                            Godkjenn vakta
                        </Button>
                    )}
                    {disprovable && (
                        <Button
                            size="small"
                            variant="secondary"
                            data-color="danger"
                            icon={<ArrowUndoIcon aria-hidden />}
                            disabled={loading}
                            onClick={() => onDisprove(vakt.id)}
                        >
                            Trekk godkjenning
                        </Button>
                    )}
                </HStack>
            )}
            {reason && <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{reason}</Detail>}
        </VStack>
    )
}

const ChangeHelp = () => (
    <HelpText title="Om bytte og bistand">
        <b>Bistand</b>
        <br />
        <b>Hvem får betalt:</b> Både opprinnelig vakthaver og den personen som legges til som bistand får betalt.
        <br />
        <b>Hvem vises i vaktplanen:</b> Den som bistår vises i vaktplanen for angitte periode
        <hr />
        <b>Bytte</b>
        <br />
        <b>Hvem får betalt:</b> Kun den personen med aktiv vakt får betalt.
        <br />
        <b>Hvem vises i vaktplanen:</b> Kun den personen med aktiv vakt vises i vaktplanen. Endringen vil legge seg oppå opprinnelig vakt for angitte
        periode
    </HelpText>
)

const FIRST_YEAR = 2022
const FILTER_KEY = 'vaktor-dine-vakter-filter'
const SESSION_KEY = 'vaktor-dine-vakter-session'

const readStorage = (storage: 'localStorage' | 'sessionStorage', key: string): Record<string, unknown> => {
    if (typeof window === 'undefined') return {}
    try {
        return JSON.parse(window[storage].getItem(key) ?? '{}')
    } catch {
        return {}
    }
}

const isQuickFilter = (value: unknown): value is NonNullable<QuickFilter> => {
    if (!value || typeof value !== 'object') return false
    const q = value as { kind?: unknown; index?: unknown }
    if (q.kind === 'step') return typeof q.index === 'number' && q.index >= 0 && q.index < APPROVAL_FLOW_NODES.length
    return q.kind === 'ready' || q.kind === 'upcoming' || q.kind === 'historical'
}

const DineVakter = () => {
    const { theme } = useTheme()
    const isDarkMode = theme === 'dark'
    const [itemData, setItemData] = useState<Schedules[]>([])
    const [reloadKey, setReloadKey] = useState(0)
    const [loading, setLoading] = useState(true)
    const [busy, setBusy] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [stored] = useState(() => ({ filter: readStorage('localStorage', FILTER_KEY), session: readStorage('sessionStorage', SESSION_KEY) }))
    const [periodFilter, setPeriodFilter] = useState<PeriodFilter>(stored.filter.period === 'maned' ? 'maned' : 'ar')
    const [statusFilter, setStatusFilter] = useState<number | null>(
        typeof stored.filter.status === 'number' && STATUS_OPTIONS.includes(stored.filter.status) ? stored.filter.status : null
    )
    const [quickFilter, setQuickFilter] = useState<QuickFilter>(isQuickFilter(stored.session.quick) ? stored.session.quick : null)
    const [bulkOpen, setBulkOpen] = useState(false)
    const nesteFrist = useNextDeadline()

    const today = new Date()
    const [year, setYear] = useState<number>(() => {
        const y = stored.session.year
        return typeof y === 'number' && y >= FIRST_YEAR && y <= today.getFullYear() + 2 ? y : today.getFullYear()
    })
    const { monthpickerProps, inputProps, selectedMonth, setSelected } = useMonthpicker({
        fromDate: new Date('Oct 01 2022'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected:
            typeof stored.session.month === 'string' && moment(stored.session.month, 'YYYY-MM', true).isValid()
                ? moment(stored.session.month, 'YYYY-MM').toDate()
                : today.getDate() <= 10
                  ? new Date(today.getFullYear(), today.getMonth() - 1, 1)
                  : new Date(today.getFullYear(), today.getMonth(), 1),
    })

    useEffect(() => {
        localStorage.setItem(FILTER_KEY, JSON.stringify({ period: periodFilter, status: statusFilter }))
    }, [periodFilter, statusFilter])

    useEffect(() => {
        sessionStorage.setItem(
            SESSION_KEY,
            JSON.stringify({ month: selectedMonth ? moment(selectedMonth).format('YYYY-MM') : undefined, year, quick: quickFilter })
        )
    }, [selectedMonth, year, quickFilter])

    useEffect(() => {
        let active = true
        fetch('/api/get_current_user_schedules')
            .then((r) => r.json())
            .then((data: Schedules[]) => {
                if (!active) return
                setItemData([...data].sort((a, b) => a.start_timestamp - b.start_timestamp))
            })
            .catch(() => active && setErrorMessage('Klarte ikke å hente vaktene dine.'))
            .finally(() => active && setLoading(false))
        return () => {
            active = false
        }
    }, [reloadKey])

    const run = async (action: 'confirm_schedule' | 'disprove_schedule', ids: string[]) => {
        setBusy(true)
        const results = await Promise.allSettled(ids.map((id) => callSchedule(action, id)))
        const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        if (failed.length > 0) {
            const reason = failed[0].reason instanceof Error ? failed[0].reason.message : 'ukjent feil'
            const verb = action === 'confirm_schedule' ? 'Godkjenning' : 'Avgodkjenning'
            setErrorMessage(ids.length > 1 ? `${verb} feilet for ${failed.length} av ${ids.length} vakter: ${reason}` : `${verb} feilet: ${reason}`)
        }
        setBusy(false)
        setReloadKey((k) => k + 1)
    }
    const approveOne = (id: string) => run('confirm_schedule', [id])
    const disproveOne = (id: string) => run('disprove_schedule', [id])

    const month = selectedMonth ?? new Date(today.getFullYear(), today.getMonth(), 1)
    const selectedMonthKey = moment(month).format('YYYY-MM')
    const currentMonthKey = moment().format('YYYY-MM')
    const endOfCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59)
    const monthKeyOf = (s: Schedules) => moment(s.start_timestamp * 1000).format('YYYY-MM')
    const isHistorical = (s: Schedules) => {
        const key = monthKeyOf(s)
        return key < selectedMonthKey && key < currentMonthKey
    }

    const scopeVakter = itemData.filter((s) => {
        const start = new Date(s.start_timestamp * 1000)
        if (periodFilter === 'ar') return start.getFullYear() === year
        return monthKeyOf(s) === selectedMonthKey || (s.approve_level < 4 && start < endOfCurrentMonth)
    })
    const statusScoped = statusFilter === null ? scopeVakter : scopeVakter.filter((s) => s.approve_level === statusFilter)

    const readyVakter = statusScoped.filter(canApproveOwn)
    const upcomingVakter = statusScoped.filter((s) => s.end_timestamp > nowSec())
    const historicalVakter = periodFilter === 'maned' ? statusScoped.filter(isHistorical) : []

    const displayedVakter =
        quickFilter?.kind === 'step'
            ? statusScoped.filter((s) => APPROVAL_FLOW_NODES[quickFilter.index].levels.includes(s.approve_level))
            : quickFilter?.kind === 'ready'
              ? readyVakter
              : quickFilter?.kind === 'upcoming'
                ? upcomingVakter
                : quickFilter?.kind === 'historical'
                  ? historicalVakter
                  : statusScoped
    const sortedVakter = [...displayedVakter].sort((a, b) => monthKeyOf(b).localeCompare(monthKeyOf(a)) || a.start_timestamp - b.start_timestamp)
    const totalCost = statusScoped.reduce((sum, s) => sum + (getCostSummary(s).total ?? 0), 0)

    const deadline = nesteFrist ? new Date(nesteFrist) : null
    const deadlineThisMonth = deadline
        ? deadline.getFullYear() === today.getFullYear() && deadline.getMonth() === today.getMonth()
        : today.getDate() <= 10
    const approvalMonthStart = new Date(today.getFullYear(), today.getMonth() - (deadlineThisMonth ? 1 : 0), 1)
    const approvalMonthKey = moment(approvalMonthStart).format('MMMM YYYY')

    const BEREGNING_STEP = APPROVAL_FLOW_NODES.findIndex((n) => n.levels.includes(2))
    const waitingForCalculation = statusScoped.filter((s) => WAITING_FOR_CALCULATION.has(s.approve_level)).length
    const isStep = (index: number) => quickFilter?.kind === 'step' && quickFilter.index === index
    const toggleQuick = (next: NonNullable<QuickFilter>, active: boolean) => setQuickFilter(active ? null : next)
    const years = Array.from(new Set([...itemData.map((s) => new Date(s.start_timestamp * 1000).getFullYear()), today.getFullYear(), year])).sort(
        (a, b) => b - a
    )
    const minYear = Math.min(...years)
    const maxYear = Math.max(...years)
    const changeYear = (next: number) => {
        setYear(next)
        setQuickFilter(null)
    }
    const viewingNow =
        periodFilter === 'ar'
            ? year === today.getFullYear()
            : moment(month).format('YYYY-MM') === moment(approvalMonthStart).format('YYYY-MM') ||
              moment(month).format('YYYY-MM') === moment(today).format('YYYY-MM')
    const goToNow = () => {
        if (periodFilter === 'ar') changeYear(today.getFullYear())
        else {
            setSelected(approvalMonthStart)
            setQuickFilter(null)
        }
    }
    const periodLabel = periodFilter === 'ar' ? `${year}` : moment(month).format('MMMM YYYY')

    return (
        <div style={{ width: '100%' }}>
            <ErrorModal errorMessage={errorMessage} onClose={() => setErrorMessage(null)} />

            <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} width="small" header={{ heading: 'Godkjenn ferdige vakter' }}>
                <Modal.Body>
                    <BodyShort spacing>
                        Du godkjenner {readyVakter.length} {readyVakter.length === 1 ? 'vakt' : 'vakter'}:
                    </BodyShort>
                    <VStack as="ul" gap="space-4" style={{ margin: 0, paddingLeft: 'var(--ax-space-20)' }}>
                        {readyVakter.map((s) => (
                            <li key={s.id}>
                                <BodyShort size="small">
                                    {s.group.name} · {moment(s.start_timestamp * 1000).format('DD.MM')}–
                                    {moment(s.end_timestamp * 1000).format('DD.MM.YY')}
                                </BodyShort>
                            </li>
                        ))}
                    </VStack>
                </Modal.Body>
                <Modal.Footer>
                    <Button
                        data-color="success"
                        loading={busy}
                        onClick={async () => {
                            await run(
                                'confirm_schedule',
                                readyVakter.map((s) => s.id)
                            )
                            setBulkOpen(false)
                        }}
                    >
                        Godkjenn
                    </Button>
                    <Button variant="tertiary" onClick={() => setBulkOpen(false)} disabled={busy}>
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>

            <AvstemmingHeader
                title="Dine vakter"
                subtitle="Godkjenn vaktene dine når de er ferdige, så går de videre til vaktsjef."
                badge={{ label: periodLabel, color: 'neutral' }}
                summary={[
                    {
                        label: 'Klar til godkjenning',
                        value: readyVakter.length.toLocaleString('no-NO'),
                        icon: <CheckmarkIcon />,
                        color: readyVakter.length > 0 ? 'success' : 'neutral',
                        title: 'Ferdige vakter du ikke har godkjent ennå',
                        active: quickFilter?.kind === 'ready',
                        onClick: () => toggleQuick({ kind: 'ready' }, quickFilter?.kind === 'ready'),
                    },
                    {
                        label: 'Pågår eller kommer',
                        value: upcomingVakter.length.toLocaleString('no-NO'),
                        icon: <ClockIcon />,
                        color: 'info',
                        title: 'Vakter som ikke er ferdige ennå',
                        active: quickFilter?.kind === 'upcoming',
                        onClick: () => toggleQuick({ kind: 'upcoming' }, quickFilter?.kind === 'upcoming'),
                    },
                    {
                        label: 'Venter på beregning',
                        value: waitingForCalculation.toLocaleString('no-NO'),
                        icon: <CalculatorIcon />,
                        color: waitingForCalculation > 0 ? 'warning' : 'neutral',
                        title: 'Godkjente vakter der godtgjørelsen ikke er beregnet ennå',
                        active: isStep(BEREGNING_STEP),
                        onClick: () => toggleQuick({ kind: 'step', index: BEREGNING_STEP }, isStep(BEREGNING_STEP)),
                    },
                    ...(periodFilter === 'maned'
                        ? [
                              {
                                  label: 'Fra tidligere måneder',
                                  value: historicalVakter.length.toLocaleString('no-NO'),
                                  icon: <HourglassIcon />,
                                  color: historicalVakter.length > 0 ? ('warning' as const) : ('neutral' as const),
                                  title: 'Vakter fra tidligere måneder som ikke er ferdig behandlet',
                                  active: quickFilter?.kind === 'historical',
                                  onClick: () => toggleQuick({ kind: 'historical' }, quickFilter?.kind === 'historical'),
                              },
                          ]
                        : []),
                    { label: 'Godtgjørelse i utvalget', value: formatKr(totalCost), icon: <SackKronerIcon />, color: 'meta-purple' },
                ]}
                actions={
                    readyVakter.length > 0 && (
                        <Button
                            size="small"
                            data-color="success"
                            icon={<CheckmarkIcon aria-hidden />}
                            disabled={busy}
                            onClick={() => setBulkOpen(true)}
                        >
                            Godkjenn alle ferdige ({readyVakter.length})
                        </Button>
                    )
                }
                footer={
                    <ApprovalPipeline
                        schedules={statusScoped}
                        selected={quickFilter?.kind === 'step' ? quickFilter.index : null}
                        onSelect={(index) => toggleQuick({ kind: 'step', index }, isStep(index))}
                        onClear={quickFilter ? () => setQuickFilter(null) : undefined}
                        aside={<DeadlineBox deadline={nesteFrist} />}
                    />
                }
                controls={
                    <>
                        <ToggleGroup
                            size="small"
                            value={periodFilter}
                            onChange={(v) => {
                                setPeriodFilter(v as PeriodFilter)
                                setQuickFilter(null)
                            }}
                            aria-label="Periode"
                        >
                            <ToggleGroup.Item value="maned" icon={<CalendarIcon aria-hidden />} label="Måned" />
                            <ToggleGroup.Item value="ar" label="Hele året" />
                        </ToggleGroup>
                        {periodFilter === 'ar' ? (
                            <HStack gap="space-4" align="center" wrap={false}>
                                <Button
                                    size="small"
                                    variant="tertiary"
                                    data-color="neutral"
                                    icon={<ChevronLeftIcon title="Forrige år" />}
                                    disabled={year <= minYear}
                                    onClick={() => changeYear(year - 1)}
                                />
                                <Select label="År" hideLabel size="small" value={year} onChange={(e) => changeYear(Number(e.target.value))}>
                                    {years.map((y) => (
                                        <option key={y} value={y}>
                                            {y}
                                        </option>
                                    ))}
                                </Select>
                                <Button
                                    size="small"
                                    variant="tertiary"
                                    data-color="neutral"
                                    icon={<ChevronRightIcon title="Neste år" />}
                                    disabled={year >= maxYear}
                                    onClick={() => changeYear(year + 1)}
                                />
                            </HStack>
                        ) : (
                            <MonthPicker {...monthpickerProps}>
                                <MonthPicker.Input {...inputProps} label="Måned" hideLabel size="small" />
                            </MonthPicker>
                        )}
                        {!viewingNow && (
                            <HStack gap="space-8" align="center" wrap={false}>
                                <InlineMessage status="warning" size="small">
                                    Du ser på {periodLabel}, ikke {periodFilter === 'ar' ? 'inneværende år' : 'måneden som er til godkjenning nå'}
                                </InlineMessage>
                                <Button size="xsmall" variant="secondary" onClick={goToNow}>
                                    Gå til nå
                                </Button>
                            </HStack>
                        )}
                        <HStack gap="space-4" align="center" wrap={false}>
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Bytte og bistand</Detail>
                            <ChangeHelp />
                        </HStack>
                    </>
                }
                controlsEnd={
                    <Select
                        label="Status"
                        hideLabel
                        size="small"
                        value={statusFilter ?? ''}
                        onChange={(e) => {
                            setStatusFilter(e.target.value === '' ? null : Number(e.target.value))
                            setQuickFilter(null)
                        }}
                    >
                        <option value="">Alle statuser</option>
                        {STATUS_OPTIONS.map((level) => (
                            <option key={level} value={level}>
                                {statusLabel(level)}
                            </option>
                        ))}
                    </Select>
                }
            />

            <AvstemmingBoard
                vaktliste={sortedVakter}
                relationSchedules={itemData}
                groupBy="none"
                groupKeyFn={(s) => moment(s.start_timestamp * 1000).format('MMMM YYYY')}
                highlightGroup={(key) => key === approvalMonthKey}
                isMutedGroup={(_, schedules) => quickFilter?.kind !== 'upcoming' && schedules.every(isFuture)}
                isMutedRow={isFuture}
                renderRowTags={(vakt) =>
                    isFuture(vakt) ? (
                        <Tag size="xsmall" variant="outline" data-color="neutral">
                            Fremtidig
                        </Tag>
                    ) : isOngoing(vakt) ? (
                        <Tag size="xsmall" variant="moderate" data-color="info">
                            Pågår
                        </Tag>
                    ) : null
                }
                titleColumn={{
                    header: 'Vaktlag',
                    title: (v) => v.group.name,
                    subtitle: (v) => TYPE_LABEL[v.type] ?? v.type,
                }}
                renderRowAction={(vakt) => <OwnActions vakt={vakt} loading={busy} onApprove={approveOne} onDisprove={disproveOne} compact />}
                renderPanelActions={(vakt) => (
                    <VStack gap="space-12">
                        <ApprovalProcess vakt={vakt} />
                        <OwnActions vakt={vakt} loading={busy} onApprove={approveOne} onDisprove={disproveOne} />
                    </VStack>
                )}
                isDarkMode={isDarkMode}
                loading={loading}
                showCost
                costLabel="Godtgjørelse"
                hideActionColumn
                emptyState={
                    quickFilter?.kind === 'ready' ? (
                        <VStack gap="space-8" align="center" style={{ padding: 'var(--ax-space-24) 0', textAlign: 'center' }}>
                            <CheckmarkCircleIcon aria-hidden style={{ fontSize: 48, color: 'var(--ax-text-success)' }} />
                            <Heading level="2" size="medium">
                                Alt er godkjent
                            </Heading>
                            <BodyShort style={{ color: 'var(--ax-text-neutral-subtle)' }}>Du har ingen ferdige vakter som venter på deg.</BodyShort>
                        </VStack>
                    ) : (
                        <BodyShort>Ingen vakter i {periodLabel}.</BodyShort>
                    )
                }
            />
        </div>
    )
}

export default DineVakter
