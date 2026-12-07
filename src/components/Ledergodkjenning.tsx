import {
    BodyShort,
    Button,
    Heading,
    HelpText,
    HStack,
    Modal,
    MonthPicker,
    Search,
    Select,
    Tag,
    ToggleGroup,
    Tooltip,
    useMonthpicker,
    VStack,
} from '@navikt/ds-react'
import moment from 'moment'
import { useEffect, useState, Dispatch } from 'react'
import {
    CalculatorIcon,
    CalendarIcon,
    CheckmarkCircleIcon,
    CheckmarkIcon,
    HourglassIcon,
    PersonCheckmarkIcon,
    SackKronerIcon,
    TasklistIcon,
} from '@navikt/aksel-icons'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { Schedules } from '../types/types'
import { hasAnyRole, hasGlobalRole, hasRoleInGroup } from '../utils/roles'
import { getCostSummary, WAITING_FOR_CALCULATION } from '../utils/avstemming'
import ErrorModal from './utils/ErrorModal'
import ScheduleTimeline from './utils/ScheduleTimeline'
import AvstemmingBoard from './utils/AvstemmingBoard'
import AvstemmingHeader, { formatKr } from './utils/AvstemmingHeader'
import { useNextDeadline } from './utils/NextDeadlineBox'
import DeadlineBox from './utils/DeadlineBox'
import LederApproveActions, { canLeadSchedule, getApproveState, hasApprovalRole } from './utils/LederApproveActions'
import { APPROVAL_FLOW_NODES, ApprovalPipeline, ApprovalProcess } from './utils/ApprovalFlow'

type ActionFilter = 'krever_handling' | 'ikke_utbetalt' | 'alle'
type QuickFilter = { kind: 'step'; index: number } | { kind: 'approvable' } | { kind: 'historical' } | null
const HISTORICAL_OPEN_APPROVE_LEVELS = new Set([0, 1, 2, 3, 4])
const HISTORICAL_NEEDS_APPROVAL_LEVELS = new Set([0, 1, 3])
const LEADER_SCHEDULE_LOOKBACK_MONTHS = 24

