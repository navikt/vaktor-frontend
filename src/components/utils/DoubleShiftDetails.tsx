import { OverlappingSchedule, Schedules } from '../../types/types'

type Props = {
    vakter: Schedules
    overlapping: OverlappingSchedule[]
    groupName: (groupId: string) => string
    isDarkMode: boolean
}

const DoubleShiftDetails = ({ vakter, overlapping, groupName, isDarkMode }: Props) => {
    const getTextColor = (level: 'primary' | 'secondary' | 'subtle') => {
        if (!isDarkMode) {
            return level === 'primary' ? '#000' : level === 'secondary' ? '#666' : '#999'
        }
        return level === 'primary' ? '#e0e0e0' : level === 'secondary' ? '#b0b0b0' : '#888'
    }
    type Entry = { id: string; label: string; start: number; end: number; hasCost: boolean; isBase: boolean }

    const baseEntry: Entry = {
        id: vakter.id,
        label: `Ordinær (${vakter.group.name})`,
        start: vakter.start_timestamp,
        end: vakter.end_timestamp,
        hasCost: vakter.cost.length > 0 && Number(vakter.cost[vakter.cost.length - 1].total_cost) > 0,
        isBase: true,
    }

    const overlapEntries: Entry[] = overlapping.map((o) => ({
        id: o.id,
        label: groupName(o.group_id),
        start: o.start_timestamp,
        end: o.end_timestamp,
        hasCost: false,
        isBase: false,
    }))

    const entries: Entry[] = [baseEntry, ...overlapEntries].sort((a, b) => {
        if (a.start !== b.start) return a.start - b.start
        const durationDiff = b.end - b.start - (a.end - a.start)
        if (durationDiff !== 0) return durationDiff
        if (a.hasCost !== b.hasCost) return a.hasCost ? -1 : 1
        return 0
    })

    const unionIntervals = (intervals: Array<[number, number]>): Array<[number, number]> => {
        if (intervals.length === 0) return []
        const sorted = [...intervals].sort((a, b) => a[0] - b[0])
        const merged: Array<[number, number]> = [[sorted[0][0], sorted[0][1]]]
        for (let i = 1; i < sorted.length; i++) {
            const last = merged[merged.length - 1]
            if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1])
            else merged.push([sorted[i][0], sorted[i][1]])
        }
        return merged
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

    const claimed: Array<[number, number]> = []
    const resultMap = new Map<
        string,
        {
            compensated: Array<[number, number]>
            blocked: Array<[number, number]>
            compSec: number
            blockedSec: number
            start: number
            end: number
        }
    >()

    entries.forEach((e) => {
        const blocked = unionIntervals(
            unionIntervals([...claimed])
                .map(([cs, ce]): [number, number] => [Math.max(e.start, cs), Math.min(e.end, ce)])
                .filter(([bs, be]) => be > bs)
        )
        const compensated = subtractIntervals([e.start, e.end], blocked)
        compensated.forEach((iv) => claimed.push(iv))
        const compSec = compensated.reduce((sum, [a, b]) => sum + (b - a), 0)
        const blockedSec = blocked.reduce((sum, [a, b]) => sum + (b - a), 0)
        resultMap.set(e.id, { compensated, blocked, compSec, blockedSec, start: e.start, end: e.end })
    })

    const axisMin = Math.min(...entries.map((e) => e.start))
    const axisMax = Math.max(...entries.map((e) => e.end))
    const axisDuration = Math.max(axisMax - axisMin, 1)
    const pct = (ts: number) => `${((ts - axisMin) / axisDuration) * 100}%`
    const widthPct = (s: number, e: number) => `${Math.max(((e - s) / axisDuration) * 100, 0.25)}%`
    const fmtH = (sec: number) => {
        const h = sec / 3600
        return Number.isInteger(h) ? `${h}t` : `${Math.floor(h)}t ${Math.round((h % 1) * 60)}m`
    }

    const green = isDarkMode ? '#2d7a4f' : '#287d44'
    const red = isDarkMode ? '#6b2c2c' : '#f5c6cb'
    const track = isDarkMode ? '#333' : '#e0e0e0'
    const ghost = isDarkMode ? '#2a2a2a' : '#efefef'
    const ghostBorder = isDarkMode ? '#555' : '#ccc'

    const baseResult = resultMap.get(vakter.id)
    if (!baseResult) return null
    const effectiveStart = baseResult.compensated[0]?.[0]
    const effectiveEnd = baseResult.compensated[baseResult.compensated.length - 1]?.[1]
    const fmtDate = (ts: number) =>
        new Date(ts * 1000)
            .toLocaleString('no-NB', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            })
            .replace(',', '')

    return (
        <div style={{ marginTop: '8px' }}>
            <div
                style={{
                    fontSize: '0.75em',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: isDarkMode ? '#f08080' : '#b00',
                    marginBottom: '6px',
                }}
            >
                Dobbeltvakt
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '120px', flexShrink: 0 }}>
                    <div style={{ fontSize: '0.75em', fontWeight: 700, color: getTextColor('primary') }}>Effektiv vakt</div>
                    <div style={{ fontSize: '0.68em', color: getTextColor('subtle') }}>
                        {fmtH(baseResult.compSec)} komp / {fmtH(baseResult.blockedSec)} blokk
                    </div>
                </div>
                <div style={{ flex: 1, position: 'relative', height: '14px' }}>
                    <div
                        style={{
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: '2px',
                            backgroundColor: track,
                        }}
                    />
                    <div
                        style={{
                            position: 'absolute',
                            left: pct(baseResult.start),
                            width: widthPct(baseResult.start, baseResult.end),
                            height: '100%',
                            backgroundColor: ghost,
                            border: `1px solid ${ghostBorder}`,
                            borderRadius: '3px',
                            boxSizing: 'border-box',
                        }}
                    />
                    {baseResult.blocked.map(([bs, be], idx) => (
                        <div
                            key={`b-base-${idx}`}
                            style={{
                                position: 'absolute',
                                left: pct(bs),
                                width: widthPct(bs, be),
                                height: '100%',
                                backgroundColor: red,
                                borderRadius: '2px',
                            }}
                        />
                    ))}
                    {baseResult.compensated.map(([cs, ce], idx) => (
                        <div
                            key={`c-base-${idx}`}
                            style={{
                                position: 'absolute',
                                left: pct(cs),
                                width: widthPct(cs, ce),
                                height: '100%',
                                backgroundColor: green,
                                borderRadius: '2px',
                            }}
                        />
                    ))}
                </div>
            </div>
            <div style={{ marginTop: '4px', fontSize: '0.68em', color: getTextColor('secondary') }}>
                {effectiveStart && effectiveEnd ? `${fmtDate(effectiveStart)} – ${fmtDate(effectiveEnd)}` : 'Ingen kompensert periode'}
            </div>
        </div>
    )
}

export default DoubleShiftDetails
