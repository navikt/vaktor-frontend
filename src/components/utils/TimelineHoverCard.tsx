import moment from 'moment'
import { BodyShort, Detail, HStack, Tag, VStack } from '@navikt/ds-react'
import { Schedules } from '../../types/types'

export type ShiftKind = 'vakt' | 'bytte' | 'bistand'

export const shiftKind = (schedule: Schedules, barKind: 'vakt' | 'bytte'): ShiftKind =>
    schedule.type === 'bistand' || schedule.type === 'bakvakt' ? 'bistand' : barKind === 'bytte' ? 'bytte' : 'vakt'

export const KIND_LABEL: Record<ShiftKind, string> = { vakt: 'Vakt', bytte: 'Bytte', bistand: 'Bistand' }
export const KIND_COLOR = { vakt: 'success', bytte: 'warning', bistand: 'info' } as const

const durationText = (sec: number) => {
    const hours = Math.round(sec / 3600)
    const days = Math.floor(hours / 24)
    const rest = hours % 24
    if (days === 0) return `${hours} t`
    return rest === 0 ? `${days} d` : `${days} d ${rest} t`
}

export const shiftDuration = (start: number, end: number) => durationText(Math.max(end - start, 0))

export const shiftStatus = (start: number, end: number, nowMs = Date.now()) => {
    const now = nowMs / 1000
    if (now >= start && now < end) {
        return { label: `Pågår · ${durationText(end - now)} igjen`, color: 'success' as const, progress: (now - start) / (end - start) }
    }
    if (now < start) return { label: `Starter ${moment(start * 1000).fromNow()}`, color: 'info' as const, progress: 0 }
    return { label: `Avsluttet ${moment(end * 1000).fromNow()}`, color: 'neutral' as const, progress: 1 }
}

export const formatShiftTime = (sec: number) => moment(sec * 1000).format('ddd D. MMM HH:mm')

type HoverProps = {
    name: string
    isMine: boolean
    groupName: string
    kind: ShiftKind
    start: number
    end: number
    color: string
    anchor: DOMRect
    onMouseEnter?: () => void
    onMouseLeave?: () => void
}

const CARD_WIDTH = 280

const TimelineHoverCard = ({ name, isMine, groupName, kind, start, end, color, anchor, onMouseEnter, onMouseLeave }: HoverProps) => {
    const status = shiftStatus(start, end)
    const viewportWidth = typeof window === 'undefined' ? 1200 : window.innerWidth
    const visibleLeft = Math.max(anchor.left, 8)
    const visibleRight = Math.min(anchor.right, viewportWidth - 8)
    const center = (visibleLeft + visibleRight) / 2
    const left = Math.min(Math.max(center - CARD_WIDTH / 2, 8), viewportWidth - CARD_WIDTH - 8)
    const above = anchor.top > 200
    const top = above ? anchor.top - 8 : anchor.bottom + 8

    return (
        <div
            role="presentation"
            className="timeline-hover-card"
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            style={{
                position: 'fixed',
                left,
                top,
                width: CARD_WIDTH,
                transform: above ? 'translateY(-100%)' : undefined,
                zIndex: 1000,
                background: 'var(--ax-bg-raised)',
                border: '1px solid var(--ax-border-neutral-subtle)',
                borderTop: `4px solid ${color}`,
                borderRadius: 'var(--ax-radius-12)',
                boxShadow: 'var(--ax-shadow-dialog)',
                padding: 'var(--ax-space-12)',
            }}
        >
            <VStack gap="space-6">
                <HStack justify="space-between" align="center" gap="space-8" wrap={false}>
                    <BodyShort weight="semibold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {name}
                        {isMine ? ' (deg)' : ''}
                    </BodyShort>
                    <Tag size="xsmall" variant="moderate" data-color={KIND_COLOR[kind]}>
                        {KIND_LABEL[kind]}
                    </Tag>
                </HStack>
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)', marginTop: -4 }}>{groupName}</Detail>
                <BodyShort size="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatShiftTime(start)} – {formatShiftTime(end)}
                </BodyShort>
                <HStack justify="space-between" align="center" gap="space-8">
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{shiftDuration(start, end)}</Detail>
                    <Detail weight="semibold" style={{ color: `var(--ax-text-${status.color})` }}>
                        {status.label}
                    </Detail>
                </HStack>
                {status.progress > 0 && status.progress < 1 && (
                    <div style={{ height: 4, borderRadius: 2, background: 'var(--ax-border-neutral-subtle)', overflow: 'hidden' }}>
                        <div style={{ width: `${status.progress * 100}%`, height: '100%', background: 'var(--ax-bg-success-strong)' }} />
                    </div>
                )}
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Klikk for detaljer</Detail>
            </VStack>
        </div>
    )
}

export default TimelineHoverCard
