import { forwardRef, useState } from 'react'
import { BodyShort, Box, Button, Detail, HStack, Tag, Tooltip, VStack } from '@navikt/ds-react'
import { FirstAidKitIcon, PadlockLockedIcon, PlusIcon, RecycleIcon, TrashIcon } from '@navikt/aksel-icons'
import moment from 'moment'
import { Schedules } from '../../types/types'
import { statusLabel } from '../utils/StatusTag'
import { ChangeModel, formatHours } from '../utils/VaktChanges'
import ShiftBar from './ShiftBar'

type Change = { schedule: Schedules; kind: 'bytte' | 'bistand'; absorbed?: boolean }

type Props = {
    vakt: Schedules
    model: ChangeModel
    bytter: Schedules[]
    color: string
    isMine: boolean
    myId?: string
    highlighted: boolean
    onAddChange: () => void
    onDeleteChange: (id: string) => Promise<boolean>
    now: number
    colorFor: (userId: string) => string
}

const fmt = (ts: number) => moment(ts * 1000).format('ddd D. MMM HH:mm')
const weekLabel = (start: number, end: number) => {
    const a = moment(start * 1000).isoWeek()
    const b = moment(end * 1000 - 1).isoWeek()
    return a === b ? `Uke ${a}` : `Uke ${a}–${b}`
}

const timeStatus = (start: number, end: number, now: number) =>
    now < start
        ? { label: 'Fremtidig', color: 'neutral' as const }
        : now < end
          ? { label: 'Pågår', color: 'info' as const }
          : { label: 'Ferdig', color: 'neutral' as const }

const ChangeRow = ({ change, myId, onDelete }: { change: Change; myId?: string; onDelete: (id: string) => Promise<boolean> }) => {
    const [confirming, setConfirming] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [error, setError] = useState(false)
    const { schedule: s, kind } = change
    const locked = s.approve_level > 0
    const mine = !!myId && s.user_id?.toUpperCase() === myId.toUpperCase()

    return (
        <HStack
            as="li"
            gap="space-8"
            align="center"
            wrap={false}
            style={{ padding: 'var(--ax-space-8) 0', borderTop: '1px solid var(--ax-border-neutral-subtleA)' }}
        >
            <span aria-hidden style={{ display: 'flex', fontSize: 20, flexShrink: 0 }}>
                {kind === 'bytte' ? (
                    <RecycleIcon style={{ color: 'var(--ax-text-warning)' }} />
                ) : (
                    <FirstAidKitIcon style={{ color: 'var(--ax-text-info)' }} />
                )}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <BodyShort size="small">
                    {kind === 'bytte' ? 'Bytte' : 'Bistand'} · <b>{s.user.name}</b>
                    {mine ? ' (deg)' : ''}
                </BodyShort>
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                    {fmt(s.start_timestamp)} – {fmt(s.end_timestamp)}
                    {change.absorbed ? ' · inngår nå i egen vakt' : ''}
                </Detail>
            </div>
            <BodyShort size="small" weight="semibold" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                {formatHours(s.end_timestamp - s.start_timestamp)}
            </BodyShort>
            <div style={{ minWidth: 96, display: 'flex', justifyContent: 'flex-end' }}>
                {locked ? (
                    <Tooltip content={`Kan ikke slettes: ${statusLabel(s.approve_level).toLowerCase()}`}>
                        <Tag size="xsmall" variant="outline" data-color="neutral" icon={<PadlockLockedIcon aria-hidden />}>
                            Låst
                        </Tag>
                    </Tooltip>
                ) : confirming ? (
                    <HStack gap="space-4" wrap={false}>
                        <Button
                            size="xsmall"
                            variant="primary"
                            data-color="danger"
                            loading={deleting}
                            onClick={async () => {
                                setDeleting(true)
                                setError(false)
                                const ok = await onDelete(s.id)
                                setDeleting(false)
                                if (!ok) setError(true)
                                setConfirming(false)
                            }}
                        >
                            Slett
                        </Button>
                        <Button size="xsmall" variant="tertiary" data-color="neutral" disabled={deleting} onClick={() => setConfirming(false)}>
                            Avbryt
                        </Button>
                    </HStack>
                ) : (
                    <Button
                        size="xsmall"
                        variant="tertiary"
                        data-color="danger"
                        icon={<TrashIcon aria-hidden />}
                        onClick={() => setConfirming(true)}
                        aria-label={`Slett ${kind} for ${s.user.name}`}
                    >
                        {error ? 'Prøv igjen' : 'Slett'}
                    </Button>
                )}
            </div>
        </HStack>
    )
}

