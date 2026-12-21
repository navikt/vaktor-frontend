import { CSSProperties } from 'react'
import { Detail, HStack, VStack } from '@navikt/ds-react'
import { formatTimestamp, Interval } from '../../utils/bytter'
import { ChangeModel, formatHours } from '../utils/VaktChanges'
import { axisDays } from '../../utils/timeAxis'

const BYTTE_COLOR = 'var(--ax-bg-warning-strong)'
const BISTAND_COLOR = 'var(--ax-bg-info-strong)'

const sumOf = (intervals: Interval[]) => intervals.reduce((sum, [s, e]) => sum + (e - s), 0)
const after = (intervals: Interval[], t: number): Interval[] => intervals.flatMap(([s, e]): Interval[] => (e <= t ? [] : [[Math.max(s, t), e]]))

type Props = {
    model: ChangeModel
    ownerColor: string
    ownerName: string
    now: number
    showLegend?: boolean
    showAxis?: boolean
    spanColor?: (spanId: string) => string | undefined
}

/** Fordeling av en vakt: egen tid, bytter og bistand, med «nå»-markør og hvor mye som gjenstår av opprinnelig vakt. */
const ShiftBar = ({ model, ownerColor, ownerName, now, showLegend = true, showAxis = true, spanColor }: Props) => {
    const days = axisDays(model.start, model.end)
    const span = Math.max(model.end - model.start, 1)
    const pct = (ts: number) => ((ts - model.start) / span) * 100
    const ongoing = now > model.start && now < model.end
    const bytteSec = model.bytter.reduce((sum, b) => sum + (b.end - b.start), 0)
    const ownPct = Math.round((model.remainingSec / Math.max(model.totalSec, 1)) * 100)
    const ownLeftNow = ongoing ? sumOf(after(model.remaining, now)) : null

    const block = (key: string, s: number, e: number, style: CSSProperties, title: string) => (
        <span
            key={key}
            title={`${title}: ${formatTimestamp(s)} – ${formatTimestamp(e)}`}
            style={{ position: 'absolute', left: `${pct(s)}%`, width: `${Math.max(pct(e) - pct(s), 0.5)}%`, ...style }}
        />
    )

    return (
        <VStack gap="space-6">
            <div
                role="img"
                aria-label={`${ownerName} har ${formatHours(model.remainingSec)} av ${formatHours(model.totalSec)} av opprinnelig vakt${
                    model.bytter.length > 0 ? `, ${formatHours(bytteSec)} er byttet bort` : ''
                }${ownLeftNow !== null ? `, ${formatHours(ownLeftNow)} igjen fra nå` : ''}`}
                style={{
                    position: 'relative',
                    height: 18,
                    borderRadius: 'var(--ax-radius-4)',
                    background: 'var(--ax-bg-neutral-moderate)',
                    overflow: 'hidden',
                }}
            >
                {model.remaining.map(([s, e], i) => block(`r${i}`, s, e, { top: 0, bottom: 0, background: ownerColor }, `Egen vakt · ${ownerName}`))}
                {model.bytter.map((b) => {
                    const c = spanColor?.(b.id) ?? BYTTE_COLOR
                    return block(
                        `b${b.id}`,
                        b.start,
                        b.end,
                        {
                            top: 0,
                            bottom: 0,
                            background: `repeating-linear-gradient(135deg, ${c} 0 6px, color-mix(in srgb, ${c} 55%, var(--ax-bg-neutral-moderate)) 6px 12px)`,
                        },
                        `Bytte · ${b.label}`
                    )
                })}
                {days.slice(1).map((d) => (
                    <span
                        key={`d${d.start}`}
                        aria-hidden
                        style={{
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: `${pct(d.start)}%`,
                            width: 1,
                            background: 'color-mix(in srgb, var(--ax-bg-default) 55%, transparent)',
                        }}
                    />
                ))}
                {ongoing && (
                    <span
                        aria-hidden
                        title={`Nå: ${formatTimestamp(now)}`}
                        style={{
                            position: 'absolute',
                            top: -2,
                            bottom: -2,
                            left: `calc(${pct(now)}% - 1px)`,
                            width: 2,
                            background: 'var(--ax-bg-danger-strong)',
                            boxShadow: '0 0 0 1px var(--ax-bg-raised)',
                        }}
                    />
                )}
            </div>
            {model.bistand.length > 0 && (
                <div aria-hidden style={{ position: 'relative', height: 6, marginTop: -2 }}>
                    {model.bistand.map((b) =>
                        block(`s${b.id}`, b.start, b.end, { top: 0, bottom: 0, background: BISTAND_COLOR, borderRadius: 3 }, `Bistand · ${b.label}`)
                    )}
                </div>
            )}
            {showAxis && (
                <div aria-hidden style={{ position: 'relative', height: 16, marginTop: -2 }}>
                    {days.map((d) => {
                        const width = pct(d.end) - pct(d.start)
                        return (
                            <Detail
                                as="span"
                                key={d.start}
                                title={d.date.format('dddd D. MMMM')}
                                style={{
                                    position: 'absolute',
                                    left: `${pct(d.start)}%`,
                                    width: `${width}%`,
                                    textAlign: 'center',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    color: d.weekend ? 'var(--ax-text-neutral-subtle)' : 'var(--ax-text-neutral)',
                                    fontSize: 'var(--ax-font-size-small)',
                                }}
                            >
                                {width >= 9 ? d.date.format('ddd D.') : width >= 3 ? d.date.format('D.') : ''}
                            </Detail>
                        )
                    })}
                    {ongoing && (
                        <Detail
                            as="span"
                            weight="semibold"
                            style={{
                                position: 'absolute',
                                left: `${pct(now)}%`,
                                top: 0,
                                transform: 'translateX(-50%)',
                                padding: '0 var(--ax-space-4)',
                                borderRadius: 'var(--ax-radius-4)',
                                background: 'var(--ax-bg-danger-strong)',
                                color: 'var(--ax-text-danger-contrast)',
                                whiteSpace: 'nowrap',
                                zIndex: 1,
                            }}
                        >
                            Nå
                        </Detail>
                    )}
                </div>
            )}
            {showLegend && (
                <HStack gap="space-12" align="center" wrap>
                    <Detail weight="semibold">
                        {model.bytter.length > 0 ? 'Igjen av opprinnelig vakt: ' : 'Egen vakt: '}
                        {formatHours(model.remainingSec)} av {formatHours(model.totalSec)}
                        {model.bytter.length > 0 && ` (${ownPct} %)`}
                    </Detail>
                    {model.bytter.length > 0 && (
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{formatHours(bytteSec)} byttet bort</Detail>
                    )}
                    {ownLeftNow !== null && (
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                            {ownLeftNow > 0 ? `${formatHours(ownLeftNow)} egen tid igjen fra nå` : 'Ingen egen tid igjen'}
                        </Detail>
                    )}
                </HStack>
            )}
        </VStack>
    )
}

export default ShiftBar
