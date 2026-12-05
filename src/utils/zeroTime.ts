import { Schedules } from '../types/types'
import { BytteIndex, getBytterForVakt, getEffectiveSegments } from './bytter'

export const NO_TIME_STATUS = 99

export const getZeroTimeReason = (schedule: Schedules, others: Schedules[] = [], index?: BytteIndex): string | null => {
    if (schedule.type !== 'ordinær vakt' || schedule.approve_level === NO_TIME_STATUS) return null

    if (schedule.end_timestamp <= schedule.start_timestamp) return 'Perioden har ingen varighet.'

    const bytter = getBytterForVakt(schedule, others, index)
    if (bytter.length > 0 && getEffectiveSegments(schedule, bytter).length === 0) return 'Hele perioden er byttet bort til andre.'

    const costs = [...(schedule.cost ?? [])].sort((a, b) => Number(a.order_id) - Number(b.order_id))
    const latest = costs[costs.length - 1]
    if (latest) {
        const hours = (latest.artskoder ?? []).reduce((sum, a) => sum + (Number(a.hours) || 0), 0)
        if (hours === 0 && (Number(latest.total_cost) || 0) === 0) return 'Siste kostberegning har 0 timer og 0 kr.'
    }

    return null
}
