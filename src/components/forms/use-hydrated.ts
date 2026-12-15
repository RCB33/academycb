'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

// Allow input only once React can capture it, including on slow connections.
export function useHydrated() {
    return useSyncExternalStore(subscribe, () => true, () => false)
}
