import { Schedules } from '../types/types'

export type Interval = [number, number]

const overlaps = (a: Interval, b: Interval) => a[0] < b[1] && b[0] < a[1]

export const subtractIntervals = (range: Interval, blocked: Interval[]): Interval[] => {
    let remaining: Interval[] = [range]
    for (const [bs, be] of blocked) {
        const next: Interval[] = []
        for (const [rs, re] of remaining) {
            if (be <= rs || bs >= re) next.push([rs, re])
            else {
                if (rs < bs) next.push([rs, bs])
                if (be < re) next.push([be, re])
            }
        }
        remaining = next
    }
    return remaining
}

export const isBytte = (s: Pick<Schedules, 'type'>) => s.type === 'bytte'

export const getBytterForVakt = (vakt: Schedules, others: Schedules[] = []): Schedules[] => {
    const range: Interval = [vakt.start_timestamp, vakt.end_timestamp]
    const byId = new Map<string, Schedules>()
    for (const candidate of [...(vakt.vakter ?? []), ...others]) {
        if (!isBytte(candidate) || candidate.id === vakt.id) continue
        if (candidate.group_id !== vakt.group_id || candidate.user_id === vakt.user_id) continue
        if (!overlaps(range, [candidate.start_timestamp, candidate.end_timestamp])) continue
        byId.set(candidate.id, candidate)
    }
    return Array.from(byId.values()).sort((a, b) => a.start_timestamp - b.start_timestamp)
}

export const getEffectiveSegments = (vakt: Schedules, bytter: Schedules[]): Interval[] =>
    subtractIntervals(
        [vakt.start_timestamp, vakt.end_timestamp],
        bytter.map((b): Interval => [b.start_timestamp, b.end_timestamp]).sort((a, b) => a[0] - b[0])
    )

export const findVaktForBytte = (bytte: Schedules, candidates: Schedules[]): Schedules | undefined =>
    candidates.find((c) => c.type === 'ordinær vakt' && (c.vakter ?? []).some((v) => v.id === bytte.id)) ??
    candidates.find(
        (c) =>
            c.type === 'ordinær vakt' &&
            c.group_id === bytte.group_id &&
            c.user_id !== bytte.user_id &&
            overlaps([c.start_timestamp, c.end_timestamp], [bytte.start_timestamp, bytte.end_timestamp])
    )

export const formatTimestamp = (ts: number) =>
    new Date(ts * 1000)
        .toLocaleString('no-NB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        .replace(',', '')
