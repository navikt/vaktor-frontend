import {
    Alert,
    BodyShort,
    Box,
    Button,
    DatePicker,
    Detail,
    Heading,
    HelpText,
    HGrid,
    HStack,
    Modal,
    Pagination,
    Select,
    Table,
    Tabs,
    Tag,
    ToggleGroup,
    useDatepicker,
    VStack,
} from '@navikt/ds-react'
import { ArrowUndoIcon, CalendarIcon, ClockDashedIcon, PersonGroupIcon, PlusIcon } from '@navikt/aksel-icons'
import { DateTime } from 'luxon'
import moment from 'moment'
import { useEffect, useState, Dispatch, ReactNode } from 'react'
import { useAuth } from '../context/AuthContext'
import { Schedules, User, Vaktlag } from '../types/types'
import { ADMIN_ROLES, hasAnyRole, hasRoleInGroup } from '../utils/roles'
import DatePickeroo from './MidlertidigeVaktperioder'
import PerioderOptions from './PerioderOptions'
import SchedulePreview from './SchedulePreview'
import BulkDeleteSchedules from './BulkDeleteSchedules'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext } from '@dnd-kit/sortable'
import { personColor } from '../utils/personColors'

const EXCLUDED_ROLE_ID = '0d20adfe-2eae-446a-ae1c-3502d7ff33c4'
const INACTIVE_ORDER_INDEX = 100
const RECENT_WINDOW_DAYS = 180
const HOURS = Array.from({ length: 24 }, (_, h) => h)

const PersonDot = ({ color }: { color: string }) => (
    <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
)

const createSchedule = async (
    users: User[],
    group: string,
    setResponse: Dispatch<any>,
    start_timestamp: number,
    end_timestamp: number,
    midlertidlig_vakt: boolean,
    rolloverDay: number,
    setResponseError: Dispatch<string>,
    rolloverTime: number
) => {
    var user_order = users.sort((a: User, b: User) => a.group_order_index! - b.group_order_index!).map((user: User) => user.id) // bare en liste med identer
    var url = `/api/create_schedule/?group_id=${group}&start_timestamp=${start_timestamp}&end_timestamp=${end_timestamp}&midlertidlig_vakt=${midlertidlig_vakt}&rolloverDay=${rolloverDay}&rolloverTime=${rolloverTime}`
    var fetchOptions = {
        method: 'POST',
        body: JSON.stringify(user_order),
    }

    await fetch(url, fetchOptions)
        .then(async (r) => {
            if (!r.ok) {
                const rText = await r.json()
                setResponseError(rText.detail)
                return []
            }
            return r.json()
        })
        .then((data: Schedules) => {
            setResponse(data)
        })
        .catch((error: Error) => {
            console.error(error.name, error.message)
            throw error /* <-- rethrow the error so consumer can still catch it */
        })
}

const createTempSchedule = async (
    user_id: string,
    group_id: string,
    start_timestamp: number,
    end_timestamp: number,
    setResponse: Dispatch<any>,
    setResponseError: Dispatch<string>
) => {
    var url = `/api/create_temp_schedule/?user_id=${user_id}&group_id=${group_id}&start_timestamp=${start_timestamp}&end_timestamp=${end_timestamp}&`
    console.log('createTempSchedule: ', user_id, start_timestamp, end_timestamp)
    var fetchOptions = {
        method: 'POST',
    }

    await fetch(url, fetchOptions)
        .then(async (r) => {
            if (!r.ok) {
                const rText = await r.json()
                setResponseError(rText.detail)
                return []
            }
            return r.json()
        })
        .then((data: Schedules) => {
            setResponse(data)
        })
        .catch((error: Error) => {
            console.error(error.name, error.message)
            throw error /* <-- rethrow the error so consumer can still catch it */
        })
}

const Card = ({ title, icon, aside, children }: { title: string; icon?: ReactNode; aside?: ReactNode; children: ReactNode }) => (
    <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-20">
        <VStack gap="space-16">
            <HStack justify="space-between" align="center" gap="space-8">
                <HStack gap="space-8" align="center">
                    {icon && (
                        <span aria-hidden style={{ display: 'flex', fontSize: 20, color: 'var(--ax-text-neutral-subtle)' }}>
                            {icon}
                        </span>
                    )}
                    <Heading level="2" size="small">
                        {title}
                    </Heading>
                </HStack>
                {aside}
            </HStack>
            {children}
        </VStack>
    </Box>
)