const AdminLeder = ({}) => {
    const { user } = useAuth()
    const { theme } = useTheme()
    const isDarkMode = theme === 'dark'

    const [itemData, setItemData] = useState<Schedules[]>([])
    const [response, setResponse] = useState<ResponseType | undefined>()
    const [loading, setLoading] = useState(false)
    //const [openState, setOpenState] = useState(false)

    const [groupNames, setGroupNames] = useState<string[]>([])

    const [searchFilter, setSearchFilter] = useState('')
    const [actionFilter, setActionFilter] = useState<ActionFilter>('krever_handling')
    const [searchFilterGroup, setSearchFilterGroup] = useState('')
    const [quickFilter, setQuickFilter] = useState<QuickFilter>(null)
    const nesteFrist = useNextDeadline()
    const [bulk, setBulk] = useState<{ ids: string[]; label: string } | null>(null)

    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const today = new Date()
    const { monthpickerProps, inputProps, selectedMonth, setSelected } = useMonthpicker({
        fromDate: new Date('Oct 01 2022'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected:
            today.getDate() <= 10 ? new Date(today.getFullYear(), today.getMonth() - 1, 1) : new Date(today.getFullYear(), today.getMonth(), 1),
    })

    function getMonthTimestamps(currentMonth: Date) {
        const year = currentMonth.getFullYear()
        const month = currentMonth.getMonth()

        // Start of the month
        const startOfMonth = new Date(year, month, 1, 0, 0, 0, 0)
        const startTimestamp = Math.floor(startOfMonth.getTime() / 1000)

        // End of the month (start of the next month)
        const startOfNextMonth = new Date(year, month + 1, 1, 0, 0, 0, 0)
        const endTimestamp = Math.floor(startOfNextMonth.getTime() / 1000)

        return { startTimestamp, endTimestamp }
    }

    let startTimestamp: number, endTimestamp: number

    if (selectedMonth !== undefined) {
        const timestamps = getMonthTimestamps(selectedMonth)
        startTimestamp = timestamps.startTimestamp
        endTimestamp = timestamps.endTimestamp
    } else {
        const now = new Date()
        startTimestamp = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime() / 1000
        endTimestamp = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0).getTime() / 1000
    }

    const selectedMonthKey = moment(startTimestamp * 1000).format('YYYY-MM')
    const currentMonthKey = moment().format('YYYY-MM')
    const isHistoricalMonth = (monthKey: string) => monthKey < selectedMonthKey && monthKey < currentMonthKey

    const confirm_schedules_bulk = async (scheduleIds: string[], setResponse: Dispatch<any>) => {
        setLoading(true)
        try {
            const results = await Promise.all(
                scheduleIds.map(async (schedule_id) => {
                    const response = await fetch(`/api/confirm_schedule?schedule_id=${schedule_id}`)
                    if (!response.ok) {
                        const errorData = await response.json()
                        throw new Error(`Server error ${response.status}: ${errorData.message || 'No additional error information'}`)
                    }
                    return response.json()
                })
            )
            setResponse(results)
        } catch (error) {
            console.error(error)
            const message =
                error instanceof Error ? `Error in bulk schedule approval: ${error.message}` : 'An unexpected error occurred approving schedules'
            setErrorMessage(message)
        } finally {
            setLoading(false)
        }
    }

    const confirm_schedule = async (schedule_id: string, setResponse: Dispatch<any>) => {
        setLoading(true)
        try {
            const response = await fetch(`/api/confirm_schedule?schedule_id=${schedule_id}`)
            if (!response.ok) {
                // Check if the response was not ok (status code in the range 200-299)
                const errorData = await response.json() // Assuming the server sends JSON with error details
                let message = `Server error ${response.status}: ${errorData.message || 'No additional error information'}`
                setErrorMessage(message)
            } else {
                const data = await response.json()
                setResponse(data)
            }
        } catch (error: unknown) {
            console.error(error)
            let message = 'An unexpected error occurred approving schedule'
            if (error instanceof Error) {
                message = `Noe feiled ved godkjenning av perioden: ${error.message}`
            }
            setErrorMessage(message)
        }
        setLoading(false)
    }

    const disprove_schedule = async (schedule_id: string, setResponse: Dispatch<any>) => {
        setLoading(true)
        try {
            const response = await fetch(`/api/disprove_schedule?schedule_id=${schedule_id}`)
            if (!response.ok) {
                // Check if the response was not ok (status code not in the range 200-299)
                const errorData = await response.json() // Assuming the server sends JSON with error details
                let message = `Server error ${response.status}: ${errorData.message || 'No additional error information'}`
                setErrorMessage(message)
            } else {
                const data = await response.json()
                setResponse(data)
            }
        } catch (error: unknown) {
            console.error(error)
            let message = 'An unexpected error occurred'
            if (error instanceof Error) {
                message = `Feilet ved avvisning av perioden: ${error.message}`
            }
            setErrorMessage(message)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        setLoading(true)
        const historicalStatuses = Array.from(HISTORICAL_OPEN_APPROVE_LEVELS).join(',')
        const path = `/api/leader_schedules?start_timestamp=${startTimestamp}&end_timestamp=${endTimestamp}&selected_month_start=${startTimestamp}&selected_month_end=${endTimestamp}&include_historical_open=true&historical_statuses=${encodeURIComponent(historicalStatuses)}&lookback_months=${LEADER_SCHEDULE_LOOKBACK_MONTHS}`

        Promise.all([fetch(path).then((res) => res.json())])
            .then(([itemData]) => {
                itemData.sort((a: Schedules, b: Schedules) => a.start_timestamp - b.start_timestamp)
                setItemData(itemData)

                const distinctGroupNames: string[] = Array.from(new Set(itemData.map((data: { group: { name: string } }) => data.group.name)))
                const sortedGroupNames = distinctGroupNames.sort((a, b) => a.localeCompare(b))
                setGroupNames(sortedGroupNames)

                setLoading(false)
            })
            .catch(() => setLoading(false))
    }, [response, selectedMonth, setItemData])

    if (itemData === undefined) return <></>
    if (selectedMonth === undefined) setSelected(new Date())

    const isActionableForUser = (schedule: Schedules): boolean =>
        (schedule.approve_level === 1 || schedule.approve_level === 3) && hasApprovalRole(schedule, user)

    const isNotPaidForUser = (schedule: Schedules): boolean => {
        if (hasAnyRole(user, ['bdm']) && schedule.approve_level <= 3) return true
        if (hasRoleInGroup(user, schedule.group_id, ['vaktsjef']) && schedule.approve_level <= 1) return true
        if (hasRoleInGroup(user, schedule.group_id, ['leveranseleder']) && schedule.approve_level <= 1) return true
        if (hasGlobalRole(user, ['personalleder']) && schedule.approve_level <= 1) return true
        return false
    }

    let listeAvVakter = itemData.filter((value: Schedules) => {
        const periodMonthKey = moment(value.start_timestamp * 1000).format('YYYY-MM')
        const isExternal = value.user.ekstern == false
        const isDateMatching = periodMonthKey === selectedMonthKey
        const historicalLevels = actionFilter === 'krever_handling' ? HISTORICAL_NEEDS_APPROVAL_LEVELS : HISTORICAL_OPEN_APPROVE_LEVELS
        const isHistoricalOpenPeriod =
            isHistoricalMonth(periodMonthKey) &&
            historicalLevels.has(value.approve_level) &&
            (actionFilter === 'krever_handling' ? hasApprovalRole(value, user) : true)

        // Apply other filtering conditions.
        const isNameMatching = value.user.name.toLowerCase().includes(searchFilter)
        const isGroupMatch = value.group.name.endsWith(searchFilterGroup)
        const isActionMatching =
            actionFilter === 'alle'
                ? true
                : actionFilter === 'ikke_utbetalt'
                  ? isNotPaidForUser(value)
                  : // krev_handling: kun manuelle handlinger i status 0/1/3
                    value.approve_level <= 3 && isActionableForUser(value)

        const isInSelectedMonthWithActionFilter = isDateMatching && isActionMatching

        // Historical periods: "Trenger godkjenning" shows only those still awaiting approval; other filters show all not yet paid out.
        return (
            canLeadSchedule(value, user) &&
            (isInSelectedMonthWithActionFilter || isHistoricalOpenPeriod) &&
            isNameMatching &&
            isGroupMatch &&
            isExternal
        )
    })

    const scopeVakter = itemData.filter((value) => {
        const monthKey = moment(value.start_timestamp * 1000).format('YYYY-MM')
        return (
            canLeadSchedule(value, user) &&
            (monthKey === selectedMonthKey || isHistoricalMonth(monthKey)) &&
            value.user.name.toLowerCase().includes(searchFilter) &&
            value.group.name.endsWith(searchFilterGroup) &&
            !value.user.ekstern
        )
    })
    const waitingForCalculation = scopeVakter.filter((value) => WAITING_FOR_CALCULATION.has(value.approve_level)).length

    const canViewCost = hasAnyRole(user, ['leveranseleder', 'personalleder', 'okonomi', 'admin', 'bdm'])
    const monthKeyOf = (s: Schedules) => moment(s.start_timestamp * 1000).format('YYYY-MM')
    const sortList = (list: Schedules[]) =>
        [...list].sort(
            (a, b) => monthKeyOf(b).localeCompare(monthKeyOf(a)) || a.group.name.localeCompare(b.group.name) || a.start_timestamp - b.start_timestamp
        )
    const sortedVakter = sortList(listeAvVakter)
    const approvableVakter = sortedVakter.filter((s) => {
        const state = getApproveState(s, user)
        return state.canApprove && state.onBehalfOf !== 'vaktsjef'
    })
    const historicalVakter = sortedVakter.filter((s) => isHistoricalMonth(monthKeyOf(s)))

    const bulkCandidates = (schedules: Schedules[]) => {
        const ids = schedules.filter((s) => {
            const state = getApproveState(s, user)
            return state.canApprove && !state.needsConfirm
        })
        const levels = new Set(ids.map((s) => s.approve_level))
        return { schedules: ids, mixed: levels.size > 1 }
    }
    const historicalCount = historicalVakter.length
    const BEREGNING_STEP = APPROVAL_FLOW_NODES.findIndex((n) => n.levels.includes(2))

    const displayedVakter =
        quickFilter?.kind === 'step'
            ? sortList(scopeVakter.filter((s) => APPROVAL_FLOW_NODES[quickFilter.index].levels.includes(s.approve_level)))
            : quickFilter?.kind === 'approvable'
              ? approvableVakter
              : quickFilter?.kind === 'historical'
                ? historicalVakter
                : sortedVakter
    const isStep = (index: number) => quickFilter?.kind === 'step' && quickFilter.index === index
    const toggleQuick = (next: NonNullable<QuickFilter>, active: boolean) => setQuickFilter(active ? null : next)
    const totalCost = sortedVakter.reduce((sum, s) => sum + (getCostSummary(s).total ?? 0), 0)

    const approveOne = (id: string) => confirm_schedule(id, setResponse)
    const disproveOne = (id: string) => disprove_schedule(id, setResponse)

    const renderBulkButton = (schedules: Schedules[], label: string, size: 'small' | 'xsmall') => {
        const { schedules: approvable, mixed } = bulkCandidates(schedules)
        if (approvable.length === 0) return null
        const button = (
            <Button
                size="small"
                variant={size === 'small' ? 'primary' : 'secondary'}
                data-color="success"
                icon={<CheckmarkIcon aria-hidden />}
                disabled={loading || mixed}
                onClick={() => setBulk({ ids: approvable.map((s) => s.id), label })}
            >
                {label} ({approvable.length})
            </Button>
        )
        return mixed ? <Tooltip content="Vakter i forskjellig status kan ikke godkjennes samtidig. Bruk filtrene.">{button}</Tooltip> : button
    }

    return (
        <>
            <ErrorModal errorMessage={errorMessage} onClose={() => setErrorMessage(null)} />

            <Modal open={bulk !== null} onClose={() => setBulk(null)} width="small" header={{ heading: bulk?.label ?? 'Godkjenn' }}>
                <Modal.Body>
                    <BodyShort>
                        Godkjenn {bulk?.ids.length} {bulk?.ids.length === 1 ? 'vakt' : 'vakter'}? Vakter du ikke kan godkjenne nå, er ikke tatt med.
                    </BodyShort>
                </Modal.Body>
                <Modal.Footer>
                    <Button
                        loading={loading}
                        onClick={async () => {
                            if (bulk) await confirm_schedules_bulk(bulk.ids, setResponse)
                            setBulk(null)
                        }}
                    >
                        Godkjenn
                    </Button>
                    <Button variant="tertiary" onClick={() => setBulk(null)} disabled={loading}>
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>

            <AvstemmingHeader
                title="Ledergodkjenning"
                subtitle="Vaktperioder i vaktlagene dine som du må ta stilling til."
                badge={
                    actionFilter === 'krever_handling'
                        ? { label: 'Trenger godkjenning', color: 'warning' }
                        : actionFilter === 'ikke_utbetalt'
                          ? { label: 'Åpne perioder', color: 'info' }
                          : { label: 'Alle', color: 'neutral' }
                }
                summary={[
                    {
                        label: 'Vakter i utvalget',
                        value: sortedVakter.length.toLocaleString('no-NO'),
                        icon: <CalendarIcon />,
                        color: 'info',
                        title: 'Vis alle vakter i utvalget',
                        onClick: () => setQuickFilter(null),
                    },
                    {
                        label: 'Kan godkjennes nå',
                        value: approvableVakter.length.toLocaleString('no-NO'),
                        icon: <PersonCheckmarkIcon />,
                        color: 'success',
                        active: quickFilter?.kind === 'approvable',
                        onClick: () => toggleQuick({ kind: 'approvable' }, quickFilter?.kind === 'approvable'),
                    },
                    {
                        label: 'Venter på beregning',
                        value: waitingForCalculation.toLocaleString('no-NO'),
                        icon: <CalculatorIcon />,
                        color: waitingForCalculation > 0 ? 'warning' : 'neutral',
                        title: 'Perioder i status «Venter på utregning» eller «Venter på diff-utregning». De kan ikke godkjennes før beregningen er ferdig, og vises derfor ikke under «Trenger godkjenning».',
                        active: isStep(BEREGNING_STEP),
                        onClick: () => toggleQuick({ kind: 'step', index: BEREGNING_STEP }, isStep(BEREGNING_STEP)),
                    },
                    {
                        label: 'Fra tidligere måneder',
                        value: historicalCount.toLocaleString('no-NO'),
                        icon: <HourglassIcon />,
                        color: historicalCount > 0 ? 'warning' : 'neutral',
                        title: 'Perioder fra tidligere måneder som mangler godkjenning eller ennå ikke er overført til lønn.',
                        active: quickFilter?.kind === 'historical',
                        onClick: () => toggleQuick({ kind: 'historical' }, quickFilter?.kind === 'historical'),
                    },
                    ...(canViewCost
                        ? [{ label: 'Samlet kostnad', value: formatKr(totalCost), icon: <SackKronerIcon />, color: 'meta-purple' as const }]
                        : []),
                ]}
                actions={renderBulkButton(displayedVakter, 'Godkjenn alle', 'small')}
                footer={
                    <ApprovalPipeline
                        schedules={scopeVakter}
                        selected={quickFilter?.kind === 'step' ? quickFilter.index : null}
                        onSelect={(index) => toggleQuick({ kind: 'step', index }, isStep(index))}
                        onClear={quickFilter ? () => setQuickFilter(null) : undefined}
                        aside={<DeadlineBox deadline={nesteFrist} />}
                    />
                }
                controls={
                    <>
                        <HStack gap="space-4" align="center" wrap={false}>
                            <ToggleGroup
                                size="small"
                                value={actionFilter}
                                onChange={(v) => {
                                    setActionFilter(v as ActionFilter)
                                    setQuickFilter(null)
                                }}
                                aria-label="Handlingsfilter"
                            >
                                <ToggleGroup.Item value="krever_handling" icon={<TasklistIcon aria-hidden />} label="Trenger godkjenning" />
                                <ToggleGroup.Item value="ikke_utbetalt" icon={<HourglassIcon aria-hidden />} label="Åpne perioder" />
                                <ToggleGroup.Item value="alle" label="Alle" />
                            </ToggleGroup>
                            <HelpText title="Om handlingsfilter">
                                <b>Trenger godkjenning</b> viser perioder du kan eller må behandle nå.
                                <br />
                                <b>Åpne perioder</b> viser perioder i ditt ansvarsområde som ikke er utbetalt ennå.
                                <br />
                                Perioder fra tidligere måneder som ikke er ferdig behandlet, vises alltid.
                            </HelpText>
                        </HStack>
                        <MonthPicker {...monthpickerProps}>
                            <MonthPicker.Input {...inputProps} label="Måned" hideLabel size="small" />
                        </MonthPicker>
                        <div style={{ width: 280, maxWidth: '100%' }}>
                            <Search
                                label="Søk etter person"
                                placeholder="Søk etter person"
                                size="small"
                                variant="simple"
                                onChange={(text) => setSearchFilter(text.toLowerCase())}
                            />
                        </div>
                    </>
                }
                controlsEnd={
                    <Select label="Vaktlag" hideLabel size="small" value={searchFilterGroup} onChange={(e) => setSearchFilterGroup(e.target.value)}>
                        <option value="">Alle vaktlag</option>
                        {groupNames
                            .filter((groupName) => itemData.some((s) => s.group.name === groupName && canLeadSchedule(s, user)))
                            .map((groupName) => (
                                <option key={groupName} value={groupName}>
                                    {groupName}
                                </option>
                            ))}
                    </Select>
                }
            />

            <AvstemmingBoard
                vaktliste={displayedVakter}
                relationSchedules={itemData}
                groupBy="group"
                groupKeyFn={(s) => `${moment(s.start_timestamp * 1000).format('MMMM YYYY')} · ${s.group.name}`}
                renderGroupHeader={(_, schedules) => <ScheduleTimeline schedules={schedules} />}
                renderGroupTags={(_, schedules) =>
                    schedules.length > 0 && isHistoricalMonth(monthKeyOf(schedules[0])) ? (
                        <Tag size="xsmall" variant="moderate" data-color="warning" icon={<HourglassIcon aria-hidden />}>
                            Tidligere måned
                        </Tag>
                    ) : null
                }
                renderGroupActions={(_, schedules) => renderBulkButton(schedules, 'Godkjenn vaktlag', 'xsmall')}
                renderRowAction={(vakt) => (
                    <LederApproveActions vakt={vakt} user={user} loading={loading} onApprove={approveOne} onDisprove={disproveOne} compact />
                )}
                renderPanelActions={(vakt) => (
                    <VStack gap="space-12">
                        <ApprovalProcess vakt={vakt} />
                        <LederApproveActions vakt={vakt} user={user} loading={loading} onApprove={approveOne} onDisprove={disproveOne} />
                    </VStack>
                )}
                isDarkMode={isDarkMode}
                loading={loading}
                showCost={canViewCost}
                emptyState={
                    actionFilter === 'krever_handling' && !quickFilter ? (
                        <VStack gap="space-8" align="center" style={{ padding: 'var(--ax-space-24) 0', textAlign: 'center' }}>
                            <CheckmarkCircleIcon aria-hidden style={{ fontSize: 48, color: 'var(--ax-text-success)' }} />
                            <Heading level="2" size="medium">
                                Alt er godkjent
                            </Heading>
                            <BodyShort style={{ color: 'var(--ax-text-neutral-subtle)' }}>Ingen perioder trenger godkjenning.</BodyShort>
                        </VStack>
                    ) : (
                        <BodyShort>Ingen treff.</BodyShort>
                    )
                }
            />
        </>
    )
}

export default AdminLeder
