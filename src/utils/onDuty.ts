import { Schedules, User } from '../types/types'
import { buildBytteIndex, getBytterForVakt, getEffectiveSegments } from './bytter'

export type DutyInterval = { start: number; end: number; user: User; kind: 'vakt' | 'bytte'; vakt: Schedules }

const isOrdinary = (s: Schedules) => s.type === 'ordinær vakt'
const isBistand = (s: Schedules) => s.type === 'bistand' || s.type === 'bakvakt'

/** Hvem som faktisk har vakt når, etter at bytter er trukket fra opprinnelig vakthaver. */
export const buildDutyIntervals = (schedules: Schedules[]): DutyInterval[] => {
    const index = buildBytteIndex(schedules)
    const result: DutyInterval[] = []
    for (const vakt of schedules.filter(isOrdinary)) {
        const bytter = getBytterForVakt(vakt, schedules, index)
        for (const [start, end] of getEffectiveSegments(vakt, bytter)) result.push({ start, end, user: vakt.user, kind: 'vakt', vakt })
        for (const b of bytter) {
            const start = Math.max(b.start_timestamp, vakt.start_timestamp)
            const end = Math.min(b.end_timestamp, vakt.end_timestamp)
            if (end > start) result.push({ start, end, user: b.user, kind: 'bytte', vakt })
        }
    }
    return result.sort((a, b) => a.start - b.start)
}

export const dutyAt = (intervals: DutyInterval[], t: number) => intervals.find((i) => i.start <= t && t < i.end)

const sameUser = (a: User, b: User) => a.id?.toUpperCase() === b.id?.toUpperCase()

/** Slår sammen sammenhengende intervaller for samme person, så «til» viser når personen faktisk går av. */
export const dutyEndFor = (intervals: DutyInterval[], current: DutyInterval) => {
    let end = current.end
    for (const i of intervals) if (i.start <= end && i.end > end && sameUser(i.user, current.user)) end = i.end
    return end
}

/** Sammenhengende intervaller for samme person er allerede slått sammen av `dutyEndFor`, så første intervall etter er neste vaktskifte. */
export const nextDuty = (intervals: DutyInterval[], t: number, current?: DutyInterval) => {
    const from = current ? dutyEndFor(intervals, current) : t
    return intervals.find((i) => i.start >= from)
}

export const bistandAt = (schedules: Schedules[], t: number) => {
    const byId = new Map<string, Schedules>()
    for (const s of schedules) {
        for (const c of [s, ...(s.vakter ?? [])]) if (isBistand(c) && c.start_timestamp <= t && t < c.end_timestamp) byId.set(c.id, c)
    }
    return Array.from(byId.values())
}
