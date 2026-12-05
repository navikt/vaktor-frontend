import { useMemo, useState } from 'react'
import moment from 'moment'
import { Alert, BodyShort, Box, Button, DatePicker, Detail, Heading, HGrid, HStack, Modal, Tag, useDatepicker, VStack } from '@navikt/ds-react'
import { ArrowRightIcon, PadlockLockedIcon, TrashIcon, XMarkIcon } from '@navikt/aksel-icons'
import { Schedules } from '../types/types'

interface DeletePeriod {
    id: string
    start_date: string
    end_date: string
    user_id: string
    type: string
}

interface CannotDeletePeriod extends DeletePeriod {
    approve_level: number
    reason: string
}

interface DeletePreviewData {
    start_date: string
    end_date: string
    min_delete_date: string
    total_schedules: number
    can_delete_count: number
    cannot_delete_approved_count: number
    cannot_delete_too_soon_count: number
    cannot_delete_type_count: number
    can_delete: DeletePeriod[]
    cannot_delete_examples: CannotDeletePeriod[]
}

type Props = {
    groupId: string
    schedules: Schedules[]
    colorFor: (userId: string) => string
    nameFor: (userId: string) => string
    onDeleted: () => void
    onGenerate: () => void
}

const MIN_DAYS_AHEAD = 28
const fmt = (sec: number) => moment.unix(sec).format('ddd DD.MM HH:mm')

const lockReason = (s: Schedules, now: number) => {
    if (s.approve_level > 0) return 'Godkjent'
    if (s.start_timestamp < now + MIN_DAYS_AHEAD * 86400) return 'Innen 4 uker'
    return null
}

const groupByMonth = <T,>(items: T[], startOf: (item: T) => number | null) =>
    items.reduce<Array<{ key: string; label: string; items: T[] }>>((acc, item) => {
        const start = startOf(item)
        const m = start ? moment.unix(start) : null
        const key = m ? m.format('YYYY-MM') : 'ukjent'
        const last = acc[acc.length - 1]
        if (last && last.key === key) last.items.push(item)
        else acc.push({ key, label: m ? m.format('MMMM YYYY') : 'Ukjent måned', items: [item] })
        return acc
    }, [])

const Dot = ({ color }: { color: string }) => (
    <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
)

const MonthHeading = ({ children }: { children: string }) => (
    <Detail weight="semibold" style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {children}
    </Detail>
)

