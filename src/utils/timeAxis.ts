import moment from 'moment'

export type AxisDay = { start: number; end: number; date: moment.Moment; weekend: boolean }

/** Kalenderdager (lokal midnatt til midnatt) som overlapper [start, end), klippet til intervallet. */
export const axisDays = (start: number, end: number): AxisDay[] => {
    const days: AxisDay[] = []
    const d = moment(start * 1000).startOf('day')
    while (d.unix() < end) {
        const next = d.clone().add(1, 'day')
        const s = Math.max(d.unix(), start)
        const e = Math.min(next.unix(), end)
        if (e > s) days.push({ start: s, end: e, date: d.clone(), weekend: d.isoWeekday() >= 6 })
        d.add(1, 'day')
    }
    return days
}

export type AxisWeek = { start: number; end: number; week: number }

export const axisWeeks = (start: number, end: number): AxisWeek[] => {
    const weeks: AxisWeek[] = []
    const d = moment(start * 1000).startOf('isoWeek')
    while (d.unix() < end) {
        const next = d.clone().add(1, 'week')
        const s = Math.max(d.unix(), start)
        const e = Math.min(next.unix(), end)
        if (e > s) weeks.push({ start: s, end: e, week: d.isoWeek() })
        d.add(1, 'week')
    }
    return weeks
}