const VaktCard = forwardRef<HTMLDivElement, Props>(
    ({ vakt, model, bytter, color, isMine, myId, highlighted, onAddChange, onDeleteChange, now, colorFor }, ref) => {
        const status = timeStatus(vakt.start_timestamp, vakt.end_timestamp, now)
        const locked = vakt.approve_level > 0
        // Ta med alle registrerte bytter, også de som ikke lenger trekkes fra vakta (f.eks. når den som
        // hadde byttet har overtatt hele vakta), slik at de fortsatt kan ses og slettes.
        const childBytter = (vakt.vakter ?? []).filter((v) => v.type === 'bytte' && !bytter.some((b) => b.id === v.id))
        const changes: Change[] = [
            ...bytter.map((schedule) => ({ schedule, kind: 'bytte' as const })),
            ...childBytter.map((schedule) => ({
                schedule,
                kind: 'bytte' as const,
                absorbed: schedule.user_id?.toUpperCase() === vakt.user_id?.toUpperCase(),
            })),
            ...(vakt.vakter ?? [])
                .filter((v) => v.type === 'bistand' || v.type === 'bakvakt')
                .map((schedule) => ({ schedule, kind: 'bistand' as const })),
        ].sort((a, b) => a.schedule.start_timestamp - b.schedule.start_timestamp)

        return (
            <Box
                ref={ref}
                background="raised"
                borderColor={highlighted ? 'accent' : 'neutral-subtle'}
                borderWidth="1"
                borderRadius="12"
                className={highlighted ? 'vakt-card--highlight' : undefined}
                style={{
                    borderLeft: `6px solid ${color}`,
                    padding: 'var(--ax-space-16) var(--ax-space-20)',
                    boxShadow: highlighted ? '0 0 0 1px var(--ax-border-accent)' : undefined,
                    opacity: status.label === 'Ferdig' && !highlighted ? 0.85 : undefined,
                    scrollMarginTop: 'var(--ax-space-24)',
                }}
            >
                <VStack gap="space-12">
                    <HStack justify="space-between" align="start" gap="space-12" wrap>
                        <VStack gap="space-2" style={{ minWidth: 0 }}>
                            <HStack gap="space-8" align="center" wrap>
                                <BodyShort weight="semibold" size="large">
                                    {vakt.user.name}
                                </BodyShort>
                                {isMine && (
                                    <Tag size="xsmall" variant="strong" data-color="accent">
                                        Din vakt
                                    </Tag>
                                )}
                                <Tag size="xsmall" variant="moderate" data-color={status.color}>
                                    {status.label}
                                </Tag>
                                {locked && (
                                    <Tooltip content="Vakta er godkjent og kan ikke endres. Be vaktsjef avgodkjenne hvis noe må rettes.">
                                        <Tag size="xsmall" variant="outline" data-color="neutral" icon={<PadlockLockedIcon aria-hidden />}>
                                            Låst · {statusLabel(vakt.approve_level).toLowerCase()}
                                        </Tag>
                                    </Tooltip>
                                )}
                            </HStack>
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                {weekLabel(vakt.start_timestamp, vakt.end_timestamp)} · {fmt(vakt.start_timestamp)} – {fmt(vakt.end_timestamp)}
                            </Detail>
                        </VStack>
                        {!locked && (
                            <Button size="small" variant="secondary" icon={<PlusIcon aria-hidden />} onClick={onAddChange}>
                                Legg til endring
                            </Button>
                        )}
                    </HStack>

                    <ShiftBar
                        model={model}
                        ownerColor={color}
                        ownerName={vakt.user.name}
                        now={now}
                        spanColor={(id) => {
                            const b = bytter.find((x) => x.id === id)
                            return b ? colorFor(b.user_id) : undefined
                        }}
                    />

                    {changes.length > 0 && (
                        <VStack as="ul" gap="space-0" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                            {changes.map((c) => (
                                <ChangeRow key={c.schedule.id} change={c} myId={myId} onDelete={onDeleteChange} />
                            ))}
                        </VStack>
                    )}
                </VStack>
            </Box>
        )
    }
)
VaktCard.displayName = 'VaktCard'

export default VaktCard
