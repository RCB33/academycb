'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { openSharedDraft, type SharedDraft } from './shared-draft'
import { useT } from '@/lib/i18n/client'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Value = string | number | boolean | string[] | number[]
type Snapshot = { version: 1; updatedAt: number; fields: Record<string, string | boolean>; states: Record<string, Value> }
const empty = (): Snapshot => ({ version: 1, updatedAt: Date.now(), fields: {}, states: {} })
const maxAge = 24 * 60 * 60 * 1000
const Context = createContext<{
    initial: Snapshot
    available: boolean
    shared: boolean
    flush: () => Promise<void>
    ready: () => Promise<boolean>
    write: (section: 'fields' | 'states', name: string, value: Value) => void
    clear: () => void
    reset: () => void
} | null>(null)
const Scope = createContext('')

type DraftProps = { storageKey: string; shared?: string; owner?: string | null; defaults?: Record<string, Value>; children: ReactNode }
type Loaded = { initial: Snapshot; store?: SharedDraft; available: boolean }

export function FormDraft(props: DraftProps) {
    return <DraftLoader key={props.storageKey} {...props} />
}

function readSnapshot(raw: string | null): Snapshot | null {
    if (!raw || raw.length >= 200000) return null
    try {
        const value = JSON.parse(raw)
        const age = Date.now() - value.updatedAt
        return value.version === 1 && age >= 0 && age < maxAge && value.fields && value.states
            && typeof value.fields === 'object' && typeof value.states === 'object' ? value : null
    } catch { return null }
}

async function loadDraft(storageKey: string, shared?: string, owner?: string | null): Promise<Loaded | null> {
    try {
        const store = shared ? await openSharedDraft(shared, owner || null) : undefined
        if (store === null) return null
        const saved = store && readSnapshot(await store.read())
        // A legacy email or "guest" key cannot prove which session wrote a draft.
        const initial = saved || (!shared && readSnapshot(sessionStorage.getItem(storageKey))) || empty()
        if (store) {
            const id = shared?.startsWith('travel:') ? 'request-id' : 'requestId'
            const needsId = !initial.states[id]
            if (needsId) initial.states[id] = crypto.randomUUID()
            if (!saved || needsId) await store.write(JSON.stringify(initial))
            try { sessionStorage.removeItem(storageKey) } catch { /* The vault is independent of sessionStorage. */ }
        }
        return { initial, store, available: true }
    } catch { return { initial: empty(), available: false } }
}

function DraftLoader({ storageKey, children, shared, owner, defaults }: DraftProps) {
    const translate = useT()
    const [loaded, setLoaded] = useState<Loaded | null>()
    const loading = useRef<Promise<Loaded | null> | null>(null)
    useEffect(() => {
        let active = true
        // Serialize the first session cookie and the one-time guest handoff across tabs.
        const start = () => loadDraft(storageKey, shared, owner)
        loading.current ??= (async () => {
            if (shared && navigator.locks) return await navigator.locks.request('academy-open-draft', start)
            return start()
        })()
        loading.current.then(result => { if (active) setLoaded(result) })
        return () => { active = false }
    }, [storageKey, shared, owner])
    useEffect(() => {
        const store = loaded?.store
        if (!store) return
        const changed = (event: StorageEvent) => {
            if (event.key === store.name || event.key === null) setLoaded(null)
        }
        const resume = () => {
            if (!document.hidden && owner) {
                void store.stillCurrent().then(ok => { if (!ok) setLoaded(null) }).catch(() => setLoaded(null))
            }
        }
        window.addEventListener('storage', changed)
        document.addEventListener('visibilitychange', resume)
        return () => {
            window.removeEventListener('storage', changed)
            document.removeEventListener('visibilitychange', resume)
        }
    }, [loaded, owner])

    if (loaded === null) return <div role="alert" className="rounded-xl bg-white p-5 text-navy">
        <p>{translate('La sesión o el borrador han cambiado en otra pestaña.')}</p>
        <button type="button" className="mt-3 rounded-xl bg-gold p-3 font-bold" onClick={() => window.location.reload()}>{translate('Volver a abrir el formulario')}</button>
    </div>
    if (!loaded) return <p role="status" className="rounded-xl bg-white p-5 text-sm text-slate-600">{translate('Preparando tu formulario…')}</p>
    return <DraftSession {...loaded} defaults={defaults} stale={() => setLoaded(null)} storageKey={storageKey}>{children}</DraftSession>
}

