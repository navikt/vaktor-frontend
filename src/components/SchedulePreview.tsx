import { Modal, Button, Table, Alert, Heading, BodyShort, Box, Detail, HStack, VStack } from '@navikt/ds-react'
import { EyeIcon } from '@navikt/aksel-icons'
import moment from 'moment'
import { useState } from 'react'

interface PreviewPeriod {
    start_timestamp: number
    end_timestamp: number
    start_date: string
    end_date: string
    user_id: string
    week_numbers: string
}

interface OverlappingPeriod {
    start_date: string
    end_date: string
    user_id: string
}

interface PreviewWarning {
    message: string
    overlapping_count: number
    overlapping_periods: OverlappingPeriod[]
}

interface PreviewData {
    start_date: string
    end_date: string
    total_periods: number
    periods: PreviewPeriod[]
    rollover_day: number
    rollover_time: number
    warning?: PreviewWarning
}

interface SchedulePreviewProps {
    groupId: string
    userIds: string[]
    users: Record<string, string>
    startTimestamp: number
    endTimestamp: number
    rolloverDay: number
    rolloverTime: number
    onConfirm: () => void
    disabled?: boolean
    colorFor?: (userId: string) => string
}

const SchedulePreview = ({
    groupId,
    userIds,
    users,
    startTimestamp,
    endTimestamp,
    rolloverDay,
    rolloverTime,
    onConfirm,
    disabled = false,
    colorFor = () => 'var(--ax-border-neutral-subtle)',
}: SchedulePreviewProps) => {
    const [open, setOpen] = useState(false)
    const [previewData, setPreviewData] = useState<PreviewData | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const fetchPreview = async () => {
        setLoading(true)
        setError('')

        const url = `/api/preview_schedule?group_id=${groupId}&start_timestamp=${startTimestamp}&end_timestamp=${endTimestamp}&rollover_day=${rolloverDay}&rollover_time=${rolloverTime}`
        const fetchOptions = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(userIds),
        }

        try {
            const response = await fetch(url, fetchOptions)
            if (!response.ok) {
                const errorData = await response.json()
                setError(errorData.detail || 'Kunne ikke hente forhåndsvisning')
                setLoading(false)
                return
            }

            const data = await response.json()
            setPreviewData(data)
            setOpen(true)
        } catch (err) {
            setError('Nettverksfeil ved henting av forhåndsvisning')
        } finally {
            setLoading(false)
        }
    }

    const handleConfirm = () => {
        setOpen(false)
        onConfirm()
    }

    const nameOf = (userId: string) => users[userId?.toUpperCase()] ?? userId
    const fmt = (sec: number) => moment.unix(sec).format('ddd DD.MM HH:mm')
    const months = previewData
        ? previewData.periods.slice(0, 100).reduce<Array<{ key: string; label: string; periods: PreviewPeriod[] }>>((acc, period) => {
              const m = moment.unix(period.start_timestamp)
              const key = m.format('YYYY-MM')
              const last = acc[acc.length - 1]
              if (last && last.key === key) last.periods.push(period)
              else acc.push({ key, label: m.format('MMMM YYYY'), periods: [period] })
              return acc
          }, [])
        : []
    const dayName = rolloverDay === 0 ? 'mandag' : rolloverDay === 2 ? 'onsdag' : `dag ${rolloverDay}`

    return (
        <VStack gap="space-8" align="end">
            <Button variant="secondary" onClick={fetchPreview} loading={loading} disabled={disabled} icon={<EyeIcon aria-hidden />}>
                Forhåndsvis ny vaktperiode
            </Button>
            {error && !open && (
                <Alert variant="error" size="small">
                    {error}
                </Alert>
            )}

            <Modal open={open} onClose={() => setOpen(false)} header={{ heading: 'Forhåndsvisning av vaktplan', size: 'small' }} width="medium">
                <Modal.Body>
                    {previewData && (
                        <VStack gap="space-16">
                            <Box background="neutral-soft" borderRadius="12" padding="space-16">
                                <BodyShort weight="semibold">
                                    {previewData.start_date} – {previewData.end_date}
                                </BodyShort>
                                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                    Vaktbytte {dayName} kl. {String(rolloverTime).padStart(2, '0')}:00
                                </Detail>
                            </Box>

                            {previewData.warning && (
                                <Alert variant="warning">
                                    <Heading size="xsmall" level="3" spacing>
                                        Overlappende vakter
                                    </Heading>
                                    <BodyShort spacing>{previewData.warning.message}</BodyShort>
                                    <BodyShort spacing>Antall overlappende vakter: {previewData.warning.overlapping_count}</BodyShort>
                                    {previewData.warning.overlapping_periods.length > 0 && (
                                        <Table size="small">
                                            <Table.Header>
                                                <Table.Row>
                                                    <Table.HeaderCell>Vakthaver</Table.HeaderCell>
                                                    <Table.HeaderCell>Fra</Table.HeaderCell>
                                                    <Table.HeaderCell>Til</Table.HeaderCell>
                                                </Table.Row>
                                            </Table.Header>
                                            <Table.Body>
                                                {previewData.warning.overlapping_periods.map((period, idx) => (
                                                    <Table.Row key={idx}>
                                                        <Table.DataCell>{nameOf(period.user_id)}</Table.DataCell>
                                                        <Table.DataCell>{period.start_date}</Table.DataCell>
                                                        <Table.DataCell>{period.end_date}</Table.DataCell>
                                                    </Table.Row>
                                                ))}
                                            </Table.Body>
                                        </Table>
                                    )}
                                </Alert>
                            )}

                            <VStack gap="space-16" style={{ maxHeight: 480, overflowY: 'auto' }}>
                                {months.map((month) => (
                                    <VStack key={month.key} gap="space-4">
                                        <Detail
                                            weight="semibold"
                                            style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                                        >
                                            {month.label}
                                        </Detail>
                                        <VStack as="ol" gap="space-4" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                                            {month.periods.map((period, idx) => {
                                                const color = colorFor(period.user_id)
                                                return (
                                                    <HStack
                                                        as="li"
                                                        key={idx}
                                                        justify="space-between"
                                                        align="center"
                                                        gap="space-12"
                                                        wrap={false}
                                                        style={{
                                                            padding: 'var(--ax-space-8) var(--ax-space-12)',
                                                            borderRadius: 'var(--ax-radius-8)',
                                                            borderLeft: `4px solid ${color}`,
                                                            background: 'var(--ax-bg-neutral-soft)',
                                                        }}
                                                    >
                                                        <HStack gap="space-12" align="center" wrap={false} style={{ minWidth: 0 }}>
                                                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)', width: 56, flexShrink: 0 }}>
                                                                Uke {period.week_numbers}
                                                            </Detail>
                                                            <span
                                                                aria-hidden
                                                                style={{
                                                                    width: 10,
                                                                    height: 10,
                                                                    borderRadius: '50%',
                                                                    background: color,
                                                                    flexShrink: 0,
                                                                }}
                                                            />
                                                            <BodyShort
                                                                size="small"
                                                                weight="semibold"
                                                                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                                            >
                                                                {nameOf(period.user_id)}
                                                            </BodyShort>
                                                        </HStack>
                                                        <Detail
                                                            style={{
                                                                color: 'var(--ax-text-neutral-subtle)',
                                                                fontVariantNumeric: 'tabular-nums',
                                                                whiteSpace: 'nowrap',
                                                            }}
                                                        >
                                                            {period.start_timestamp ? fmt(period.start_timestamp) : period.start_date} –{' '}
                                                            {period.end_timestamp ? fmt(period.end_timestamp) : period.end_date}
                                                        </Detail>
                                                    </HStack>
                                                )
                                            })}
                                        </VStack>
                                    </VStack>
                                ))}
                            </VStack>
                            {previewData.periods.length > 100 && <Detail>Viser 100 av {previewData.periods.length} perioder</Detail>}
                        </VStack>
                    )}
                    {error && <Alert variant="error">{error}</Alert>}
                </Modal.Body>
                <Modal.Footer>
                    {previewData && !previewData.warning && <Button onClick={handleConfirm}>Bekreft og opprett vakter</Button>}
                    {previewData && previewData.warning && <Button disabled>Kan ikke opprette (overlapp)</Button>}
                    <Button variant="tertiary" onClick={() => setOpen(false)}>
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>
        </VStack>
    )
}

export default SchedulePreview