const BulkDeleteSchedules = ({ groupId, schedules, colorFor, nameFor, onDeleted, onGenerate }: Props) => {
    const [now] = useState(() => Math.floor(Date.now() / 1000))
    const planned = useMemo(
        () => schedules.filter((s) => s.end_timestamp > now).sort((a, b) => a.start_timestamp - b.start_timestamp),
        [schedules, now]
    )
    const lastEnd = planned.length > 0 ? planned[planned.length - 1].end_timestamp : now

    const [cutFrom, setCutFrom] = useState<number | null>(null)
    const [manual, setManual] = useState<{ start: number; end: number } | null>(null)
    const [open, setOpen] = useState(false)
    const [previewData, setPreviewData] = useState<DeletePreviewData | null>(null)
    const [confirmedRange, setConfirmedRange] = useState<{ groupId: string; start: number; end: number } | null>(null)
    const [loading, setLoading] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [error, setError] = useState('')
    const [deleted, setDeleted] = useState<{ count: number; from: number } | null>(null)

    const [manualStart, setManualStart] = useState<Date | undefined>()
    const [manualEnd, setManualEnd] = useState<Date | undefined>()
    const { datepickerProps: startPickerProps, inputProps: startInputProps } = useDatepicker({ onDateChange: setManualStart })
    const { datepickerProps: endPickerProps, inputProps: endInputProps } = useDatepicker({ onDateChange: setManualEnd })

    const range = manual ?? (cutFrom !== null ? { start: cutFrom, end: lastEnd + 86400 } : null)
    const inRange = (s: Schedules) => !!range && s.start_timestamp >= range.start && s.start_timestamp < range.end
    const marked = planned.filter((s) => inRange(s) && !lockReason(s, now))
    const lockedInRange = planned.filter((s) => inRange(s) && lockReason(s, now))

    const reset = () => {
        setCutFrom(null)
        setManual(null)
        setError('')
    }

    const fetchPreview = async () => {
        if (!range) return
        setLoading(true)
        setError('')
        try {
            const response = await fetch(`/api/bulk_delete_preview?group_id=${groupId}&start_timestamp=${range.start}&end_timestamp=${range.end}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            })
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}))
                setError(errorData.detail || 'Kunne ikke hente forhåndsvisning av slettingen.')
                return
            }
            setPreviewData(await response.json())
            setConfirmedRange({ groupId, start: range.start, end: range.end })
            setOpen(true)
        } catch {
            setError('Nettverksfeil ved henting av forhåndsvisning.')
        } finally {
            setLoading(false)
        }
    }

    const handleDelete = async () => {
        if (!confirmedRange) return
        const { groupId: confirmedGroup, start, end } = confirmedRange
        setDeleting(true)
        setError('')
        try {
            const response = await fetch(`/api/bulk_delete?group_id=${confirmedGroup}&start_timestamp=${start}&end_timestamp=${end}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
            })
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}))
                setError(errorData.detail || 'Kunne ikke slette vaktene.')
                return
            }
            const data = await response.json()
            const firstDeleted = previewData?.can_delete
                .map((p) => planned.find((s) => s.id === p.id)?.start_timestamp)
                .filter((t): t is number => !!t)
                .sort((a, b) => a - b)[0]
            setDeleted({ count: data.deleted_count ?? previewData?.can_delete_count ?? 0, from: firstDeleted ?? start })
            setConfirmedRange(null)
            setOpen(false)
            reset()
            onDeleted()
        } catch {
            setError('Nettverksfeil ved sletting.')
        } finally {
            setDeleting(false)
        }
    }

    const byId = new Map(planned.map((s) => [s.id, s]))
    const previewStart = (p: DeletePeriod) => byId.get(p.id)?.start_timestamp ?? null
    const cannotTotal = previewData
        ? previewData.cannot_delete_approved_count + previewData.cannot_delete_too_soon_count + previewData.cannot_delete_type_count
        : 0
    const firstMarked = marked[0]

    return (
        <VStack gap="space-16">
            {deleted && (
                <Alert variant="success" closeButton onClose={() => setDeleted(null)}>
                    <VStack gap="space-8">
                        <span>
                            {deleted.count} {deleted.count === 1 ? 'vakt' : 'vakter'} ble slettet.
                        </span>
                        <div>
                            <Button size="small" variant="secondary" icon={<ArrowRightIcon aria-hidden />} iconPosition="right" onClick={onGenerate}>
                                Generer nye vakter fra {moment.unix(deleted.from).format('ddd D. MMM')}
                            </Button>
                        </div>
                    </VStack>
                </Alert>
            )}

            <HGrid columns={{ xs: 1, lg: 'minmax(0, 2fr) minmax(0, 1fr)' }} gap="space-16" align="start">
                <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-20">
                    <VStack gap="space-16">
                        <VStack gap="space-4">
                            <Heading level="2" size="small">
                                Planlagte vakter
                            </Heading>
                            <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Du kan slette vakter som ikke er godkjent og som starter mer enn 4 uker frem. Velg «Slett fra og med» på en vakt for å
                                slette den og alle senere vakter.
                            </BodyShort>
                        </VStack>

                        {planned.length === 0 ? (
                            <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Ingen planlagte vakter i vaktlaget.
                            </BodyShort>
                        ) : (
                            <VStack gap="space-16">
                                {groupByMonth(planned, (s) => s.start_timestamp).map((month) => (
                                    <VStack key={month.key} gap="space-4">
                                        <MonthHeading>{month.label}</MonthHeading>
                                        <VStack as="ol" gap="space-4" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                                            {month.items.map((s) => {
                                                const locked = lockReason(s, now)
                                                const selected = inRange(s)
                                                const willDelete = selected && !locked
                                                const color = colorFor(s.user_id)
                                                return (
                                                    <HStack
                                                        as="li"
                                                        key={s.id}
                                                        justify="space-between"
                                                        align="center"
                                                        gap="space-12"
                                                        wrap={false}
                                                        style={{
                                                            padding: 'var(--ax-space-6) var(--ax-space-12)',
                                                            borderRadius: 'var(--ax-radius-8)',
                                                            borderLeft: `4px solid ${color}`,
                                                            background: willDelete ? 'var(--ax-bg-danger-soft)' : 'var(--ax-bg-neutral-soft)',
                                                            opacity: locked && selected ? 0.7 : 1,
                                                        }}
                                                    >
                                                        <HStack gap="space-12" align="center" wrap={false} style={{ minWidth: 0 }}>
                                                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)', width: 52, flexShrink: 0 }}>
                                                                Uke {moment.unix(s.start_timestamp).isoWeek()}
                                                            </Detail>
                                                            <Dot color={color} />
                                                            <BodyShort
                                                                size="small"
                                                                weight="semibold"
                                                                style={{
                                                                    overflow: 'hidden',
                                                                    textOverflow: 'ellipsis',
                                                                    whiteSpace: 'nowrap',
                                                                    textDecoration: willDelete ? 'line-through' : undefined,
                                                                }}
                                                            >
                                                                {nameFor(s.user_id)}
                                                            </BodyShort>
                                                        </HStack>
                                                        <HStack gap="space-8" align="center" wrap={false}>
                                                            <Detail
                                                                style={{
                                                                    color: 'var(--ax-text-neutral-subtle)',
                                                                    fontVariantNumeric: 'tabular-nums',
                                                                    whiteSpace: 'nowrap',
                                                                }}
                                                            >
                                                                {fmt(s.start_timestamp)} – {fmt(s.end_timestamp)}
                                                            </Detail>
                                                            {locked ? (
                                                                <Tag
                                                                    size="xsmall"
                                                                    variant="moderate"
                                                                    data-color="neutral"
                                                                    icon={<PadlockLockedIcon aria-hidden />}
                                                                >
                                                                    {locked}
                                                                </Tag>
                                                            ) : willDelete ? (
                                                                <Tag size="xsmall" variant="moderate" data-color="danger">
                                                                    Slettes
                                                                </Tag>
                                                            ) : (
                                                                <Button
                                                                    size="xsmall"
                                                                    variant="tertiary"
                                                                    data-color="danger"
                                                                    icon={<TrashIcon aria-hidden />}
                                                                    onClick={() => {
                                                                        setManual(null)
                                                                        setCutFrom(s.start_timestamp)
                                                                        setDeleted(null)
                                                                    }}
                                                                    aria-label={`Slett fra og med vakta til ${nameFor(s.user_id)}, ${fmt(s.start_timestamp)}`}
                                                                >
                                                                    Slett fra og med
                                                                </Button>
                                                            )}
                                                        </HStack>
                                                    </HStack>
                                                )
                                            })}
                                        </VStack>
                                    </VStack>
                                ))}
                            </VStack>
                        )}
                    </VStack>
                </Box>

                <VStack gap="space-16" style={{ position: 'sticky', top: 'var(--ax-space-16)' }}>
                    <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-20">
                        <VStack gap="space-12">
                            <Heading level="2" size="xsmall">
                                Velg periode manuelt
                            </Heading>
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Marker alle vakter som starter mellom to datoer. Til-datoen er med.
                            </Detail>
                            <HStack gap="space-12" align="end" wrap>
                                <DatePicker {...startPickerProps}>
                                    <DatePicker.Input {...startInputProps} label="Fra" size="small" />
                                </DatePicker>
                                <DatePicker {...endPickerProps}>
                                    <DatePicker.Input {...endInputProps} label="Til" size="small" />
                                </DatePicker>
                                <Button
                                    size="small"
                                    variant="secondary"
                                    disabled={!manualStart || !manualEnd}
                                    onClick={() => {
                                        if (!manualStart || !manualEnd) return
                                        setCutFrom(null)
                                        setDeleted(null)
                                        setManual({
                                            start: Math.floor(manualStart.getTime() / 1000),
                                            end: Math.floor(manualEnd.getTime() / 1000) + 86400,
                                        })
                                    }}
                                >
                                    Marker periode
                                </Button>
                            </HStack>
                        </VStack>
                    </Box>
                    {range && (
                        <Box background="danger-soft" borderColor="danger-subtle" borderWidth="1" borderRadius="8" padding="space-12">
                            <HStack justify="space-between" align="center" gap="space-12" wrap>
                                <VStack gap="space-2">
                                    <BodyShort size="small" weight="semibold">
                                        {marked.length} {marked.length === 1 ? 'vakt' : 'vakter'} markert for sletting
                                        {firstMarked ? ` fra ${fmt(firstMarked.start_timestamp)}` : ''}
                                    </BodyShort>
                                    {lockedInRange.length > 0 && (
                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                            {lockedInRange.length} i perioden er låst og blir ikke slettet.
                                        </Detail>
                                    )}
                                </VStack>
                                <HStack gap="space-8">
                                    <Button size="small" variant="tertiary" data-color="neutral" icon={<XMarkIcon aria-hidden />} onClick={reset}>
                                        Nullstill
                                    </Button>
                                    <Button
                                        size="small"
                                        variant="danger"
                                        icon={<TrashIcon aria-hidden />}
                                        loading={loading}
                                        disabled={marked.length === 0 && !manual}
                                        onClick={fetchPreview}
                                    >
                                        Gå videre til sletting
                                    </Button>
                                </HStack>
                            </HStack>
                            {error && !open && (
                                <Alert variant="error" size="small" style={{ marginTop: 'var(--ax-space-8)' }}>
                                    {error}
                                </Alert>
                            )}
                        </Box>
                    )}
                </VStack>
            </HGrid>

            <Modal
                open={open}
                onClose={() => {
                    setOpen(false)
                    setConfirmedRange(null)
                }}
                header={{ heading: 'Bekreft sletting', size: 'small' }}
                width="medium"
            >
                <Modal.Body>
                    {previewData && (
                        <VStack gap="space-16">
                            {previewData.can_delete_count === 0 ? (
                                <Alert variant="warning" size="small">
                                    Ingen vakter i perioden kan slettes.
                                </Alert>
                            ) : (
                                <VStack gap="space-16" style={{ maxHeight: 420, overflowY: 'auto' }}>
                                    {groupByMonth(previewData.can_delete, previewStart).map((month) => (
                                        <VStack key={month.key} gap="space-4">
                                            <MonthHeading>{month.label}</MonthHeading>
                                            <VStack as="ol" gap="space-4" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                                                {month.items.map((p) => {
                                                    const s = byId.get(p.id)
                                                    const color = colorFor(p.user_id)
                                                    return (
                                                        <HStack
                                                            as="li"
                                                            key={p.id}
                                                            justify="space-between"
                                                            align="center"
                                                            gap="space-12"
                                                            wrap={false}
                                                            style={{
                                                                padding: 'var(--ax-space-6) var(--ax-space-12)',
                                                                borderRadius: 'var(--ax-radius-8)',
                                                                borderLeft: `4px solid ${color}`,
                                                                background: 'var(--ax-bg-danger-soft)',
                                                            }}
                                                        >
                                                            <HStack gap="space-8" align="center" wrap={false}>
                                                                <Dot color={color} />
                                                                <BodyShort size="small" weight="semibold">
                                                                    {nameFor(p.user_id)}
                                                                </BodyShort>
                                                            </HStack>
                                                            <Detail
                                                                style={{
                                                                    color: 'var(--ax-text-neutral-subtle)',
                                                                    fontVariantNumeric: 'tabular-nums',
                                                                    whiteSpace: 'nowrap',
                                                                }}
                                                            >
                                                                {s
                                                                    ? `${fmt(s.start_timestamp)} – ${fmt(s.end_timestamp)}`
                                                                    : `${p.start_date} – ${p.end_date}`}
                                                            </Detail>
                                                        </HStack>
                                                    )
                                                })}
                                            </VStack>
                                        </VStack>
                                    ))}
                                </VStack>
                            )}

                            {cannotTotal > 0 && (
                                <Box background="neutral-soft" borderRadius="8" padding="space-12">
                                    <VStack gap="space-8">
                                        <HStack gap="space-6" align="center">
                                            <PadlockLockedIcon aria-hidden />
                                            <BodyShort size="small" weight="semibold">
                                                {cannotTotal} {cannotTotal === 1 ? 'vakt' : 'vakter'} kan ikke slettes
                                            </BodyShort>
                                        </HStack>
                                        <HStack gap="space-6" wrap>
                                            {previewData.cannot_delete_approved_count > 0 && (
                                                <Tag size="xsmall" variant="moderate" data-color="neutral">
                                                    {previewData.cannot_delete_approved_count} godkjent
                                                </Tag>
                                            )}
                                            {previewData.cannot_delete_too_soon_count > 0 && (
                                                <Tag size="xsmall" variant="moderate" data-color="neutral">
                                                    {previewData.cannot_delete_too_soon_count} innen 4 uker
                                                </Tag>
                                            )}
                                            {previewData.cannot_delete_type_count > 0 && (
                                                <Tag size="xsmall" variant="moderate" data-color="neutral">
                                                    {previewData.cannot_delete_type_count} bytte/bistand
                                                </Tag>
                                            )}
                                        </HStack>
                                        {previewData.cannot_delete_examples.map((p) => (
                                            <HStack key={p.id} justify="space-between" gap="space-8" wrap={false}>
                                                <HStack gap="space-6" align="center" wrap={false}>
                                                    <Dot color={colorFor(p.user_id)} />
                                                    <Detail>{nameFor(p.user_id)}</Detail>
                                                </HStack>
                                                <Detail style={{ color: 'var(--ax-text-neutral-subtle)', whiteSpace: 'nowrap' }}>
                                                    {p.start_date} · {p.reason}
                                                </Detail>
                                            </HStack>
                                        ))}
                                    </VStack>
                                </Box>
                            )}

                            {error && (
                                <Alert variant="error" size="small">
                                    {error}
                                </Alert>
                            )}
                        </VStack>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    {previewData && previewData.can_delete_count > 0 && (
                        <Button variant="danger" icon={<TrashIcon aria-hidden />} onClick={handleDelete} loading={deleting}>
                            Slett {previewData.can_delete_count} {previewData.can_delete_count === 1 ? 'vakt' : 'vakter'}
                        </Button>
                    )}
                    <Button
                        variant="tertiary"
                        onClick={() => {
                            setOpen(false)
                            setConfirmedRange(null)
                        }}
                        disabled={deleting}
                    >
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>
        </VStack>
    )
}

export default BulkDeleteSchedules