const weekLabel = (start: number, end: number) => {
    const a = moment(start * 1000).isoWeek()
    const b = moment(end * 1000).isoWeek()
    return a === b ? `Uke ${a}` : `Uke ${a}–${b}`
}

const isActiveMember = (u: User) => u.group_order_index !== INACTIVE_ORDER_INDEX && !u.roles.some((role) => role.id === EXCLUDED_ROLE_ID)

const ResultView = ({ schedules, error }: { schedules: Schedules[]; error: string }) => {
    const [page, setPage] = useState(1)
    const rowsPerPage = 10

    if (error !== '') {
        return (
            <VStack gap="space-16" style={{ maxWidth: 640, margin: 'var(--ax-space-32) auto' }}>
                <Alert variant="error">
                    Noe gikk galt da vaktene skulle opprettes.
                    <br />
                    <i>{error}</i>
                </Alert>
                <div>
                    <Button variant="secondary" onClick={() => window.location.reload()}>
                        Last inn siden på nytt
                    </Button>
                </div>
            </VStack>
        )
    }

    return (
        <VStack gap="space-16" style={{ maxWidth: 640, margin: 'var(--ax-space-32) auto' }}>
            <Alert variant="success">{schedules.length} vakter ble opprettet.</Alert>
            <Table size="small">
                <Table.Header>
                    <Table.Row>
                        <Table.HeaderCell scope="col">Navn</Table.HeaderCell>
                        <Table.HeaderCell scope="col">Uke</Table.HeaderCell>
                        <Table.HeaderCell scope="col">Periode</Table.HeaderCell>
                    </Table.Row>
                </Table.Header>
                <Table.Body>
                    {schedules.slice((page - 1) * rowsPerPage, page * rowsPerPage).map((schedule) => (
                        <Table.Row key={schedule.id ?? `${schedule.user_id}-${schedule.start_timestamp}`}>
                            <Table.HeaderCell scope="row">{schedule.user.name}</Table.HeaderCell>
                            <Table.DataCell>{weekLabel(schedule.start_timestamp, schedule.end_timestamp)}</Table.DataCell>
                            <Table.DataCell style={{ fontVariantNumeric: 'tabular-nums' }}>
                                {moment.unix(schedule.start_timestamp).format('DD.MM.YY HH:mm')} –{' '}
                                {moment.unix(schedule.end_timestamp).format('DD.MM.YY HH:mm')}
                            </Table.DataCell>
                        </Table.Row>
                    ))}
                </Table.Body>
            </Table>
            {schedules.length > rowsPerPage && (
                <Pagination page={page} onPageChange={setPage} count={Math.ceil(schedules.length / rowsPerPage)} size="small" />
            )}
            <div>
                <Button onClick={() => window.location.reload()}>Tilbake til vaktperioder</Button>
            </div>
        </VStack>
    )
}