function DraftSession({ initial, store, available: initialAvailable, storageKey, children, stale, defaults }: Loaded & DraftProps & { stale: () => void }) {
    const [snapshot, setSnapshot] = useState(initial)
    const current = useRef(initial)
    const [available, setAvailable] = useState(initialAvailable)
    const [generation, setGeneration] = useState(0)
    const write = useCallback((section: 'fields' | 'states', name: string, value: Value) => {
        // Persist the original deep link with the first edit, even if the
        // parent never changes the preselected activity.
        const next = { ...current.current, updatedAt: Date.now(), states: { ...defaults, ...current.current.states } }
        current.current = { ...next, [section]: { ...next[section], [name]: value } }
        setSnapshot(current.current)
        if (!initialAvailable) return
        const raw = JSON.stringify(current.current)
        if (store) void store.write(raw).catch(() => setAvailable(false))
        else try { sessionStorage.setItem(storageKey, raw) } catch { setAvailable(false) }
    }, [storageKey, store, initialAvailable, defaults])
    const clear = useCallback(() => {
        current.current = empty()
        setSnapshot(current.current)
        try {
            store?.clear()
            sessionStorage.removeItem(storageKey)
        } catch { setAvailable(false) }
    }, [storageKey, store])
    const flush = async () => { await store?.flush() }
    async function ready() {
        await flush()
        if (!store || await store.stillCurrent()) return true
        stale()
        return false
    }
    const reset = () => { clear(); setGeneration(n => n + 1) }
    return <Context.Provider value={{ initial: snapshot, available, shared: !!store, flush, ready, write, clear, reset }}>
        <div key={generation}>{children}</div>
    </Context.Provider>
}

export function useFormDraft() {
    const value = useContext(Context)
    if (!value) throw new Error('FormDraft provider is required')
    return value
}

export function useDraftState<T extends Value>(name: string, fallback: T | (() => T), valid: (value: T) => boolean = () => true): [T, Dispatch<SetStateAction<T>>] {
    const draft = useFormDraft()
    const [value, setValue] = useState<T>(() => {
        const original = typeof fallback === 'function' ? fallback() : fallback
        const saved = draft.initial.states[name]
        if (Array.isArray(original)) return (Array.isArray(saved) && saved.every(item => typeof item === (typeof original[0] === 'undefined' ? 'string' : typeof original[0])) && valid(saved as T) ? saved : original) as T
        return (typeof saved === typeof original && valid(saved as T) ? saved : original) as T
    })
    const current = useRef(value)
    const update = useCallback<Dispatch<SetStateAction<T>>>((action) => {
        const next = typeof action === 'function' ? action(current.current) : action
        current.current = next
        draft.write('states', name, next)
        setValue(next)
    }, [draft, name])
    return [value, update]
}

export function useScopedDraftState<T extends Value>(name: string, fallback: T, valid: (value: T) => boolean = () => true) {
    const scope = useContext(Scope)
    return useDraftState(`${scope}:${name}`, fallback, valid)
}

export function DraftNotice() {
    const translate = useT()
    const draft = useFormDraft()
    return <div className="flex flex-col gap-3 rounded-xl border border-gold/30 bg-amber-50 p-4 text-sm text-navy sm:flex-row sm:items-center sm:justify-between">
        <p>{translate(draft.available && draft.shared ? 'Puedes recuperar tu borrador durante 24 horas en este navegador mientras mantengas la sesión.' : draft.available ? 'Guardamos tu borrador en esta pestaña durante 24 horas. Puedes volver atrás o recargar sin empezar de nuevo.' : 'Este navegador no permite guardar el borrador. Mantén esta página abierta hasta enviar.')}</p>
        <button type="button" onClick={draft.reset} className="min-h-11 shrink-0 rounded-lg border border-navy/20 px-3 font-semibold underline">{translate('Borrar borrador')}</button>
    </div>
}

export function DraftScope({ name, children }: { name: string; children: ReactNode }) { return <Scope.Provider value={name}>{children}</Scope.Provider> }
function useField(name?: string) {
    const draft = useFormDraft()
    const scope = useContext(Scope)
    const key = `${scope}:${name || ''}`
    return { saved: draft.initial.fields[key], save: (value: string | boolean) => { if (name) draft.write('fields', key, value) } }
}

export function DraftInput({ styled = false, ...props }: ComponentProps<'input'> & { styled?: boolean }) {
    const { saved, save } = useField(props.name)
    const allowed = !!props.name && !props.readOnly && !['password', 'file', 'hidden', 'submit'].includes(props.type || '') && props.name !== 'website'
    const controlled = props.type === 'checkbox' ? props.checked !== undefined : props.value !== undefined
    const Component = styled ? Input : 'input'
    return <Component {...props}
        defaultValue={!controlled && allowed && props.type !== 'checkbox' && typeof saved === 'string' ? saved : props.defaultValue}
        defaultChecked={!controlled && allowed && props.type === 'checkbox' && typeof saved === 'boolean' ? saved : props.defaultChecked}
        onChange={event => { props.onChange?.(event); if (allowed && !controlled) save(props.type === 'checkbox' ? event.target.checked : event.target.value) }} />
}
export function DraftSelect(props: ComponentProps<'select'>) {
    const { saved, save } = useField(props.name)
    return <select {...props} defaultValue={props.value === undefined && typeof saved === 'string' ? saved : props.defaultValue} onChange={event => { props.onChange?.(event); if (props.value === undefined) save(event.target.value) }} />
}
export function DraftTextarea({ styled = false, ...props }: ComponentProps<'textarea'> & { styled?: boolean }) {
    const { saved, save } = useField(props.name)
    const Component = styled ? Textarea : 'textarea'
    return <Component {...props} defaultValue={props.value === undefined && typeof saved === 'string' ? saved : props.defaultValue} onChange={event => { props.onChange?.(event); if (props.value === undefined) save(event.target.value) }} />
}
