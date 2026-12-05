import { Detail } from '@navikt/ds-react'
import { Schedules } from '../../types/types'
import { formatTimestamp, getBytterForVakt, getEffectiveSegments } from '../../utils/bytter'

const formatHours = (seconds: number) => {
    const h = Math.round((seconds / 3600) * 10) / 10
    return `${h.toLocaleString('no-NB')} t`
}

const RemainingVaktTime = ({ schedule, others = [] }: { schedule: Schedules; others?: Schedules[] }) => {
    if (schedule.type !== 'ordinær vakt') return null
    const bytter = getBytterForVakt(schedule, others)
    if (bytter.length === 0) return null

    const start = schedule.start_timestamp
    const total = Math.max(schedule.end_timestamp - start, 1)
    const segments = getEffectiveSegments(schedule, bytter)
    const remaining = segments.reduce((sum, [s, e]) => sum + (e - s), 0)
    const pct = (ts: number) => ((ts - start) / total) * 100

    return (
        <div style={{ marginTop: 'var(--ax-space-8)', maxWidth: '240px' }}>
            <Detail weight="semibold">
                Gjenstående: {formatHours(remaining)} av {formatHours(total)}
            </Detail>
            <div
                aria-hidden
                style={{
                    position: 'relative',
                    height: '8px',
                    margin: 'var(--ax-space-4) 0',
                    backgroundColor: 'var(--ax-bg-warning-moderate)',
                    border: '1px solid var(--ax-border-warning)',
                    borderRadius: 'var(--ax-radius-4)',
                    overflow: 'hidden',
                }}
            >
                {segments.map(([s, e]) => (
                    <div
                        key={s}
                        style={{
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: `${pct(s)}%`,
                            width: `${pct(e) - pct(s)}%`,
                            backgroundColor: 'var(--ax-border-success)',
                        }}
                    />
                ))}
            </div>
            {segments.length === 0 ? (
                <Detail>Hele vakten er byttet bort</Detail>
            ) : (
                segments.map(([s, e]) => (
                    <Detail key={s}>
                        {formatTimestamp(s)} – {formatTimestamp(e)}
                    </Detail>
                ))
            )}
        </div>
    )
}

export default RemainingVaktTime