const Vaktperioder = () => {
    const { user } = useAuth()
    const [itemData, setItemData] = useState<User[]>([])
    const [savedOrder, setSavedOrder] = useState<Map<string, number> | null>(null)
    const [rotationApplied, setRotationApplied] = useState(false)
    const [recentVakter, setRecentVakter] = useState<Schedules[]>([])
    const [recentFor, setRecentFor] = useState('')
    const [colorOrder, setColorOrder] = useState<string[]>([])
    const [reloadKey, setReloadKey] = useState(0)
    const [response, setResponse] = useState([])
    const [responseError, setResponseError] = useState('')
    const [loading, setLoading] = useState(false)
    const [isMidlertidlig, setIsMidlertidlig] = useState(true)
    const [rolloverDay, setRolloverDay] = useState<number>(2)
    const [rolloverTime, setRolloverTime] = useState<number>(12)
    const [endTimestamp, setEndTimestamp] = useState<number>(0)

    const [open, setOpen] = useState(false)
    const [activeTab, setActiveTab] = useState('opprett')

    const manageableGroups: Vaktlag[] = hasAnyRole(user, ADMIN_ROLES)
        ? (user.groups ?? [])
        : (user.groups ?? []).filter((group) => hasRoleInGroup(user, group.id, ['vaktsjef', 'leveranseleder']))
    const [selectedVaktlag, setSelctedVaktlag] = useState(manageableGroups[0]?.id ?? '')
    const activeVaktlag = manageableGroups.some((g) => g.id === selectedVaktlag) ? selectedVaktlag : (manageableGroups[0]?.id ?? '')
    const [lastVakt, setLastVakt] = useState<Schedules | undefined>()
    const [startTimestamp, setStartTimestamp] = useState<number>(0)

    const today = new Date()
    const { selectedDay } = useDatepicker({
        fromDate: new Date('Jan 01 2023'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected: today,
    })

    const {
        datepickerProps: endDatepickerProps,
        inputProps: endInputProps,
        selectedDay: selectedEndDay,
        setSelected: setSelectedEnd,
    } = useDatepicker({
        fromDate: new Date('Jan 01 2023'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected: today,
    })

    const {
        datepickerProps: startDatepickerProps,
        inputProps: startInputProps,
        selectedDay: selectedStartDay,
        setSelected: setSelectedStart,
    } = useDatepicker({
        fromDate: new Date('Jan 01 2023'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected: today,
    })

    const memberOptions = (members: User[]) =>
        members.map((member, index) => {
            if (member.group_order_index === undefined) {
                member.group_order_index = index + 1
            }
            member.id = member.id.toUpperCase()
            return (
                <option key={member.id} value={JSON.stringify({ name: member.name, user_id: member.id })}>
                    {member.name}
                </option>
            )
        })

    const [forms, setForms] = useState([
        {
            name: '',
            user_id: '',
            group: '',
            fromDate: 0,
            fromTime: 0,
            toDate: 0,
            toTime: 0,
        },
    ])

    const handleSubmit = (e: { preventDefault: () => void }) => {
        e.preventDefault()
        forms.forEach((form) => {
            if (form.user_id !== '' && form.fromDate !== 0 && form.toDate !== 0) {
                createTempSchedule(form.user_id, form.group, form.fromDate + form.fromTime, form.toDate + form.toTime, setResponse, setResponseError)
            }
        })
        setOpen(true)
    }

    const handleAddForm = () => {
        setForms([...forms, { name: '', user_id: '', group: '', fromDate: 0, fromTime: 0, toDate: 0, toTime: 0 }])
    }

    const handleChildProps = (index: any, dateProps: any) => {
        const newForms = [...forms]
        newForms[index].fromDate = dateProps.from
        newForms[index].toDate = dateProps.to
        setForms(newForms)
    }

    const validForms = forms.filter((f) => f.user_id !== '' && f.fromDate !== 0 && f.toDate !== 0)

    useEffect(() => {
        if (selectedEndDay) {
            setEndTimestamp(selectedEndDay.getTime() / 1000)
        }
    }, [selectedEndDay])

    useEffect(() => {
        if (selectedStartDay && !lastVakt) {
            setStartTimestamp(selectedStartDay.getTime() / 1000)
        }
    }, [selectedStartDay, lastVakt])

    useEffect(() => {
        if (lastVakt) {
            setStartTimestamp(lastVakt.end_timestamp)
            setSelectedStart(new Date(lastVakt.end_timestamp * 1000))
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lastVakt])

    useEffect(() => {
        if (startTimestamp > 0) {
            setSelectedEnd(new Date((startTimestamp + 28 * 24 * 60 * 60) * 1000))
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startTimestamp])

    useEffect(() => {
        if (!activeVaktlag) return
        let cancelled = false
        const now = Math.floor(Date.now() / 1000)
        const parse = async (res: Response, label: string) => {
            if (!res.ok) return null
            return res.json().catch((error) => {
                console.error(`Error parsing JSON from '${label}': ${error.message}`)
                return null
            })
        }

        Promise.all([
            fetch(`/api/get_my_groupmembers?group_id=${activeVaktlag}`).then((r) => parse(r, 'membersRes')),
            fetch(`/api/last_schedule?group_id=${activeVaktlag}`).then((r) => parse(r, 'scheduleRes')),
            fetch(`/api/group_schedules_with_limit?start_timestamp=${now - RECENT_WINDOW_DAYS * 86400}&end_timestamp=${now + 730 * 86400}`)
                .then((r) => parse(r, 'recentRes'))
                .catch(() => null),
        ])
            .then(([groupMembersJson, lastVaktJson, recentJson]) => {
                if (cancelled) return
                const recent: Schedules[] = (Array.isArray(recentJson) ? (recentJson as Schedules[]) : [])
                    .filter((s) => s.group_id === activeVaktlag && s.type === 'ordinær vakt')
                    .sort((a, b) => a.start_timestamp - b.start_timestamp)

                const members: User[] = (Array.isArray(groupMembersJson) ? (groupMembersJson as User[]) : [])
                    .filter((member) => member.role !== 'leveranseleder')
                    .filter((member) => hasRoleInGroup(member, activeVaktlag, ['vakthaver', 'vaktsjef']))
                    .sort((a, b) => a.group_order_index! - b.group_order_index!)

                const lastStart = new Map<string, number>()
                recent.forEach((s) => lastStart.set(s.user_id.toUpperCase(), s.start_timestamp))
                const active = members.filter(isActiveMember)
                const useRotation = active.some((m) => lastStart.has(m.id.toUpperCase()))

                setSavedOrder(new Map(members.map((m) => [m.ressursnummer, m.group_order_index ?? 0])))
                if (useRotation) {
                    const rotated = [...active].sort(
                        (a, b) =>
                            (lastStart.get(a.id.toUpperCase()) ?? Number.MAX_SAFE_INTEGER) -
                                (lastStart.get(b.id.toUpperCase()) ?? Number.MAX_SAFE_INTEGER) || a.group_order_index! - b.group_order_index!
                    )
                    const position = new Map(rotated.map((m, i) => [m.ressursnummer, i + 1]))
                    setItemData(members.map((m) => (position.has(m.ressursnummer) ? { ...m, group_order_index: position.get(m.ressursnummer) } : m)))
                    setColorOrder(rotated.map((m) => m.id.toUpperCase()))
                } else {
                    setItemData(members)
                    setColorOrder(active.map((m) => m.id.toUpperCase()))
                }
                setRotationApplied(useRotation)
                setRecentVakter(recent)
                setRecentFor(activeVaktlag)
                setIsMidlertidlig(user.groups.find((group) => group.id === activeVaktlag)?.type === 'Midlertidlig')
                const latest: Schedules | undefined = lastVaktJson?.end_timestamp ? lastVaktJson : undefined
                setLastVakt(latest)
                const lastRegular = latest?.type === 'ordinær vakt' ? latest : recent[recent.length - 1]
                const lastRollover = lastRegular && DateTime.fromSeconds(lastRegular.end_timestamp, { zone: 'Europe/Oslo' })
                const day = lastRollover ? lastRollover.weekday - 1 : 2
                const hour = lastRollover ? lastRollover.hour : 12
                const supportedRollover =
                    lastRollover && lastRollover.minute === 0 && lastRollover.second === 0 && [0, 2].includes(day) && [0, 7, 8, 12].includes(hour)
                setRolloverDay(supportedRollover ? day : 2)
                setRolloverTime(supportedRollover ? hour : 12)
                setLoading(false)
            })
            .catch((error) => {
                console.error(`Error fetching data: ${error.message}`)
            })
        return () => {
            cancelled = true
        }
    }, [user, activeVaktlag, reloadKey])

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        })
    )

    const orderedActive = itemData.filter(isActiveMember).sort((a, b) => a.group_order_index! - b.group_order_index!)
    const activeIds = orderedActive.map((member) => member.ressursnummer)

    const colorFor = (userId: string) => {
        const i = colorOrder.indexOf(userId.toUpperCase())
        return personColor(i)
    }

    const nameFor = (userId: string) =>
        itemData.find((m) => m.id.toUpperCase() === userId.toUpperCase())?.name ??
        recentVakter.find((s) => s.user_id.toUpperCase() === userId.toUpperCase())?.user.name ??
        userId

    const lastStartByUser = new Map<string, Schedules>()
    recentVakter.forEach((s) => lastStartByUser.set(s.user_id.toUpperCase(), s))

    const handleDragEnd = (event: any) => {
        const { active, over } = event
        if (!over || active.id === over.id) return

        const activeIndex = activeIds.indexOf(active.id)
        const overIndex = activeIds.indexOf(over.id)

        if (activeIndex !== -1 && overIndex !== -1) {
            const newActiveIds = arrayMove(activeIds, activeIndex, overIndex)
            const updated = itemData.map((member) => {
                const newIndex = newActiveIds.indexOf(member.ressursnummer)
                return newIndex !== -1 ? { ...member, group_order_index: newIndex + 1 } : member
            })
            setItemData(updated)
        }
    }

    const restoreSavedOrder = () => {
        if (!savedOrder) return
        setItemData(itemData.map((m) => (savedOrder.has(m.ressursnummer) ? { ...m, group_order_index: savedOrder.get(m.ressursnummer) } : m)))
        setRotationApplied(false)
    }

    const effectiveStart = startTimestamp || (selectedDay ? selectedDay.getTime() / 1000 : 0)
    const setEndWeeks = (weeks: number) => {
        if (effectiveStart > 0) setSelectedEnd(new Date((effectiveStart + weeks * 7 * 86400) * 1000))
    }

    if (manageableGroups.length === 0) {
        return (
            <Alert variant="info" style={{ marginTop: '2vh' }}>
                Du er ikke vaktsjef eller leveranseleder i noen vaktlag, og kan derfor ikke opprette vaktperioder.
            </Alert>
        )
    }

    if (response.length !== 0 || responseError !== '') {
        if (isMidlertidlig) {
            return (
                <Modal
                    open={open}
                    header={{ heading: responseError ? 'Noe gikk galt' : 'Vakter opprettet', size: 'small' }}
                    width="small"
                    onClose={() => {
                        setOpen(false)
                        setResponse([])
                        setForms([])
                        setResponseError('')
                        window.location.reload()
                    }}
                >
                    <Modal.Body>
                        {responseError ? (
                            <Alert variant="error">{responseError}</Alert>
                        ) : (
                            <VStack gap="space-8">
                                {validForms.map((form, i) => (
                                    <BodyShort key={i} size="small">
                                        <b>{form.name}</b> · {moment.unix(form.fromDate + form.fromTime).format('DD.MM.YY HH:mm')} –{' '}
                                        {moment.unix(form.toDate + form.toTime).format('DD.MM.YY HH:mm')}
                                    </BodyShort>
                                ))}
                            </VStack>
                        )}
                    </Modal.Body>
                </Modal>
            )
        }
        return <ResultView schedules={response} error={responseError} />
    }

    const selectedGroup = manageableGroups.find((g) => g.id === activeVaktlag)
    const lastRecent = recentVakter.slice(-8)
    const nextUp = orderedActive[0]

    const recentCard = (
        <Card title="Siste vakter" icon={<ClockDashedIcon />}>
            {lastRecent.length === 0 ? (
                <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                    Ingen vakter i vaktlaget de siste {RECENT_WINDOW_DAYS} dagene.
                </BodyShort>
            ) : (
                <VStack as="ol" gap="space-4" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {lastRecent.map((s, i) => {
                        const isLast = i === lastRecent.length - 1
                        return (
                            <HStack
                                as="li"
                                key={s.id}
                                justify="space-between"
                                align="center"
                                gap="space-8"
                                wrap={false}
                                style={{
                                    padding: 'var(--ax-space-6) var(--ax-space-12)',
                                    borderRadius: 'var(--ax-radius-8)',
                                    borderLeft: `4px solid ${colorFor(s.user_id)}`,
                                    background: isLast ? 'var(--ax-bg-accent-soft)' : 'var(--ax-bg-neutral-soft)',
                                }}
                            >
                                <HStack gap="space-12" align="center" wrap={false} style={{ minWidth: 0 }}>
                                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)', width: 52, flexShrink: 0 }}>
                                        Uke {moment.unix(s.start_timestamp).isoWeek()}
                                    </Detail>
                                    <PersonDot color={colorFor(s.user_id)} />
                                    <BodyShort
                                        size="small"
                                        weight={isLast ? 'semibold' : undefined}
                                        style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                    >
                                        {s.user.name}
                                    </BodyShort>
                                </HStack>
                                <HStack gap="space-8" align="center" wrap={false}>
                                    <Detail
                                        style={{ color: 'var(--ax-text-neutral-subtle)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                                    >
                                        {moment.unix(s.start_timestamp).format('DD.MM')}–{moment.unix(s.end_timestamp).format('DD.MM')}
                                    </Detail>
                                    {isLast && (
                                        <Tag size="xsmall" variant="moderate" data-color="accent">
                                            Siste
                                        </Tag>
                                    )}
                                </HStack>
                            </HStack>
                        )
                    })}
                </VStack>
            )}
            {!isMidlertidlig && nextUp && lastRecent.length > 0 && (
                <HStack gap="space-6" align="center">
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Neste i tur:</Detail>
                    <HStack gap="space-6" align="center">
                        <PersonDot color={colorFor(nextUp.id)} />
                        <BodyShort size="small" weight="semibold">
                            {nextUp.name}
                        </BodyShort>
                    </HStack>
                </HStack>
            )}
        </Card>
    )

    const periodCard = (
        <Card title="Periode" icon={<CalendarIcon />}>
            <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                {lastVakt
                    ? `Nye vakter fortsetter fra siste vakt, som slutter ${moment.unix(lastVakt.end_timestamp).format('dddd D. MMMM [kl.] HH:mm')}.`
                    : 'Ingen eksisterende vakter i vaktlaget. Velg startdato for den første perioden.'}
            </BodyShort>
            <HGrid columns={{ xs: 1, sm: 2 }} gap="space-16">
                <DatePicker {...startDatepickerProps}>
                    <DatePicker.Input {...startInputProps} label="Fra" disabled={!!lastVakt} />
                </DatePicker>
                <VStack gap="space-6">
                    <DatePicker {...endDatepickerProps}>
                        <DatePicker.Input {...endInputProps} label="Til" />
                    </DatePicker>
                    <HStack gap="space-4">
                        {[4, 8, 12].map((weeks) => (
                            <Button
                                key={weeks}
                                size="xsmall"
                                variant="secondary"
                                data-color="neutral"
                                type="button"
                                onClick={() => setEndWeeks(weeks)}
                            >
                                +{weeks} uker
                            </Button>
                        ))}
                    </HStack>
                </VStack>
                <Select label="Dag for vaktbytte" onChange={(e) => setRolloverDay(Number(e.target.value))} value={String(rolloverDay)}>
                    <option value="0">Mandag</option>
                    <option value="2">Onsdag</option>
                </Select>
                <Select label="Tid for vaktbytte" onChange={(e) => setRolloverTime(Number(e.target.value))} value={String(rolloverTime)}>
                    <option value="0">00:00</option>
                    <option value="7">07:00</option>
                    <option value="8">08:00</option>
                    <option value="12">12:00</option>
                </Select>
            </HGrid>
        </Card>
    )

    const orderCard = (
        <Card
            title="Rekkefølge"
            icon={<PersonGroupIcon />}
            aside={
                <HelpText title="Hvordan virker rekkefølgen?">
                    Den som står øverst, får første vakt når nye perioder genereres. Dra og slipp radene for å endre rekkefølgen.
                </HelpText>
            }
        >
            {rotationApplied ? (
                <Alert variant="info" size="small">
                    <HStack justify="space-between" align="center" gap="space-8">
                        <span>Rekkefølgen fortsetter rotasjonen fra de siste vaktene.</span>
                        <Button size="xsmall" variant="tertiary" icon={<ArrowUndoIcon aria-hidden />} onClick={restoreSavedOrder}>
                            Bruk lagret rekkefølge
                        </Button>
                    </HStack>
                </Alert>
            ) : null}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <Table size="small">
                    <Table.Header>
                        <Table.Row>
                            <Table.HeaderCell scope="col" style={{ width: 64 }}>
                                #
                            </Table.HeaderCell>
                            <Table.HeaderCell scope="col">Navn</Table.HeaderCell>
                            <Table.HeaderCell scope="col">Sist på vakt</Table.HeaderCell>
                            <Table.HeaderCell scope="col">Rolle</Table.HeaderCell>
                            <Table.HeaderCell scope="col" aria-label="Fjern" />
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        <SortableContext items={activeIds}>
                            {orderedActive.map((member, idx) => (
                                <PerioderOptions
                                    member={member}
                                    key={member.ressursnummer}
                                    itemData={itemData}
                                    setItemData={setItemData}
                                    index={idx}
                                    lastVakt={lastStartByUser.get(member.id.toUpperCase())}
                                    color={colorFor(member.id)}
                                />
                            ))}
                        </SortableContext>
                    </Table.Body>
                </Table>
            </DndContext>
            <HStack justify="end">
                <SchedulePreview
                    groupId={activeVaktlag}
                    userIds={itemData
                        .filter((member) => member.group_order_index !== INACTIVE_ORDER_INDEX)
                        .sort((a, b) => a.group_order_index! - b.group_order_index!)
                        .map((member) => member.id)}
                    users={Object.fromEntries(itemData.map((member) => [member.id.toUpperCase(), member.name]))}
                    startTimestamp={effectiveStart}
                    endTimestamp={endTimestamp}
                    rolloverDay={rolloverDay}
                    rolloverTime={rolloverTime}
                    disabled={response.length !== 0 || endTimestamp == 0 || recentFor !== activeVaktlag}
                    colorFor={colorFor}
                    onConfirm={() => {
                        createSchedule(
                            itemData.filter((member) => member.group_order_index !== INACTIVE_ORDER_INDEX),
                            activeVaktlag,
                            setResponse,
                            effectiveStart,
                            endTimestamp,
                            isMidlertidlig,
                            rolloverDay,
                            setResponseError,
                            rolloverTime
                        )
                    }}
                />
            </HStack>
        </Card>
    )

    const tempCard = (
        <Card title="Midlertidige vakter" icon={<CalendarIcon />}>
            <VStack gap="space-12">
                {forms.map((form, index) => (
                    <Box key={index} background="neutral-soft" borderRadius="8" padding="space-16">
                        <VStack gap="space-12">
                            <HStack justify="space-between" align="center">
                                <Detail weight="semibold">Vakt {index + 1}</Detail>
                            </HStack>
                            <Select
                                label="Vakthaver"
                                defaultValue=""
                                onChange={(e) => {
                                    const newForms = [...forms]
                                    const selectJson = JSON.parse(e.target.value)
                                    newForms[index].name = selectJson.name
                                    newForms[index].user_id = selectJson.user_id
                                    newForms[index].group = activeVaktlag
                                    setForms(newForms)
                                }}
                            >
                                <option value="" disabled>
                                    Velg vakthaver
                                </option>
                                {memberOptions(itemData)}
                            </Select>
                            <HStack gap="space-16" align="end" wrap>
                                <DatePickeroo index={index} handleChildProps={handleChildProps} />
                                <Select
                                    label="Fra kl."
                                    defaultValue={0}
                                    onChange={(e) => {
                                        const newForms = [...forms]
                                        newForms[index].fromTime = Number(e.target.value) * 3600
                                        setForms(newForms)
                                    }}
                                >
                                    {HOURS.map((h) => (
                                        <option key={h} value={h}>
                                            {String(h).padStart(2, '0')}:00
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    label="Til kl."
                                    defaultValue={0}
                                    onChange={(e) => {
                                        const newForms = [...forms]
                                        newForms[index].toTime = Number(e.target.value) * 3600
                                        setForms(newForms)
                                    }}
                                >
                                    {HOURS.map((h) => (
                                        <option key={h} value={h}>
                                            {String(h).padStart(2, '0')}:00
                                        </option>
                                    ))}
                                </Select>
                            </HStack>
                        </VStack>
                    </Box>
                ))}
                <div>
                    <Button variant="secondary" size="small" icon={<PlusIcon aria-hidden />} onClick={handleAddForm}>
                        Legg til vakt
                    </Button>
                </div>
            </VStack>
            {validForms.length > 0 && (
                <Table size="small">
                    <Table.Header>
                        <Table.Row>
                            <Table.HeaderCell scope="col">Navn</Table.HeaderCell>
                            <Table.HeaderCell scope="col">Fra</Table.HeaderCell>
                            <Table.HeaderCell scope="col">Til</Table.HeaderCell>
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {validForms.map((form, i) => (
                            <Table.Row key={i}>
                                <Table.DataCell>{form.name}</Table.DataCell>
                                <Table.DataCell>{moment.unix(form.fromDate + form.fromTime).format('DD.MM.YYYY [kl.] HH:mm')}</Table.DataCell>
                                <Table.DataCell>{moment.unix(form.toDate + form.toTime).format('DD.MM.YYYY [kl.] HH:mm')}</Table.DataCell>
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table>
            )}
            <HStack justify="end">
                <Button onClick={handleSubmit} disabled={validForms.length === 0}>
                    Opprett {validForms.length > 0 ? validForms.length : ''} {validForms.length === 1 ? 'vakt' : 'vakter'}
                </Button>
            </HStack>
        </Card>
    )

    return (
        <VStack gap="space-16" style={{ width: '100%', marginBottom: 'var(--ax-space-32)' }}>
            <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-20">
                <HStack justify="space-between" align="center" gap="space-16" wrap>
                    <VStack gap="space-4">
                        <HStack gap="space-12" align="center">
                            <Heading level="1" size="large">
                                Vaktperioder
                            </Heading>
                            {selectedGroup && (
                                <Tag size="small" variant="moderate" data-color={isMidlertidlig ? 'meta-purple' : 'info'}>
                                    {isMidlertidlig ? 'Midlertidig vaktlag' : 'Fast rotasjon'}
                                </Tag>
                            )}
                        </HStack>
                        <BodyShort style={{ color: 'var(--ax-text-neutral-subtle)' }}>Generer nye vaktperioder for vaktlaget ditt.</BodyShort>
                    </VStack>
                    {manageableGroups.length > 1 ? (
                        manageableGroups.length <= 4 ? (
                            <ToggleGroup size="small" value={activeVaktlag} onChange={(e) => setSelctedVaktlag(e)} aria-label="Vaktlag">
                                {manageableGroups.map((group) => (
                                    <ToggleGroup.Item key={group.id} value={group.id} label={group.name} />
                                ))}
                            </ToggleGroup>
                        ) : (
                            <Select label="Vaktlag" hideLabel size="small" value={activeVaktlag} onChange={(e) => setSelctedVaktlag(e.target.value)}>
                                {manageableGroups.map((group) => (
                                    <option key={group.id} value={group.id}>
                                        {group.name}
                                    </option>
                                ))}
                            </Select>
                        )
                    ) : (
                        <Tag size="medium" variant="outline" data-color="neutral">
                            {selectedGroup?.name}
                        </Tag>
                    )}
                </HStack>
            </Box>

            <Tabs value={activeTab} onChange={setActiveTab}>
                <Tabs.List>
                    <Tabs.Tab value="opprett" label="Opprett vakter" />
                    <Tabs.Tab value="administrer" label="Administrer vakter" />
                </Tabs.List>

                <Tabs.Panel value="opprett" style={{ paddingTop: 'var(--ax-space-16)' }}>
                    {loading ? null : isMidlertidlig ? (
                        <HGrid columns={{ xs: 1, lg: 'minmax(0, 2fr) minmax(0, 1fr)' }} gap="space-16" align="start">
                            {tempCard}
                            {recentCard}
                        </HGrid>
                    ) : (
                        <HGrid columns={{ xs: 1, lg: 'minmax(0, 2fr) minmax(0, 1fr)' }} gap="space-16" align="start">
                            <VStack gap="space-16">
                                {periodCard}
                                {orderCard}
                            </VStack>
                            {recentCard}
                        </HGrid>
                    )}
                </Tabs.Panel>

                <Tabs.Panel value="administrer" style={{ paddingTop: 'var(--ax-space-16)' }}>
                    <div>
                        <BulkDeleteSchedules
                            key={activeVaktlag}
                            groupId={activeVaktlag}
                            schedules={recentFor === activeVaktlag ? recentVakter : []}
                            colorFor={colorFor}
                            nameFor={nameFor}
                            onDeleted={() => setReloadKey((k) => k + 1)}
                            onGenerate={() => setActiveTab('opprett')}
                        />
                    </div>
                </Tabs.Panel>
            </Tabs>
        </VStack>
    )
}

export default Vaktperioder
