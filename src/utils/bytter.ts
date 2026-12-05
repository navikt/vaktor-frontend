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

export type BytteIndex = { ownerOf: Map<string, string>; bytterByGroup: Map<string, Schedules[]> }

export const buildBytteIndex = (list: Schedules[]): BytteIndex => {
    const ownerOf = new Map<string, string>()
    const bytterByGroup = new Map<string, Schedules[]>()
    for (const s of list) {
        if (s.type === 'ordinær vakt') (s.vakter ?? []).forEach((v) => ownerOf.set(v.id, s.id))
        if (isBytte(s)) bytterByGroup.set(s.group_id, [...(bytterByGroup.get(s.group_id) ?? []), s])
    }
    return { ownerOf, bytterByGroup }
}

export const getBytterForVakt = (vakt: Schedules, others: Schedules[] = [], index: BytteIndex = buildBytteIndex(others)): Schedules[] => {
    const range: Interval = [vakt.start_timestamp, vakt.end_timestamp]
    const own = new Set((vakt.vakter ?? []).map((v) => v.id))
    const byId = new Map<string, Schedules>()
    for (const candidate of [...(vakt.vakter ?? []), ...(index.bytterByGroup.get(vakt.group_id) ?? [])]) {
        if (!isBytte(candidate) || candidate.id === vakt.id) continue
        const owner = index.ownerOf.get(candidate.id)
        if (owner && owner !== vakt.id && !own.has(candidate.id)) continue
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
