const easterSunday = (year: number) => {
    const a = year % 19
    const b = Math.floor(year / 100)
    const c = year % 100
    const d = Math.floor(b / 4)
    const e = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const month = Math.floor((h + l - 7 * m + 114) / 31)
    const day = ((h + l - 7 * m + 114) % 31) + 1
    return new Date(year, month - 1, day)
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

export const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

const cache = new Map<number, Map<string, string>>()

export const getNorwegianHolidays = (year: number): Map<string, string> => {
    const cached = cache.get(year)
    if (cached) return cached

    const easter = easterSunday(year)
    const holidays: Array<[Date, string]> = [
        [new Date(year, 0, 1), '1. nyttårsdag'],
        [addDays(easter, -7), 'Palmesøndag'],
        [addDays(easter, -3), 'Skjærtorsdag'],
        [addDays(easter, -2), 'Langfredag'],
        [easter, '1. påskedag'],
        [addDays(easter, 1), '2. påskedag'],
        [new Date(year, 4, 1), 'Offentlig høytidsdag'],
        [new Date(year, 4, 17), 'Grunnlovsdag'],
        [addDays(easter, 39), 'Kristi himmelfartsdag'],
        [addDays(easter, 49), '1. pinsedag'],
        [addDays(easter, 50), '2. pinsedag'],
        [new Date(year, 11, 25), '1. juledag'],
        [new Date(year, 11, 26), '2. juledag'],
    ]
    const result = new Map(holidays.map(([date, name]) => [dayKey(date), name]))
    cache.set(year, result)
    return result
}

export const getHolidayName = (date: Date) => getNorwegianHolidays(date.getFullYear()).get(dayKey(date))
