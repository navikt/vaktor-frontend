import { useEffect, useMemo, useRef, useState } from 'react'
import {
    ActionMenu,
    Alert,
    BodyShort,
    Box,
    Button,
    Detail,
    Heading,
    HStack,
    Loader,
    MonthPicker,
    Search,
    Select,
    Switch,
    useMonthpicker,
    VStack,
} from '@navikt/ds-react'
import {
    ArrowsSquarepathIcon,
    CalendarIcon,
    ChevronDownIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    DownloadIcon,
    FirstAidKitIcon,
    PersonGroupIcon,
    RecycleIcon,
} from '@navikt/aksel-icons'
import moment from 'moment'
import { Schedules } from '../types/types'
import { useAuth } from '../context/AuthContext'
import { buildBytteIndex, findVaktForBytte, getBytterForVakt } from '../utils/bytter'
import { downloadCalendar } from '../utils/calendar'
import { personColor } from '../utils/personColors'
import { useNow } from '../utils/useNow'
import AvstemmingHeader from './utils/AvstemmingHeader'
import ScheduleTimeline from './utils/ScheduleTimeline'
import { buildChangeModel, formatHours } from './utils/VaktChanges'
import OnDutyNow from './vaktlag/OnDutyNow'
import VaktCard from './vaktlag/VaktCard'
import ChangeShiftModal from './vaktlag/ChangeShiftModal'

type Filter = 'alle' | 'bytter' | 'bistand'

const VAKTLAG_KEY = 'vaktor-vaktlagets-vakter-vaktlag'
const SESSION_KEY = 'vaktor-vaktlagets-vakter-session'
const NOW_WINDOW_BEFORE_DAYS = 10
const NOW_WINDOW_AFTER_DAYS = 35

const readSession = (): { month?: string; onlyMine?: boolean } => {
    if (typeof window === 'undefined') return {}
    try {
        return JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? '{}')
    } catch {
        return {}
    }
}

/** Gir `null` ved feil, slik at en feilet henting ikke vises som en tom vaktplan. */
const fetchSchedules = (start: number, end: number): Promise<Schedules[] | null> =>
    fetch(`/api/group_schedules_with_limit?start_timestamp=${start}&end_timestamp=${end}`)
        .then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
            return r.json()
        })
        .then((data) => (Array.isArray(data) ? (data as Schedules[]) : null))
        .catch(() => null)

const isOrdinary = (s: Schedules) => s.type === 'ordinær vakt'
const isBistand = (s: Schedules) => s.type === 'bistand' || s.type === 'bakvakt'

