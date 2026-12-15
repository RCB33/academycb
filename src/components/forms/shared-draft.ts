// The key only lives in memory. The session endpoint scopes it to this browser's
// anonymous cookie or the verified Auth session, including across token refreshes.
const prefix = 'academy:sealed:'
const lifetime = 86_400_000
const encoder = new TextEncoder()
const bytes = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0))
function base64(buffer: ArrayBuffer) {
    const data = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
    return btoa(binary)
}

async function vault(secret: string, scope: string) {
    const key = await crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
    const name = prefix + base64(await crypto.subtle.digest('SHA-256', encoder.encode(secret + ':' + scope)))
    const additionalData = encoder.encode(name)
    let previous = localStorage.getItem(name)
    let pending = Promise.resolve()
    let generation = 0

    function clear() {
        generation++
        pending = Promise.resolve()
        if (previous === localStorage.getItem(name)) localStorage.removeItem(name)
        previous = null
    }
    function write(raw: string) {
        const version = generation
        pending = pending.then(async () => {
            const iv = crypto.getRandomValues(new Uint8Array(12))
            const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encoder.encode(raw))
            if (version !== generation) return
            // A stale tab must never resurrect a cleared or submitted draft.
            if (previous !== localStorage.getItem(name)) throw Error('Draft changed in another tab')
            const value = [Date.now(), base64(iv.buffer), base64(encrypted)].join('.')
            localStorage.setItem(name, value)
            previous = value
        })
        return pending
    }
    async function read() {
        if (!previous) return null
        try {
            const [, iv, encrypted] = previous.split('.')
            const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv), additionalData }, key, bytes(encrypted))
            return new TextDecoder().decode(raw)
        } catch { clear(); return null }
    }
    function changed() { return previous !== localStorage.getItem(name) }
    return { name, read, write, clear, changed, flush: () => pending }
}

export type SharedDraft = NonNullable<Awaited<ReturnType<typeof openSharedDraft>>>

async function getKeys(scope: string, owner: string | null) {
    const response = await fetch('/api/enrollment/session', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open', owner, scope }),
    })
    if (response.status === 409) return null
    if (!response.ok) throw Error('Draft unavailable')
    return await response.json() as { key: string; previousKey?: string }
}

export async function openSharedDraft(scope: string, owner: string | null) {
    const keys = await getKeys(scope, owner)
    if (!keys) return null
    const { key, previousKey } = keys
    for (const name of Object.keys(localStorage)) {
        if (!name.startsWith(prefix)) continue
        const timestamp = Number(localStorage.getItem(name)?.split('.')[0])
        if (!timestamp || Date.now() - timestamp >= lifetime) localStorage.removeItem(name)
    }
    const current = await vault(key, scope)
    if (previousKey && owner) {
        const guest = await vault(previousKey, scope)
        const raw = await guest.read()
        if (raw && !await current.read()) {
            const email = JSON.parse(raw).fields?.[':email']
            if (!email || email.trim().toLowerCase() === owner.toLowerCase()) {
                await current.write(raw)
                guest.clear()
            }
        }
    }
    async function stillCurrent() {
        if (current.changed()) return false
        const fresh = await getKeys(scope, owner)
        return fresh?.key === key && !current.changed()
    }
    return { ...current, stillCurrent }
}
