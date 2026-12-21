import {
    MonthPicker,
    useMonthpicker,
    Search,
    Select,
    Button,
    Modal,
    Chips,
    Detail,
    BodyShort,
    Alert,
    UNSAFE_Combobox,
    TextField,
    ToggleGroup,
    Tag,
} from '@navikt/ds-react'
import { useRouter } from 'next/router'
import moment from 'moment'
import { Dispatch, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import ScheduleTimeline from './utils/ScheduleTimeline'
import { useTheme } from '../context/ThemeContext'
import { Schedules, OverlappingSchedule } from '../types/types'
import AvstemmingBoard from './utils/AvstemmingBoard'
import { GroupBy, WAITING_FOR_CALCULATION } from '../utils/avstemming'
import EndreVaktButton from './utils/AdminAdjustDate'
import VarsleModal from './VarsleModal'
import ErrorModal from './utils/ErrorModal'
import AuditModal from './AuditModal'
import { hasAnyRole } from '../utils/roles'
import { clusterDoubleShifts } from '../utils/doubleShiftClustering'
import {
    ArrowCirclepathIcon,
    ArrowsCirclepathIcon,
    BellIcon,
    CalendarIcon,
    EyeIcon,
    FileExportIcon,
    PlusMinusSlashIcon,
    SackKronerIcon,
} from '@navikt/aksel-icons'
import { usePr28File } from './utils/usePr28File'
import AvstemmingHeader, { formatKr } from './utils/AvstemmingHeader'

const STATUS_OPTIONS = [
    { value: 0, label: 'Trenger godkjenning' },
    { value: 1, label: 'Godkjent av ansatt' },
    { value: 2, label: 'Venter på utregning' },
    { value: 3, label: 'Godkjent av vaktsjef' },
    { value: 4, label: 'Godkjent av BDM' },
    { value: 5, label: 'Overført til lønn' },
    { value: 6, label: 'Venter på utregning av diff' },
    { value: 7, label: 'Utregning fullført med diff' },
    { value: 8, label: 'Overført til lønn etter rekjøring' },
    { value: -1, label: 'Ikke overført lønn' },
]

type Scope = 'maned' | 'ikke_utbetalt'
type SortBy = 'dato' | 'koststed' | 'gruppe'
type SluttetFilter = 'alle' | 'sluttet' | 'ikke'
type Query = Record<string, string | string[] | undefined>

const POLL_INTERVAL_MS = 15_000
const POLL_WINDOW_MS = 5 * 60_000
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const queryValues = (q: Query, key: string): string[] => ([] as string[]).concat(q[key] ?? [])
const queryString = (q: Query, key: string): string => queryValues(q, key)[0] ?? ''

const serializeQuery = (q: Query) => {
    const params = new URLSearchParams()
    Object.keys(q)
        .sort()
        .forEach((k) => queryValues(q, k).forEach((v) => params.append(k, v)))
    return params.toString()
}

const toMonthParam = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const fromMonthParam = (s: string): Date | undefined => {
    const m = s.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : undefined
}

// Diffen som havner i diff-fila: kun status-7-vakter med ≥2 kostberegninger (siste − nest siste etter order_id).
const getFileDiff = (schedule: Schedules): number | null => {
    if (!schedule || !Array.isArray(schedule.cost) || schedule.cost.length < 2 || schedule.approve_level !== 7) return null
    const costs = [...schedule.cost].sort((a, b) => Number(a.order_id) - Number(b.order_id))
    return (Number(costs[costs.length - 1].total_cost) || 0) - (Number(costs[costs.length - 2].total_cost) || 0)
}

const FILENAME_REGEX_MANED =
    /^((?:Diff|ordinary|rest)\s)?(?:[Oo]verført til lønn ved fil|Sendt til utbetaling ved fil): (vaktor_)?(\w{3}-\d{2}-\d{4}(?:-[a-zA-Z]+)*)\.txt(?: - Vaktor Lonn)?$/
const FILENAME_REGEX_IKKE_UTBETALT =
    /(Diff )?([Oo]verført til lønn ved fil|Sendt til utbetaling ved fil): (\w{3}-\d{2}-\d{4})(-[a-zA-Z]+(?:-diff)?)?\.txt( - Vaktor Lonn)?/

const extractFilename = (scope: Scope, action: string): string | null => {
    if (scope === 'maned') {
        const match = action.match(FILENAME_REGEX_MANED)
        return match ? `${match[2] || ''}${match[3]}.txt`.trim() : null
    }
    const match = action.match(FILENAME_REGEX_IKKE_UTBETALT)
    return match ? `${match[3]}${match[4] || ''}.txt`.trim() : null
}

const monthKey = (s: Schedules) => moment(s.start_timestamp * 1000).format('YYYY-MM')
const monthLabel = (s: Schedules) => {
    const label = moment(s.start_timestamp * 1000).format('MMMM YYYY')
    return label.charAt(0).toUpperCase() + label.slice(1)
}

const AvstemmingOkonomi = () => {
    const { user } = useAuth()
    const { theme } = useTheme()
    const isDarkMode = theme === 'dark'
    const isAdmin = hasAnyRole(user, ['admin'])

    const [itemData, setItemData] = useState<Schedules[]>([])
    const [loading, setLoading] = useState(false)
    const [isLoading, setIsLoading] = useState(false)

    const [groupNames, setGroupNames] = useState<string[]>([])
    const [distinctFilenames, setDistinctFilenames] = useState<string[]>([])
    const [selectedFilename, setSelectedFilename] = useState<string>('')

    const [response, setResponse] = useState([])
    const [responseError, setResponseError] = useState('')

    const [actionReason, setActionReason] = useState<number>(0)
    const [reberegningError, setReberegningError] = useState<string | null>(null)

    const [openState, setOpenState] = useState<boolean>(false)

    const [searchText, setSearchText] = useState('')
    const searchFilter = searchText.toLowerCase()
    const [searchFilterGroup, setSearchFilterGroup] = useState('')
    const [searchFilterActions, setSearchFilterActions] = useState<string[]>([])

    const [FilterOnDoubleSchedules, setFilterOnDoubleSchedules] = useState(false)
    const [FilterExternal, setFilterExternal] = useState(false)
    const [sortBy, setSortBy] = useState<SortBy>('gruppe')
    const [searchFilterKoststed, setSearchFilterKoststed] = useState('')
    const [minDiffFilter, setMinDiffFilter] = useState<number | ''>('')
    const lastQueryRef = useRef('')

    const router = useRouter()
    const urlQueryKey = serializeQuery(router.query)
    const writtenQueryRef = useRef<string | null>(null)
    const observedQueryRef = useRef<string | null>(null)
    const today = new Date()
    const currentYear = today.getFullYear()
    const [selectedYear, setSelectedYear] = useState<number>(currentYear)
    const yearOptions = useMemo(() => Array.from({ length: currentYear - 2022 + 1 }, (_, i) => currentYear - i), [currentYear])
    const [FilterExcludeCurrentMonth, setFilterExcludeCurrentMonth] = useState(false)
    const [FilterNegativeDiff, setFilterNegativeDiff] = useState(false)
    const [sluttetFilter, setSluttetFilter] = useState<SluttetFilter>('alle')
    const [limit500, setLimit500] = useState(false)

    const [hydrated, setHydrated] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)
    const [refreshing, setRefreshing] = useState(false)
    const [periodLastUpdated, setPeriodLastUpdated] = useState<Date | null>(null)
    const [pollUntil, setPollUntil] = useState<number | null>(null)
    const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

    const canSeeUnpaid = hasAnyRole(user, ['okonomi', 'admin'])
    const scope: Scope = canSeeUnpaid && router.query.visning === 'ikke-utbetalt' ? 'ikke_utbetalt' : 'maned'
    const canRemind = isAdmin || scope === 'ikke_utbetalt'

    const [idSearchQuery, setIdSearchQuery] = useState('')
    const [idSearchResult, setIdSearchResult] = useState<{ query: string; schedules: Schedules[]; updatedAt: Date } | null>(null)
    const [idSearchLoading, setIdSearchLoading] = useState(false)
    const [idSearchError, setIdSearchError] = useState<string | null>(null)
    const isIdSearchActive = idSearchQuery !== ''
    const idSearchData = idSearchResult?.query === idSearchQuery ? idSearchResult : null
    const lastUpdated = isIdSearchActive ? (idSearchData?.updatedAt ?? null) : periodLastUpdated
    const isRefreshingView = isIdSearchActive ? idSearchLoading : refreshing
    const isLoadingView = !isIdSearchActive && loading

    // Admin-only state
    const [selectedSchedule, setSchedule] = useState<Schedules>()
    const [isOpen, setIsOpen] = useState<boolean>(false)
    const [isAuditOpen, setIsAuditOpen] = useState<boolean>(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [varsleModalOpen, setVarsleModalOpen] = useState(false)

    const showErrorModal = (message: string) => setErrorMessage(message)
    const pr28 = usePr28File((data) => setResponse(data as never))

    const DoubleOverlapTimeline = ({ schedules }: { schedules: Schedules[] }) => {
        type Entry = { id: string; start_timestamp: number; end_timestamp: number; hasCost: boolean }

        const unionIntervals = (intervals: Array<[number, number]>): Array<[number, number]> => {
            if (intervals.length === 0) return []
            const s = [...intervals].sort((a, b) => a[0] - b[0])
            const res: Array<[number, number]> = [[s[0][0], s[0][1]]]
            for (let i = 1; i < s.length; i++) {
                const last = res[res.length - 1]
                if (s[i][0] <= last[1]) last[1] = Math.max(last[1], s[i][1])
                else res.push([s[i][0], s[i][1]])
            }
            return res
        }

        const subtractIntervals = (range: [number, number], blocked: Array<[number, number]>): Array<[number, number]> => {
            let rem: Array<[number, number]> = [[range[0], range[1]]]
            for (const [bs, be] of blocked) {
                const next: Array<[number, number]> = []
                for (const [rs, re] of rem) {
                    if (be <= rs || bs >= re) next.push([rs, re])
                    else {
                        if (rs < bs) next.push([rs, bs])
                        if (be < re) next.push([be, re])
                    }
                }
                rem = next
            }
            return rem
        }

        const seenIds = new Set(schedules.map((s) => s.id))
        const fromSchedules: Entry[] = schedules.map((s) => ({
            id: s.id,
            start_timestamp: s.start_timestamp,
            end_timestamp: s.end_timestamp,
            hasCost: s.cost.length > 0 && Number(s.cost[s.cost.length - 1].total_cost) > 0,
        }))
        const extraById = new Map<string, Entry>()
        for (const s of schedules) {
            for (const o of s.overlapping_schedules ?? []) {
                if (!seenIds.has(o.id) && !extraById.has(o.id)) {
                    extraById.set(o.id, { id: o.id, start_timestamp: o.start_timestamp, end_timestamp: o.end_timestamp, hasCost: false })
                }
            }
        }

        const all: Entry[] = [...fromSchedules, ...Array.from(extraById.values())]
        const sorted = all.sort((a, b) => {
            if (a.start_timestamp !== b.start_timestamp) return a.start_timestamp - b.start_timestamp
            const durDiff = b.end_timestamp - b.start_timestamp - (a.end_timestamp - a.start_timestamp)
            if (durDiff !== 0) return durDiff
            if (a.hasCost !== b.hasCost) return a.hasCost ? -1 : 1
            return 0
        })

        const clusterMin = Math.min(...sorted.map((s) => s.start_timestamp))
        const clusterMax = Math.max(...sorted.map((s) => s.end_timestamp))
        const duration = clusterMax - clusterMin || 1

        const pct = (ts: number) => `${((ts - clusterMin) / duration) * 100}%`
        const wPct = (s: number, e: number) => `${Math.max(((e - s) / duration) * 100, 0.3)}%`
        const fmt = (ts: number) =>
            new Date(ts * 1000)
                .toLocaleString('no-NB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                .replace(',', '')
        const fmtH = (sec: number) => {
            const h = sec / 3600
            return Number.isInteger(h) ? `${h}t` : `${Math.floor(h)}t ${Math.round((h % 1) * 60)}m`
        }

        // Cumulative interval calculation: each entry can only claim time not already claimed by higher-priority entries
        const claimedSoFar: Array<[number, number]> = []
        const entryData = sorted.map((entry, i) => {
            const range: [number, number] = [entry.start_timestamp, entry.end_timestamp]
            let compensated: Array<[number, number]>
            let blocked: Array<[number, number]>

            if (i === 0) {
                compensated = [range]
                blocked = []
            } else {
                const allClaimed = unionIntervals([...claimedSoFar])
                blocked = unionIntervals(
                    allClaimed
                        .map(([cs, ce]): [number, number] => [Math.max(entry.start_timestamp, cs), Math.min(entry.end_timestamp, ce)])
                        .filter(([bs, be]) => be > bs)
                )
                compensated = subtractIntervals(range, blocked)
            }

            const compensatedDuration = compensated.reduce((sum, [a, b]) => sum + (b - a), 0)
            for (const iv of compensated) claimedSoFar.push(iv)

            return { ...entry, isPrimary: i === 0, compensated, blocked, totalDuration: range[1] - range[0], compensatedDuration }
        })

        const greenColor = isDarkMode ? '#2d7a4f' : '#287d44'
        const redColor = isDarkMode ? '#5a1e1e' : '#f5c6cb'

        return (
            <div style={{ marginTop: '12px', marginBottom: '4px', minWidth: '600px', paddingBottom: '4px' }}>
                {entryData.map((s) => {
                    const hasComp = s.compensatedDuration > 0
                    const compHours = fmtH(s.compensatedDuration)
                    const totalHours = fmtH(s.totalDuration)

                    return (
                        <div key={s.id} style={{ display: 'flex', alignItems: 'center', marginBottom: '14px', gap: '10px' }}>
                            <div style={{ width: '130px', flexShrink: 0 }}>
                                <div
                                    style={{
                                        fontSize: '0.8em',
                                        fontWeight: 700,
                                        color: s.isPrimary ? (isDarkMode ? '#7ecf9a' : '#1a5c2e') : isDarkMode ? '#b0b0b0' : '#555',
                                    }}
                                >
                                    {s.isPrimary ? 'Primær' : 'Sekundær'}
                                </div>
                                <div style={{ fontSize: '0.72em', color: isDarkMode ? '#b0b0b0' : '#444', marginTop: '1px', fontWeight: 600 }}>
                                    {s.isPrimary ? `${totalHours} kompensert` : hasComp ? `${compHours} kompensert` : 'ingen kompensasjon'}
                                </div>
                            </div>
                            <div style={{ flex: 1, position: 'relative', height: '18px' }}>
                                {/* Track */}
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: 0,
                                        right: 0,
                                        top: '50%',
                                        transform: 'translateY(-50%)',
                                        height: '2px',
                                        backgroundColor: isDarkMode ? '#333' : '#e0e0e0',
                                        borderRadius: '2px',
                                    }}
                                />
                                {/* Ghost: full period */}
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: pct(s.start_timestamp),
                                        width: wPct(s.start_timestamp, s.end_timestamp),
                                        height: '100%',
                                        backgroundColor: isDarkMode ? '#2a2a2a' : '#efefef',
                                        border: `1px solid ${isDarkMode ? '#555' : '#ccc'}`,
                                        borderRadius: '3px',
                                        boxSizing: 'border-box' as const,
                                    }}
                                />
                                {/* Blocked segments (red) */}
                                {s.blocked.map(([bs, be], idx) => (
                                    <div
                                        key={`b${idx}`}
                                        style={{
                                            position: 'absolute',
                                            left: pct(bs),
                                            width: wPct(bs, be),
                                            height: '100%',
                                            backgroundColor: redColor,
                                            borderRadius: '2px',
                                            boxSizing: 'border-box' as const,
                                        }}
                                    />
                                ))}
                                {/* Compensated segments (green) */}
                                {s.compensated.map(([cs, ce], idx) => (
                                    <div
                                        key={`c${idx}`}
                                        style={{
                                            position: 'absolute',
                                            left: pct(cs),
                                            width: wPct(cs, ce),
                                            height: '100%',
                                            backgroundColor: greenColor,
                                            borderRadius: '2px',
                                            boxSizing: 'border-box' as const,
                                        }}
                                    />
                                ))}
                                {/* Start label */}
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: pct(s.start_timestamp),
                                        top: '100%',
                                        marginTop: '2px',
                                        fontSize: '0.65em',
                                        color: isDarkMode ? '#777' : '#888',
                                        whiteSpace: 'nowrap',
                                    }}
                                >
                                    {fmt(s.start_timestamp)}
                                </div>
                                {/* End label */}
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: pct(s.end_timestamp),
                                        top: '100%',
                                        marginTop: '2px',
                                        fontSize: '0.65em',
                                        color: isDarkMode ? '#777' : '#888',
                                        whiteSpace: 'nowrap',
                                        transform: 'translateX(-100%)',
                                    }}
                                >
                                    {fmt(s.end_timestamp)}
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>
        )
    }

    const delete_schedule = async (schedule_id: string, setResponse: Dispatch<any>, setResponseError: Dispatch<string>) => {
        try {
            const response = await fetch(`/api/delete_schedule?schedule_id=${schedule_id}`)
            const data = await response.json()
            setResponse(data)
        } catch (error) {
            showErrorModal(`Feilet ved sletting av perioden: ${schedule_id}`)
        }
        setLoading(false)
    }

    const update_schedule = async (schedulelulu: Schedules, setResponse: Dispatch<any>, setResponseError: Dispatch<string>) => {
        var url = `/api/admin_update_schedule`
        var fetchOptions = {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(schedulelulu),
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
                setIsLoading(false)
            })
            .catch((error: Error) => {
                setIsLoading(false)
            })
    }

    const defaultMonthIndex = today.getMonth() - (today.getDate() <= 10 ? 0 : 1)
    const defaultMonth = useMemo(() => new Date(currentYear, defaultMonthIndex, 1), [currentYear, defaultMonthIndex])
    const { monthpickerProps, inputProps, selectedMonth, setSelected } = useMonthpicker({
        fromDate: new Date('Oct 01 2022'),
        toDate: new Date(today.getFullYear() + 2, today.getMonth(), today.getDate()),
        defaultSelected: defaultMonth,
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

    const effectiveMonth = selectedMonth ?? defaultMonth
    const { startTimestamp, endTimestamp } = getMonthTimestamps(effectiveMonth)

    const recalculateSchedules = async (schedule_ids: string[], action_reason: number): Promise<boolean> => {
        const url = `/api/recalculate_schedules?action_reason=${action_reason}`
        try {
            const r = await fetch(url, { method: 'POST', body: JSON.stringify(schedule_ids) })
            if (!r.ok) {
                const rText = await r.json()
                setReberegningError(rText.detail || 'Reberegning feilet')
                return false
            } else {
                const data = await r.json()
                setResponse(data)
                setReberegningError(null)
                setPollUntil(Date.now() + POLL_WINDOW_MS)
                return true
            }
        } catch {
            setReberegningError('Nettverksfeil under reberegning')
            return false
        } finally {
            setIsLoading(false)
        }
    }

    const clearIdSearch = useCallback(() => {
        setIdSearchQuery('')
        setIdSearchResult(null)
        setIdSearchError(null)
        setIdSearchLoading(false)
    }, [])

    const searchByIds = useCallback(
        (input: string) => {
            const query = input
                .toLowerCase()
                .split(/[\s,]+/)
                .filter((s) => UUID_REGEX.test(s))
                .join(',')
            if (!query) clearIdSearch()
            else if (query === idSearchQuery) refresh()
            else {
                setIdSearchQuery(query)
                setIdSearchResult(null)
                setIdSearchError(null)
            }
        },
        [clearIdSearch, idSearchQuery, refresh]
    )

    useEffect(() => {
        if (!idSearchQuery) return
        let cancelled = false
        setIdSearchLoading(true)
        setIdSearchError(null)

        fetch('/api/schedules_by_ids', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(idSearchQuery.split(',')),
        })
            .then(async (r) => {
                if (!r.ok) {
                    const err = await r.json()
                    if (!cancelled) setIdSearchError(err.message || 'Fant ingen vakter')
                    return
                }
                const schedules: Schedules[] = await r.json()
                if (!cancelled) setIdSearchResult({ query: idSearchQuery, schedules, updatedAt: new Date() })
            })
            .catch((error: unknown) => {
                if (cancelled) return
                console.error('Kunne ikke hente vakter etter ID', error)
                setIdSearchError('Nettverksfeil')
            })
            .finally(() => {
                if (!cancelled) setIdSearchLoading(false)
            })
        return () => {
            cancelled = true
        }
    }, [idSearchQuery, response, refreshKey])

    const buildQuery = (forScope: Scope): Query => {
        const q: Query = {}
        const set = (key: string, value: string | string[] | number | boolean, isDefault: boolean) => {
            if (!isDefault) q[key] = value === true ? '1' : Array.isArray(value) ? value : String(value)
        }
        set('visning', 'ikke-utbetalt', forScope !== 'ikke_utbetalt')
        if (forScope === 'maned') q.maned = toMonthParam(effectiveMonth)
        else q.ar = String(selectedYear)
        set('sok', searchText.trim(), searchText.trim() === '')
        set('gruppe', searchFilterGroup, searchFilterGroup === '')
        set('koststed', searchFilterKoststed, searchFilterKoststed === '')
        set('fil', selectedFilename, selectedFilename === '')
        const statusValues = STATUS_OPTIONS.filter((s) => searchFilterActions.includes(s.label)).map((s) => String(s.value))
        set('status', statusValues, statusValues.length === 0)
        set('dobbelt', true, !FilterOnDoubleSchedules)
        set('skjul_eksterne', true, !FilterExternal)
        set('sortering', sortBy, sortBy === 'gruppe')
        set('min_diff', minDiffFilter, minDiffFilter === '')
        set('uten_innevaerende', true, !FilterExcludeCurrentMonth)
        set('negativ_diff', true, !FilterNegativeDiff)
        set('sluttet', sluttetFilter, sluttetFilter === 'alle')
        set('maks500', true, !limit500)
        return q
    }

    const replaceQuery = useCallback(
        (key: string) => {
            if (key === urlQueryKey || key === writtenQueryRef.current) return
            writtenQueryRef.current = key
            const clearPendingWrite = () => {
                if (writtenQueryRef.current === key) writtenQueryRef.current = null
            }
            void router.replace(`${router.pathname}?${key}`, undefined, { shallow: true, scroll: false }).then(
                (changed) => {
                    if (!changed) clearPendingWrite()
                },
                (error: unknown) => {
                    clearPendingWrite()
                    console.error('Kunne ikke oppdatere URL-filtrene for avstemming', error)
                }
            )
        },
        [router, urlQueryKey]
    )

    const setScope = (next: Scope) => {
        clearIdSearch()
        replaceQuery(serializeQuery(buildQuery(next)))
    }

    useEffect(() => {
        if (!router.isReady || observedQueryRef.current === urlQueryKey) return
        observedQueryRef.current = urlQueryKey
        const isOwnWrite = writtenQueryRef.current === urlQueryKey
        writtenQueryRef.current = null
        if (isOwnWrite) return

        const q = router.query
        const str = (k: string) => queryString(q, k)
        const flag = (k: string) => str(k) === '1'

        setSelected(fromMonthParam(str('maned')) ?? defaultMonth)
        const year = Number(str('ar'))
        setSelectedYear(yearOptions.includes(year) ? year : currentYear)
        const sok = str('sok')
        setSearchText(sok)
        setSearchFilterGroup(str('gruppe'))
        setSearchFilterKoststed(str('koststed'))
        setSelectedFilename(str('fil'))
        const statusValues = queryValues(q, 'status')
        setSearchFilterActions(STATUS_OPTIONS.filter((s) => statusValues.includes(String(s.value))).map((s) => s.label))
        setFilterOnDoubleSchedules(flag('dobbelt'))
        setFilterExternal(flag('skjul_eksterne'))
        const sort = str('sortering')
        setSortBy(sort === 'dato' || sort === 'koststed' ? sort : 'gruppe')
        const minDiff = str('min_diff')
        setMinDiffFilter(minDiff !== '' && Number.isFinite(Number(minDiff)) ? Number(minDiff) : '')
        setFilterExcludeCurrentMonth(flag('uten_innevaerende'))
        setFilterNegativeDiff(flag('negativ_diff'))
        const sluttet = str('sluttet')
        setSluttetFilter(sluttet === 'sluttet' || sluttet === 'ikke' ? sluttet : 'alle')
        setLimit500(flag('maks500'))
        setHydrated(true)
        searchByIds(sok)
    }, [router.isReady, router.query, urlQueryKey, setSelected, defaultMonth, yearOptions, currentYear, searchByIds])

    const desiredQueryKey = serializeQuery(buildQuery(scope))
    useEffect(() => {
        if (!hydrated || desiredQueryKey === urlQueryKey) return
        const t = setTimeout(() => replaceQuery(desiredQueryKey), 300)
        return () => clearTimeout(t)
    }, [hydrated, desiredQueryKey, urlQueryKey, replaceQuery])

    useEffect(() => {
        if (!hydrated) return
        let cancelled = false
        const queryKey = `${scope}-${scope === 'ikke_utbetalt' ? selectedYear : startTimestamp}`
        if (lastQueryRef.current !== queryKey) {
            lastQueryRef.current = queryKey
            setItemData([])
            setDistinctFilenames([])
            setPeriodLastUpdated(null)
            setLoading(true)
        } else {
            setRefreshing(true)
        }
        const path =
            scope === 'ikke_utbetalt'
                ? `/api/unfinished_schedules?year=${selectedYear}`
                : `/api/all_schedules_with_limit?start_timestamp=${startTimestamp}&end_timestamp=${endTimestamp}`
        fetch(path)
            .then(async (scheduleRes) => {
                if (!scheduleRes.ok) throw new Error(`HTTP ${scheduleRes.status}`)
                return scheduleRes.json()
            })
            .then((data: Schedules[]) => {
                if (cancelled) return
                const schedules = (scope === 'ikke_utbetalt' ? data.filter((s) => s.user.ekstern === false) : data).sort(
                    (a, b) => a.start_timestamp - b.start_timestamp
                )
                setItemData(schedules)
                setGroupNames(Array.from(new Set(schedules.map((s) => s.group.name))).sort((a, b) => a.localeCompare(b)))

                const filenames = Array.from(
                    new Set(schedules.flatMap((s) => s.audits.map((audit) => extractFilename(scope, audit.action)).filter((n): n is string => !!n)))
                )
                const byDate = (name: string) => new Date(name.split('-').reverse().join('-')).getTime()
                setDistinctFilenames(filenames.sort((a, b) => byDate(a) - byDate(b)))
                setPeriodLastUpdated(new Date())
            })
            .catch((error: unknown) => {
                if (!cancelled) console.error('Kunne ikke hente vakter for avstemming', error)
            })
            .finally(() => {
                if (cancelled) return
                setLoading(false)
                setRefreshing(false)
            })
        return () => {
            cancelled = true
        }
    }, [hydrated, response, startTimestamp, endTimestamp, scope, selectedYear, refreshKey])

    const pendingCount = (isIdSearchActive ? (idSearchData?.schedules ?? []) : itemData).filter((s) =>
        WAITING_FOR_CALCULATION.has(s.approve_level)
    ).length
    const isPolling = pendingCount > 0 && pollUntil !== null && Date.now() < pollUntil

    useEffect(() => {
        if (pendingCount === 0) setPollUntil(null)
        else setPollUntil((p) => p ?? Date.now() + POLL_WINDOW_MS)
    }, [pendingCount])

    useEffect(() => {
        if (!isPolling || isRefreshingView || isLoadingView) return
        const t = setTimeout(() => {
            if (!document.hidden) refresh()
        }, POLL_INTERVAL_MS)
        return () => clearTimeout(t)
    }, [isPolling, isRefreshingView, isLoadingView, lastUpdated, refresh])

    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === 'visible' && lastUpdated && Date.now() - lastUpdated.getTime() > POLL_INTERVAL_MS) refresh()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
    }, [lastUpdated, refresh])

    if (itemData === undefined) return <></>

    const getSortedCosts = (schedule: Schedules) => [...schedule.cost].sort((a, b) => Number(a.order_id) - Number(b.order_id))

    const getLatestCosts = (schedule: Schedules) => {
        const sorted = getSortedCosts(schedule)
        const latest = sorted.length > 0 ? sorted[sorted.length - 1] : undefined
        const previous = sorted.length > 1 ? sorted[sorted.length - 2] : undefined
        return { latest, previous }
    }

    const distinctKoststeder = Array.from(
        new Set(
            itemData
                .flatMap((s) => {
                    const { latest } = getLatestCosts(s)
                    return latest?.koststed ? [latest.koststed] : []
                })
                .filter(Boolean)
        )
    ).sort()

    const filteredVakter = itemData
        .filter((value: Schedules) => {
            const start = new Date(value.start_timestamp * 1000)
            const isMonthMatch =
                scope !== 'maned' || (start.getMonth() === effectiveMonth.getMonth() && start.getFullYear() === effectiveMonth.getFullYear())

            const now = new Date()
            const isUnpaidMatch =
                scope !== 'ikke_utbetalt' ||
                ((!FilterExcludeCurrentMonth || start.getMonth() !== now.getMonth() || start.getFullYear() !== now.getFullYear()) &&
                    (sluttetFilter === 'alle' || (sluttetFilter === 'sluttet' ? !!value.user.sluttet_dato : !value.user.sluttet_dato)) &&
                    (!FilterNegativeDiff || (getFileDiff(value) ?? 0) < 0) &&
                    (!limit500 || value.cost.length <= 500))

            const isNameMatch = value.user.name.toLowerCase().includes(searchFilter)
            const isGroupMatch = value.group.name.endsWith(searchFilterGroup)
            const isApproveLevelMatch =
                searchFilterActions.length === 0 ||
                STATUS_OPTIONS.some((s) => searchFilterActions.includes(s.label) && s.value === value.approve_level)
            const isFilenameMatch = selectedFilename === '' || value.audits.some((audit) => audit.action.includes(selectedFilename))
            const isDoubleMatch = !FilterOnDoubleSchedules || value.is_double === true
            const isExternalMatch = isAdmin ? !FilterExternal || !value.user.ekstern : !value.user.ekstern
            const isKoststedMatch =
                searchFilterKoststed === '' ||
                (searchFilterKoststed === 'ukjent'
                    ? !getLatestCosts(value).latest?.koststed
                    : getLatestCosts(value).latest?.koststed === searchFilterKoststed)

            const isDiffMatch =
                minDiffFilter === '' ||
                (() => {
                    const { latest, previous } = getLatestCosts(value)
                    if (!latest || !previous) return false
                    const diff = Math.abs((Number(latest.total_cost) || 0) - (Number(previous.total_cost) || 0))
                    return diff >= minDiffFilter
                })()

            return (
                isMonthMatch &&
                isUnpaidMatch &&
                isNameMatch &&
                isGroupMatch &&
                isApproveLevelMatch &&
                isFilenameMatch &&
                isDoubleMatch &&
                isExternalMatch &&
                isKoststedMatch &&
                isDiffMatch
            )
        })
        .sort((a, b) => {
            if (sortBy === 'koststed') {
                const kA = getLatestCosts(a).latest?.koststed ?? ''
                const kB = getLatestCosts(b).latest?.koststed ?? ''
                return kA.localeCompare(kB) || a.start_timestamp - b.start_timestamp
            }
            if (sortBy === 'gruppe') {
                const byMonth = scope === 'ikke_utbetalt' ? monthKey(a).localeCompare(monthKey(b)) : 0
                return byMonth || a.group.name.localeCompare(b.group.name) || a.start_timestamp - b.start_timestamp
            }
            return a.start_timestamp - b.start_timestamp
        })
        .slice(0, scope === 'ikke_utbetalt' && limit500 ? 500 : undefined)

    const activeFilterCount = [
        searchFilterGroup !== '',
        searchFilterKoststed !== '',
        selectedFilename !== '',
        searchFilterActions.length > 0,
        FilterOnDoubleSchedules,
        FilterExternal,
        sortBy !== 'gruppe',
        minDiffFilter !== '',
        ...(scope === 'ikke_utbetalt' ? [FilterExcludeCurrentMonth, FilterNegativeDiff, sluttetFilter !== 'alle', limit500] : []),
    ].filter(Boolean).length

    const resetFilters = () => {
        setSearchFilterGroup('')
        setSearchFilterKoststed('')
        setSelectedFilename('')
        setSearchFilterActions([])
        setFilterOnDoubleSchedules(false)
        setFilterExternal(false)
        setSortBy('gruppe')
        setMinDiffFilter('')
        setFilterExcludeCurrentMonth(false)
        setFilterNegativeDiff(false)
        setSluttetFilter('alle')
        setLimit500(false)
    }

    // Bruk ID-søk-resultater hvis de finnes, ellers vanlig månedsfilter
    const displayedVakter = isIdSearchActive ? (idSearchData?.schedules ?? []) : filteredVakter

    // Cluster overlapping double shifts using overlapping_schedules from backend (BFS)
    const doubleClusterMap = (() => {
        if (!FilterOnDoubleSchedules) return null
        return clusterDoubleShifts(displayedVakter)
    })()

    const boardProps = {
        vaktliste: displayedVakter,
        relationSchedules: isIdSearchActive ? undefined : itemData,
        isDarkMode,
        loading: isIdSearchActive ? idSearchLoading && !idSearchData : loading,
        admin: isAdmin
            ? {
                  setLoading,
                  setResponse,
                  setResponseError,
                  setSchedule,
                  setIsOpen,
                  setIsAuditOpen,
                  setIsLoading,
                  update_schedule,
                  delete_schedule,
                  showErrorModal,
                  isAdmin,
              }
            : undefined,
        groupBy: (FilterOnDoubleSchedules ? 'none' : sortBy === 'dato' ? 'none' : sortBy === 'gruppe' ? 'group' : 'koststed') as GroupBy,
        groupKeyFn: doubleClusterMap
            ? (s: Schedules) => {
                  const i = doubleClusterMap.map.get(s.id) ?? 0
                  return `Dobbeltvakt #${i + 1} — ${doubleClusterMap.clusterNames[i] ?? ''}`
              }
            : scope === 'ikke_utbetalt' && sortBy === 'gruppe'
              ? (s: Schedules) => `${monthLabel(s)} · ${s.group.name}`
              : undefined,
        renderGroupHeader: doubleClusterMap
            ? (_: string, schedules: Schedules[]) => <DoubleOverlapTimeline schedules={schedules} />
            : sortBy === 'gruppe'
              ? (_: string, schedules: Schedules[]) => <ScheduleTimeline schedules={schedules} />
              : undefined,
    }

    const monthName = selectedMonth ? selectedMonth.toLocaleString('no-NO', { month: 'long' }) : ''

    const { totalCost, totalCostDiff } = displayedVakter.reduce(
        (acc, schedule) => {
            if (!schedule || !Array.isArray(schedule.cost) || schedule.cost.length === 0) return acc
            const { latest, previous } = getLatestCosts(schedule)
            acc.totalCost += Number(latest?.total_cost) || 0
            if (scope === 'ikke_utbetalt') {
                acc.totalCostDiff += getFileDiff(schedule) ?? 0
            } else if (latest && previous) {
                acc.totalCostDiff += (Number(latest.total_cost) || 0) - (Number(previous.total_cost) || 0)
            }
            return acc
        },
        { totalCost: 0, totalCostDiff: 0 }
    )

    return (
        <>
            {isAdmin && <ErrorModal errorMessage={errorMessage} onClose={() => setErrorMessage(null)} />}
            {canRemind && varsleModalOpen && (
                <VarsleModal
                    listeAvVakter={displayedVakter}
                    handleClose={() => setVarsleModalOpen(false)}
                    month={scope === 'maned' && selectedMonth ? selectedMonth : new Date()}
                />
            )}
            {isAdmin && isAuditOpen && selectedSchedule && (
                <AuditModal open={isAuditOpen} onClose={() => setIsAuditOpen(false)} scheduleId={selectedSchedule.id} />
            )}
            {isAdmin && selectedSchedule && (
                <EndreVaktButton
                    vakt={selectedSchedule}
                    isOpen={isOpen}
                    setResponse={setResponse}
                    setResponseError={setResponseError}
                    setIsOpen={setIsOpen}
                    update_schedule={update_schedule}
                    setLoading={setLoading}
                    isAdmin={isAdmin}
                />
            )}

            <AvstemmingHeader
                title="Avstemming"
                badge={scope === 'ikke_utbetalt' ? { label: 'Ikke utbetalt', color: 'warning' } : { label: 'ØT', color: 'info' }}
                titleExtra={
                    pendingCount > 0 && (
                        <Tag
                            size="small"
                            variant="moderate"
                            data-color="warning"
                            title={
                                isPolling
                                    ? 'Siden oppdateres automatisk til svaret fra lønn er kommet.'
                                    : 'Automatisk oppdatering er stoppet. Hent nye data manuelt.'
                            }
                        >
                            Venter på svar fra lønn ({pendingCount}){isPolling ? ' · oppdaterer automatisk' : ''}
                        </Tag>
                    )
                }
                subtitle={
                    lastUpdated && (
                        <span aria-live="polite">
                            Sist oppdatert kl. {lastUpdated.toLocaleTimeString('no-NO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                    )
                }
                summary={[
                    {
                        label: 'Antall vakter',
                        value: displayedVakter.length.toLocaleString('no-NO'),
                        icon: <CalendarIcon />,
                        color: 'info',
                    },
                    { label: 'Samlet kostnad', value: formatKr(totalCost), icon: <SackKronerIcon />, color: 'meta-purple' },
                    {
                        label: scope === 'ikke_utbetalt' ? 'Diff til fil' : 'Diff siste beregning',
                        title:
                            scope === 'ikke_utbetalt'
                                ? 'Sum diff for vakter som havner i diff-fila (status 7). Samme tall som forhåndsvisningen.'
                                : 'Sum av differansen mellom de to siste kostberegningene.',
                        value: `${totalCostDiff > 0 ? '+' : ''}${formatKr(totalCostDiff)}`,
                        icon: <PlusMinusSlashIcon />,
                        color: totalCostDiff < 0 ? 'danger' : 'success',
                        tone: totalCostDiff < 0 ? 'danger' : totalCostDiff > 0 ? 'success' : undefined,
                    },
                ]}
                actions={
                    <>
                        <Button
                            size="small"
                            variant="tertiary"
                            data-color="neutral"
                            icon={<ArrowCirclepathIcon aria-hidden />}
                            loading={isRefreshingView}
                            disabled={isLoadingView}
                            onClick={() => {
                                if (pendingCount > 0) setPollUntil(Date.now() + POLL_WINDOW_MS)
                                refresh()
                            }}
                        >
                            Hent nye data
                        </Button>
                        {canRemind && (
                            <Button
                                size="small"
                                variant="secondary"
                                data-color="neutral"
                                disabled={displayedVakter.length <= 0}
                                onClick={() => setVarsleModalOpen(true)}
                                icon={<BellIcon aria-hidden />}
                            >
                                Send påminnelse
                            </Button>
                        )}
                        {scope === 'maned' ? (
                            <Button
                                size="small"
                                variant="secondary"
                                data-color="neutral"
                                icon={<ArrowsCirclepathIcon aria-hidden />}
                                disabled={displayedVakter.length <= 0 || !selectedMonth}
                                onClick={() => {
                                    setActionReason(0)
                                    setReberegningError(null)
                                    setOpenState(true)
                                }}
                            >
                                Reberegn {monthName}
                            </Button>
                        ) : (
                            <>
                                <Button
                                    size="small"
                                    variant="secondary"
                                    data-color="neutral"
                                    icon={<EyeIcon aria-hidden />}
                                    disabled={loading || pr28.isLoading || displayedVakter.length === 0}
                                    onClick={() =>
                                        pr28.open(
                                            2,
                                            displayedVakter.map((s) => s.id)
                                        )
                                    }
                                >
                                    Forhåndsvis diff-fil
                                </Button>
                                <Button
                                    size="small"
                                    icon={<FileExportIcon aria-hidden />}
                                    disabled={loading || pr28.isLoading || displayedVakter.length === 0}
                                    onClick={() =>
                                        pr28.open(
                                            1,
                                            displayedVakter.map((s) => s.id)
                                        )
                                    }
                                >
                                    Generer PR28-fil
                                </Button>
                            </>
                        )}
                    </>
                }
                controls={
                    <>
                        {canSeeUnpaid && (
                            <ToggleGroup size="small" value={scope} onChange={(v) => setScope(v as Scope)} aria-label="Utvalg">
                                <ToggleGroup.Item value="maned" icon={<CalendarIcon aria-hidden />} label="Måned" />
                                <ToggleGroup.Item value="ikke_utbetalt" icon={<SackKronerIcon aria-hidden />} label="Ikke utbetalt" />
                            </ToggleGroup>
                        )}
                        {scope === 'maned' ? (
                            <MonthPicker {...monthpickerProps}>
                                <MonthPicker.Input {...inputProps} label="Måned" hideLabel size="small" />
                            </MonthPicker>
                        ) : (
                            <Select label="År" hideLabel size="small" value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
                                {yearOptions.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </Select>
                        )}
                        <div style={{ width: 360, maxWidth: '100%' }}>
                            <Search
                                label="Søk etter navn eller vakt-ID"
                                placeholder="Søk etter navn eller vakt-ID"
                                size="small"
                                variant="simple"
                                value={searchText}
                                onChange={(text) => {
                                    setSearchText(text)
                                    if (!text.trim()) clearIdSearch()
                                }}
                                onSearchClick={() => searchByIds(searchFilter)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') searchByIds(searchFilter)
                                }}
                            />
                            {idSearchLoading && <Detail>Søker...</Detail>}
                            {idSearchError && <Detail style={{ color: 'var(--ax-text-danger)' }}>{idSearchError}</Detail>}
                        </div>
                    </>
                }
                controlsEnd={
                    <Select label="Sortering" hideLabel size="small" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                        <option value="gruppe">Grupper etter vaktlag</option>
                        <option value="koststed">Grupper etter koststed</option>
                        <option value="dato">Ingen gruppering (dato)</option>
                    </Select>
                }
                activeFilterCount={activeFilterCount}
                onResetFilters={resetFilters}
                filters={
                    <>
                        <Select label="Gruppe" size="small" value={searchFilterGroup} onChange={(e) => setSearchFilterGroup(e.target.value)}>
                            <option value="">Alle</option>
                            {groupNames.map((groupName) => (
                                <option key={groupName} value={groupName}>
                                    {groupName}
                                </option>
                            ))}
                        </Select>
                        <Select label="Koststed" size="small" value={searchFilterKoststed} onChange={(e) => setSearchFilterKoststed(e.target.value)}>
                            <option value="">Alle</option>
                            <option value="ukjent">Ukjent</option>
                            {distinctKoststeder.map((k) => (
                                <option key={k} value={k}>
                                    {k}
                                </option>
                            ))}
                        </Select>
                        <Select label="Utbetaling" size="small" value={selectedFilename} onChange={(e) => setSelectedFilename(e.target.value)}>
                            <option value="">Alle</option>
                            {distinctFilenames.map((filename) => (
                                <option key={filename} value={filename}>
                                    {filename}
                                </option>
                            ))}
                        </Select>
                        <UNSAFE_Combobox
                            label="Status"
                            size="small"
                            placeholder="Alle"
                            options={STATUS_OPTIONS.map((s) => s.label)}
                            isMultiSelect
                            selectedOptions={searchFilterActions}
                            onToggleSelected={(option, isSelected) =>
                                setSearchFilterActions((prev) => (isSelected ? [...prev, option] : prev.filter((o) => o !== option)))
                            }
                        />
                        {scope === 'ikke_utbetalt' && (
                            <Select
                                label="Sluttet"
                                size="small"
                                value={sluttetFilter}
                                onChange={(e) => setSluttetFilter(e.target.value as SluttetFilter)}
                            >
                                <option value="alle">Alle</option>
                                <option value="sluttet">Har sluttet</option>
                                <option value="ikke">Har ikke sluttet</option>
                            </Select>
                        )}
                        <TextField
                            label="Min. diff (kr)"
                            size="small"
                            type="number"
                            min={0}
                            value={minDiffFilter}
                            onChange={(e) => setMinDiffFilter(e.target.value === '' ? '' : Number(e.target.value))}
                        />
                    </>
                }
                toggles={
                    <Chips size="small" aria-label="Flere filtre">
                        <Chips.Toggle
                            variant={FilterOnDoubleSchedules ? 'action' : 'neutral'}
                            selected={FilterOnDoubleSchedules}
                            onClick={() => setFilterOnDoubleSchedules((v) => !v)}
                        >
                            Kun dobbeltvakter
                        </Chips.Toggle>
                        {isAdmin && scope === 'maned' && (
                            <Chips.Toggle
                                variant={FilterExternal ? 'action' : 'neutral'}
                                selected={FilterExternal}
                                onClick={() => setFilterExternal((v) => !v)}
                            >
                                Skjul eksterne
                            </Chips.Toggle>
                        )}
                        {scope === 'ikke_utbetalt' &&
                            (
                                [
                                    ['Uten inneværende måned', FilterExcludeCurrentMonth, setFilterExcludeCurrentMonth],
                                    ['Kun negativ diff', FilterNegativeDiff, setFilterNegativeDiff],
                                    ['Maks 500', limit500, setLimit500],
                                ] as const
                            ).map(([label, selected, set]) => (
                                <Chips.Toggle
                                    key={label}
                                    variant={selected ? 'action' : 'neutral'}
                                    selected={selected}
                                    onClick={() => set((v) => !v)}
                                >
                                    {label}
                                </Chips.Toggle>
                            ))}
                    </Chips>
                }
            />

            {pr28.modal}

            <Modal open={openState} onClose={() => setOpenState(false)} header={{ heading: `Reberegn ${monthName}` }} width={500}>
                <Modal.Body>
                    {reberegningError && (
                        <Alert variant="error" size="small" style={{ marginBottom: 'var(--ax-space-12)' }}>
                            {reberegningError}
                        </Alert>
                    )}
                    <Select
                        label="Årsak"
                        value={actionReason || ''}
                        onChange={(e) => setActionReason(Number(e.target.value))}
                        style={{ marginBottom: 'var(--ax-space-12)' }}
                    >
                        <option value="">Velg årsak</option>
                        <option value={1}>Ordinær kjøring</option>
                        <option value={2}>Lønnsendring</option>
                        <option value={3}>Feilutregning/Feil i Vaktor</option>
                        <option value={4}>Sekundærkjøring</option>
                    </Select>
                    <BodyShort spacing>
                        Dette reberegner <b>{displayedVakter.length} perioder</b> i <b>{monthName}</b>:
                    </BodyShort>
                    <ul
                        style={{
                            margin: 0,
                            padding: 'var(--ax-space-8) var(--ax-space-12)',
                            listStyle: 'none',
                            maxHeight: 250,
                            overflowY: 'auto',
                            border: '1px solid var(--ax-border-neutral-subtle)',
                            borderRadius: 'var(--ax-radius-8)',
                            background: 'var(--ax-bg-neutral-soft)',
                        }}
                    >
                        {displayedVakter.map((s) => (
                            <li key={s.id}>
                                <BodyShort size="small">{s.user.name}</BodyShort>
                            </li>
                        ))}
                    </ul>
                </Modal.Body>
                <Modal.Footer>
                    <Button
                        variant="danger"
                        disabled={isLoading || !actionReason}
                        loading={isLoading}
                        onClick={() => {
                            if (selectedMonth) {
                                setIsLoading(true)
                                recalculateSchedules(
                                    displayedVakter.map((s) => s.id),
                                    actionReason
                                ).then((ok) => {
                                    if (ok) setOpenState(false)
                                })
                            }
                        }}
                    >
                        Reberegn nå
                    </Button>
                    <Button variant="tertiary" onClick={() => setOpenState(false)} disabled={isLoading}>
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>
            <AvstemmingBoard {...boardProps} />
        </>
    )
}

export default AvstemmingOkonomi
