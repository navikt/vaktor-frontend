import { Cost, Schedules } from '../types/types'

export type GroupBy = 'group' | 'koststed' | 'none'

export const WAITING_FOR_CALCULATION = new Set([2, 6])

export const sortCosts = (costs: Cost[] = []) => [...costs].sort((a, b) => Number(a.order_id) - Number(b.order_id))

export const getCostSummary = (vakt: Schedules) => {
    const runs = sortCosts(vakt.cost)
    const latest = runs[runs.length - 1]
    const previous = runs[runs.length - 2]
    return {
        total: latest ? Number(latest.total_cost) || 0 : null,
        diff: latest && previous ? (Number(latest.total_cost) || 0) - (Number(previous.total_cost) || 0) : null,
        koststed: latest?.koststed,
    }
}

export const getCalculationErrors = (vakt: Schedules) =>
    WAITING_FOR_CALCULATION.has(vakt.approve_level) ? (vakt.error_messages ?? []).filter((e) => !e.ok && e.error) : []

export const durationHours = (vakt: Schedules) => Math.max(vakt.end_timestamp - vakt.start_timestamp, 0) / 3600

export const groupSchedules = (vaktliste: Schedules[], groupBy: GroupBy, groupKeyFn?: (s: Schedules) => string) => {
    const keyOf = (s: Schedules) => {
        if (groupKeyFn) return groupKeyFn(s)
        if (groupBy === 'none') return ''
        if (groupBy === 'koststed') return getCostSummary(s).koststed || 'Ukjent koststed'
        return s.group.name
    }
    const groups = new Map<string, Schedules[]>()
    for (const s of vaktliste) {
        const key = keyOf(s)
        groups.set(key, [...(groups.get(key) ?? []), s])
    }
    if (!groupKeyFn && groupBy === 'group') groups.forEach((list) => list.sort((a, b) => a.start_timestamp - b.start_timestamp))
    return Array.from(groups.entries()).map(([key, schedules]) => ({ key, schedules }))
}
