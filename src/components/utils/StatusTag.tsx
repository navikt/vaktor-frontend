import { ComponentProps } from 'react'
import { Tag } from '@navikt/ds-react'

export type AkselColor = NonNullable<ComponentProps<typeof Tag>['data-color']>

const STATUS: Record<number, { label: string; color: AkselColor }> = {
    0: { label: 'Trenger godkjenning', color: 'neutral' },
    1: { label: 'Godkjent av ansatt', color: 'info' },
    2: { label: 'Venter på utregning', color: 'warning' },
    3: { label: 'Godkjent av vaktsjef', color: 'success' },
    4: { label: 'Godkjent av BDM', color: 'meta-purple' },
    5: { label: 'Overført til lønn', color: 'accent' },
    6: { label: 'Venter på diff-utregning', color: 'warning' },
    7: { label: 'Diff utregnet', color: 'success' },
    8: { label: 'Overført etter rekjøring', color: 'accent' },
    99: { label: 'Ingen tid', color: 'neutral' },
}

export const statusLabel = (level: number) => STATUS[level]?.label ?? `Status ${level}`
export const statusColor = (level: number): AkselColor => STATUS[level]?.color ?? 'neutral'

const StatusTag = ({ level }: { level: number }) => {
    const status = STATUS[level] ?? { label: `Status ${level}`, color: 'neutral' as const }
    return (
        <Tag size="small" variant="moderate" data-color={status.color} style={{ whiteSpace: 'nowrap' }}>
            {status.label}
        </Tag>
    )
}

export default StatusTag