const VaktlagetsVakter = () => {
    const { user } = useAuth()
    const groups = useMemo(() => user.groups ?? [], [user.groups])
    const myId = user.id?.toUpperCase()
    const now = useNow()

    const [stored] = useState(() => ({
        vaktlag: typeof window === 'undefined' ? null : window.localStorage.getItem(VAKTLAG_KEY),
        session: readSession(),
    }))
    const [chosenVaktlag, setChosenVaktlag] = useState(stored.vaktlag ?? '')
    const activeVaktlag = groups.some((g) => g.id === chosenVaktlag) ? chosenVaktlag : (groups[0]?.id ?? '')
    const group = groups.find((g) => g.id === activeVaktlag)

    const [search, setSearch] = useState('')
    const [onlyMine, setOnlyMine] = useState(!!stored.session.onlyMine)
    const [filter, setFilter] = useState<Filter>('alle')
    const [reloadKey, setReloadKey] = useState(0)
    const [editing, setEditing] = useState<Schedules | null>(null)
    const [highlightId, setHighlightId] = useState<string | null>(null)
    const [message, setMessage] = useState<{ variant: 'success' | 'error'; text: string } | null>(null)
    const cardRefs = useRef(new Map<string, HTMLDivElement>())

    const thisMonth = moment().startOf('month')
    const { monthpickerProps, inputProps, selectedMonth, setSelected } = useMonthpicker({
        fromDate: new Date(2022, 9, 1),
        toDate: moment().add(2, 'year').endOf('year').toDate(),
        defaultSelected:
            stored.session.month && moment(stored.session.month, 'YYYY-MM', true).isValid()
                ? moment(stored.session.month, 'YYYY-MM').toDate()
                : thisMonth.toDate(),
    })
    const month = moment(selectedMonth ?? thisMonth.toDate()).startOf('month')
    const monthKey = month.format('YYYY-MM')
    const monthStart = month.unix()
    const monthEnd = month.clone().add(1, 'month').unix()

    const requestKey = `${monthKey}|${reloadKey}`
    const [monthData, setMonthData] = useState<{ key: string; schedules: Schedules[] | null } | null>(null)
    useEffect(() => {
        let active = true
        fetchSchedules(monthStart, monthEnd).then((schedules) => active && setMonthData({ key: requestKey, schedules }))
        return () => {
            active = false
        }
    }, [monthStart, monthEnd, requestKey])
    const loading = monthData?.key !== requestKey
    const monthFailed = !loading && monthData?.schedules === null

    const [nowData, setNowData] = useState<{ key: number; schedules: Schedules[] | null } | null>(null)
    useEffect(() => {
        let active = true
        const now = moment()
        fetchSchedules(now.clone().subtract(NOW_WINDOW_BEFORE_DAYS, 'day').unix(), now.clone().add(NOW_WINDOW_AFTER_DAYS, 'day').unix()).then(
            (schedules) => active && setNowData({ key: reloadKey, schedules })
        )
        return () => {
            active = false
        }
    }, [reloadKey])

    useEffect(() => {
        if (chosenVaktlag) window.localStorage.setItem(VAKTLAG_KEY, chosenVaktlag)
    }, [chosenVaktlag])
    useEffect(() => {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ month: monthKey, onlyMine }))
    }, [monthKey, onlyMine])

    useEffect(() => {
        if (!highlightId) return
        cardRefs.current.get(highlightId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        const timer = setTimeout(() => setHighlightId(null), 2500)
        return () => clearTimeout(timer)
    }, [highlightId])

    const groupSchedules = useMemo(
        () => (monthData?.schedules ?? []).filter((s) => s.group_id === activeVaktlag && s.start_timestamp !== null),
        [monthData, activeVaktlag]
    )
    const nowSchedules = useMemo(() => (nowData?.schedules ?? []).filter((s) => s.group_id === activeVaktlag), [nowData, activeVaktlag])

    const vakter = useMemo(() => {
        const index = buildBytteIndex(groupSchedules)
        return groupSchedules
            .filter((s) => isOrdinary(s) && moment(s.start_timestamp * 1000).format('YYYY-MM') === monthKey)
            .sort((a, b) => a.start_timestamp - b.start_timestamp)
            .map((vakt) => {
                const bytter = getBytterForVakt(vakt, groupSchedules, index)
                const model = buildChangeModel(vakt, groupSchedules, [], () => '', index)
                const people = [vakt.user, ...bytter.map((b) => b.user), ...(vakt.vakter ?? []).filter(isBistand).map((b) => b.user)]
                return { vakt, bytter, model, people }
            })
    }, [groupSchedules, monthKey])

    const colorOrder = useMemo(() => {
        const order: string[] = []
        const add = (id?: string) => {
            const key = id?.toUpperCase()
            if (key && !order.includes(key)) order.push(key)
        }
        vakter.forEach((v) => add(v.vakt.user_id))
        nowSchedules
            .filter(isOrdinary)
            .sort((a, b) => a.start_timestamp - b.start_timestamp)
            .forEach((s) => add(s.user_id))
        vakter.forEach((v) => v.people.forEach((p) => add(p.id)))
        return order
    }, [vakter, nowSchedules])
    const colorFor = (userId: string) => personColor(colorOrder.indexOf(userId.toUpperCase()))

    const query = search.trim().toLowerCase()
    const isMe = (id?: string) => !!myId && id?.toUpperCase() === myId
    const displayed = vakter.filter(
        ({ model, people }) =>
            (!query || people.some((p) => p.name.toLowerCase().includes(query))) &&
            (!onlyMine || people.some((p) => isMe(p.id))) &&
            (filter === 'alle' || (filter === 'bytter' ? model.bytter.length > 0 : model.bistand.length > 0))
    )

    const withBytter = vakter.filter((v) => v.model.bytter.length > 0).length
    const withBistand = vakter.filter((v) => v.model.bistand.length > 0).length
    const byttetBort = vakter.reduce((acc, v) => acc + v.model.bytter.reduce((s, b) => s + (b.end - b.start), 0), 0)
    const toggleFilter = (next: Filter) => setFilter((f) => (f === next ? 'alle' : next))

    const ownerOf = (s: Schedules): Schedules | undefined =>
        isOrdinary(s)
            ? s
            : isBistand(s)
              ? groupSchedules.find((v) => isOrdinary(v) && (v.vakter ?? []).some((c) => c.id === s.id))
              : findVaktForBytte(s, groupSchedules)

    const selectFromTimeline = (s: Schedules) => {
        const owner = ownerOf(s)
        if (!owner) return
        if (!displayed.some((d) => d.vakt.id === owner.id)) {
            setFilter('alle')
            setOnlyMine(false)
            setSearch('')
        }
        setHighlightId(owner.id)
    }

    const deleteChange = async (id: string) => {
        try {
            const response = await fetch(`/api/delete_schedule?schedule_id=${id}`)
            if (!response.ok) throw new Error()
            setMessage({ variant: 'success', text: 'Endringen ble slettet.' })
            setReloadKey((k) => k + 1)
            return true
        } catch {
            setMessage({ variant: 'error', text: 'Klarte ikke å slette endringen. Prøv igjen.' })
            return false
        }
    }

    const download = async (url: string, filename: string) => {
        const ok = await downloadCalendar(url, filename)
        if (!ok) setMessage({ variant: 'error', text: 'Klarte ikke å laste ned kalenderen.' })
    }

    const isCurrentMonth = monthKey === thisMonth.format('YYYY-MM')
    const editingModel = editing ? vakter.find((v) => v.vakt.id === editing.id) : undefined
    const phone = group?.phone && group.phone !== '??' ? group.phone : null

    return (
        <div style={{ width: '100%' }}>
            {editing && editingModel && (
                <ChangeShiftModal
                    key={editing.id}
                    vakt={editing}
                    model={editingModel.model}
                    bytter={editingModel.bytter}
                    ownerColor={colorFor(editing.user_id)}
                    colorFor={colorFor}
                    now={now}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setHighlightId(editing.id)
                        setEditing(null)
                        setMessage({ variant: 'success', text: 'Endringen er lagret.' })
                        setReloadKey((k) => k + 1)
                    }}
                />
            )}

            <AvstemmingHeader
                title="Vaktlagets vakter"
                subtitle="Se hvem som har vakt, og registrer bytte eller bistand."
                badge={group ? { label: group.name, color: 'neutral' } : undefined}
                summary={[
                    {
                        label: `Vakter i ${month.format('MMMM')}`,
                        value: vakter.length.toLocaleString('no-NO'),
                        icon: <PersonGroupIcon />,
                        color: 'info',
                        title: 'Vis alle vakter',
                        onClick: () => setFilter('alle'),
                    },
                    {
                        label: 'Med bytter',
                        value: withBytter.toLocaleString('no-NO'),
                        icon: <RecycleIcon />,
                        color: withBytter > 0 ? 'warning' : 'neutral',
                        title: 'Vis bare vakter med bytter',
                        active: filter === 'bytter',
                        onClick: () => toggleFilter('bytter'),
                    },
                    {
                        label: 'Med bistand',
                        value: withBistand.toLocaleString('no-NO'),
                        icon: <FirstAidKitIcon />,
                        color: withBistand > 0 ? 'info' : 'neutral',
                        title: 'Vis bare vakter med bistand',
                        active: filter === 'bistand',
                        onClick: () => toggleFilter('bistand'),
                    },
                    {
                        label: 'Byttet bort',
                        value: formatHours(byttetBort),
                        icon: <ArrowsSquarepathIcon />,
                        color: 'meta-purple',
                        title: 'Timer av opprinnelige vakter som er byttet til andre denne måneden',
                    },
                ]}
                actions={
                    <ActionMenu>
                        <ActionMenu.Trigger>
                            <Button size="small" variant="secondary" icon={<ChevronDownIcon aria-hidden />} iconPosition="right">
                                <HStack as="span" gap="space-6" align="center" wrap={false}>
                                    <CalendarIcon aria-hidden />
                                    Kalender
                                </HStack>
                            </Button>
                        </ActionMenu.Trigger>
                        <ActionMenu.Content>
                            <ActionMenu.Group label="Last ned som .ics">
                                <ActionMenu.Item
                                    icon={<DownloadIcon aria-hidden />}
                                    disabled={!activeVaktlag}
                                    onSelect={() => download(`/api/group_calendar?group_id=${activeVaktlag}`, 'vaktlag.ics')}
                                >
                                    Hele {group?.name ?? 'vaktlaget'}
                                </ActionMenu.Item>
                                <ActionMenu.Item icon={<DownloadIcon aria-hidden />} onSelect={() => download('/api/my_calendar', 'mine-vakter.ics')}>
                                    Bare mine vakter
                                </ActionMenu.Item>
                            </ActionMenu.Group>
                        </ActionMenu.Content>
                    </ActionMenu>
                }
                footer={
                    <OnDutyNow
                        schedules={nowSchedules}
                        phone={phone}
                        colorFor={colorFor}
                        myId={myId}
                        loading={!nowData}
                        failed={nowData?.schedules === null}
                        onRetry={() => setReloadKey((k) => k + 1)}
                        now={now}
                    />
                }
                controls={
                    <>
                        <Select
                            label="Vaktlag"
                            hideLabel
                            size="small"
                            value={activeVaktlag}
                            onChange={(e) => {
                                setChosenVaktlag(e.target.value)
                                setFilter('alle')
                            }}
                            style={{ minWidth: 200 }}
                        >
                            {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.name}
                                </option>
                            ))}
                        </Select>
                        <HStack gap="space-4" align="center" wrap={false}>
                            <Button
                                size="small"
                                variant="tertiary"
                                data-color="neutral"
                                icon={<ChevronLeftIcon title="Forrige måned" />}
                                onClick={() => setSelected(month.clone().subtract(1, 'month').toDate())}
                            />
                            <MonthPicker {...monthpickerProps}>
                                <MonthPicker.Input {...inputProps} label="Måned" hideLabel size="small" />
                            </MonthPicker>
                            <Button
                                size="small"
                                variant="tertiary"
                                data-color="neutral"
                                icon={<ChevronRightIcon title="Neste måned" />}
                                onClick={() => setSelected(month.clone().add(1, 'month').toDate())}
                            />
                            {!isCurrentMonth && (
                                <Button size="small" variant="tertiary" onClick={() => setSelected(thisMonth.toDate())}>
                                    Denne måneden
                                </Button>
                            )}
                        </HStack>
                        <div style={{ width: 240, maxWidth: '100%' }}>
                            <Search
                                label="Søk etter person"
                                placeholder="Søk etter person"
                                size="small"
                                variant="simple"
                                value={search}
                                onChange={setSearch}
                            />
                        </div>
                    </>
                }
                controlsEnd={
                    <Switch size="small" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)}>
                        Bare mine vakter
                    </Switch>
                }
            />

            {message && (
                <Alert
                    variant={message.variant}
                    size="small"
                    closeButton
                    onClose={() => setMessage(null)}
                    style={{ marginBottom: 'var(--ax-space-16)' }}
                >
                    {message.text}
                </Alert>
            )}

            {groupSchedules.length > 0 && (
                <Box
                    background="raised"
                    borderColor="neutral-subtle"
                    borderWidth="1"
                    borderRadius="12"
                    padding="space-16"
                    style={{ marginBottom: 'var(--ax-space-16)' }}
                >
                    <HStack justify="space-between" align="center" gap="space-8">
                        <Heading size="xsmall" level="2">
                            Tidslinje for {month.format('MMMM YYYY')}
                        </Heading>
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Klikk på en vakt for å gå til den</Detail>
                    </HStack>
                    <div style={{ overflowX: 'auto' }}>
                        <ScheduleTimeline
                            schedules={groupSchedules.filter((s) => !query || s.user.name.toLowerCase().includes(query))}
                            onSelect={selectFromTimeline}
                            now={now}
                        />
                    </div>
                </Box>
            )}

            <VStack gap="space-12" style={{ marginBottom: 'var(--ax-space-32)' }}>
                <HStack justify="space-between" align="center">
                    <Heading size="small" level="2">
                        Vakter i {month.format('MMMM YYYY')}
                    </Heading>
                    {loading && monthData && <Loader size="small" title="Oppdaterer" />}
                </HStack>

                {loading && !monthData ? (
                    <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-24">
                        <HStack gap="space-8" align="center">
                            <Loader size="small" />
                            <BodyShort>Henter vakter …</BodyShort>
                        </HStack>
                    </Box>
                ) : monthFailed ? (
                    <Alert variant="error" size="small">
                        <VStack gap="space-8" align="start">
                            <BodyShort>Klarte ikke å hente vaktene for {month.format('MMMM YYYY')}.</BodyShort>
                            <Button size="small" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                                Prøv igjen
                            </Button>
                        </VStack>
                    </Alert>
                ) : displayed.length === 0 ? (
                    <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-24">
                        <VStack gap="space-8" align="start">
                            <BodyShort>
                                {vakter.length === 0 ? `Ingen vakter i ${month.format('MMMM YYYY')}.` : 'Ingen vakter matcher filtrene.'}
                            </BodyShort>
                            {vakter.length > 0 && (
                                <Button
                                    size="small"
                                    variant="tertiary"
                                    onClick={() => {
                                        setFilter('alle')
                                        setOnlyMine(false)
                                        setSearch('')
                                    }}
                                >
                                    Nullstill filtre
                                </Button>
                            )}
                        </VStack>
                    </Box>
                ) : (
                    displayed.map(({ vakt, bytter, model }) => (
                        <VaktCard
                            key={vakt.id}
                            ref={(el) => {
                                if (el) cardRefs.current.set(vakt.id, el)
                                else cardRefs.current.delete(vakt.id)
                            }}
                            vakt={vakt}
                            model={model}
                            bytter={bytter}
                            color={colorFor(vakt.user_id)}
                            isMine={isMe(vakt.user_id)}
                            myId={myId}
                            highlighted={highlightId === vakt.id}
                            onAddChange={() => setEditing(vakt)}
                            onDeleteChange={deleteChange}
                            now={now}
                            colorFor={colorFor}
                        />
                    ))
                )}
            </VStack>
        </div>
    )
}

export default VaktlagetsVakter
