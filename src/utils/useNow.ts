import { useEffect, useState } from 'react'

/** Nåtid i sekunder som oppdateres jevnlig, så «nå»-markører og «pågår» holder seg riktige mens siden er åpen. */
export const useNow = (intervalMs = 60_000) => {
    const [now, setNow] = useState(() => Date.now() / 1000)
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now() / 1000), intervalMs)
        return () => clearInterval(id)
    }, [intervalMs])
    return now
}
