import { useSyncExternalStore } from 'react'

export const useMediaQuery = (query: string, serverFallback = true) =>
    useSyncExternalStore(
        (onChange) => {
            const mql = window.matchMedia(query)
            mql.addEventListener('change', onChange)
            return () => mql.removeEventListener('change', onChange)
        },
        () => window.matchMedia(query).matches,
        () => serverFallback
    )
