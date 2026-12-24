'use client'
import { prepareWallVideo } from './prepare-wall-video'
import { isVideo } from '@/lib/wall-video'
import { useT } from '@/lib/i18n/client'


import { useRef, useState, useTransition } from 'react'
import { CheckCircle2, Loader2, LockKeyhole, Send, ShieldCheck, Sparkles } from 'lucide-react'
import { WallPhotoPicker, appendWallPhotos, type WallSelection } from './wall-photo-picker'
import { publishWallAlbum } from '@/app/actions/wall-album'
import { createCommunityPost } from '@/app/actions/community-wall'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SignatureModal } from './signature-modal'
import { CONSENT_VERSION, GENERAL_DOCUMENT, type ImageConsentOptions } from '@/lib/image-consent'

type Child = { id: string; full_name: string; can_share_media: boolean; consent_options: ImageConsentOptions }
type MediaDetails = { extension: string; mediaType: 'image' | 'video'; mimeType: string }

const uploadableMedia: Record<string, MediaDetails> = {
    'image/jpeg': { extension: 'jpg', mediaType: 'image', mimeType: 'image/jpeg' },
    'image/png': { extension: 'png', mediaType: 'image', mimeType: 'image/png' },
    'image/webp': { extension: 'webp', mediaType: 'image', mimeType: 'image/webp' },
    'video/mp4': { extension: 'mp4', mediaType: 'video', mimeType: 'video/mp4' },
    'video/webm': { extension: 'webm', mediaType: 'video', mimeType: 'video/webm' },
    'video/quicktime': { extension: 'mov', mediaType: 'video', mimeType: 'video/quicktime' },
}

const mediaByExtension: Record<string, MediaDetails> = {
    jpg: uploadableMedia['image/jpeg'], jpeg: uploadableMedia['image/jpeg'], png: uploadableMedia['image/png'], webp: uploadableMedia['image/webp'],
    mp4: uploadableMedia['video/mp4'], webm: uploadableMedia['video/webm'], mov: uploadableMedia['video/quicktime'],
}

function getMediaDetails(file: File): MediaDetails | null {
    const mimeMatch = uploadableMedia[file.type.toLowerCase()]
    if (mimeMatch) return mimeMatch
    const extension = file.name.split('.').pop()?.toLowerCase() || ''
    return mediaByExtension[extension] || null
}

export function CommunityComposer({ viewOnly = false, players, guardianId }: { viewOnly?: boolean; players: Child[]; guardianId?: string }) {
    const translate = useT()

    const formRef = useRef<HTMLFormElement>(null)
    const [pending, startTransition] = useTransition()
    const [selectedChildId, setSelectedChildId] = useState('')
    const [progress, setProgress] = useState<number | null>(null)
    const [selection, setSelection] = useState<WallSelection>({ id: '', files: [] })
    const selectedFile = selection.files[0]
    const [message, setMessage] = useState<string | null>(null)
    const [isError, setIsError] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [permissionOverrides, setPermissionOverrides] = useState<Record<string, ImageConsentOptions>>({})
    const [editingPermission, setEditingPermission] = useState(false)
    const selectedChild = players.find((child) => child.id === selectedChildId)
    const canShare = (child: Child) => (permissionOverrides[child.id] || child.consent_options).portal_internal
    if (!players.length) return null

    async function uploadSelectedMedia() {
        if (!selectedFile) return null
        let file = isVideo(selectedFile) ? await prepareWallVideo(selectedFile, setProgress) : selectedFile
        if (!getMediaDetails(file)) {
            const converted = new FormData()
            await appendWallPhotos(converted, selection)
            file = converted.get('photo') as File
        }
        const media = getMediaDetails(file)
        if (!media) throw new Error('Tipo de archivo no permitido.')
        const supabase = createClient()
        const { data: { user }, error: userError } = await supabase.auth.getUser()
        if (userError || !user) throw new Error('Tu sesión ha caducado. Vuelve a entrar para compartir el archivo.')
        const path = `${user.id}/${crypto.randomUUID()}.${media.extension}`
        const { error: uploadError } = await supabase.storage.from('community-wall').upload(path, file, {
            contentType: media.mimeType,
            cacheControl: '3600',
            upsert: false,
        })
        if (uploadError) throw new Error('No se pudo subir el archivo. Comprueba tu conexión e inténtalo de nuevo.')
        return { path, mediaType: media.mediaType, supabase }
    }

    function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const form = event.currentTarget
        setMessage(null)
        setIsError(false)
        if (!selectedChildId) {
            setIsError(true)
            setMessage('Elige primero el jugador al que corresponde este logro.')
            return
        }
        if (selectedFile && (!selectedChild || !canShare(selectedChild))) {
            setIsError(true)
            setMessage('Revisa aquí el permiso de imagen del jugador. No hace falta salir del muro ni volver a firmar.')
            setEditingPermission(true)
            return
        }

        startTransition(async () => {
            let uploaded: Awaited<ReturnType<typeof uploadSelectedMedia>> = null
            try {
                const formData = new FormData(form)
                if (selectedFile) setUploading(true)
                const album = selection.files.length > 1
                if (album) {
                    formData.set('source', 'family')
                    await appendWallPhotos(formData, selection)
                } else if (selectedFile) {
                    uploaded = await uploadSelectedMedia()
                    if (uploaded) {
                        formData.set('media_path', uploaded.path)
                        formData.set('media_type', uploaded.mediaType)
                    }
                }
                const result = album ? await publishWallAlbum(formData) : await createCommunityPost(formData)
                if (!result.success) {
                    if (uploaded) await uploaded.supabase.storage.from('community-wall').remove([uploaded.path])
                    setIsError(true)
                    setMessage(result.error || 'No se pudo publicar el logro.')
                    return
                }
                formRef.current?.reset()
                setSelectedChildId('')
                setSelection({ id: '', files: [] })
                setMessage(formData.get('visibility') === 'private'
                    ? 'Publicación guardada en «Solo mi familia y Academy».'
                    : '¡Logro compartido! Ya aparece en el Muro Academy.')
            } catch (error) {
                if (uploaded) await uploaded.supabase.storage.from('community-wall').remove([uploaded.path])
                setIsError(true)
                setMessage(error instanceof Error ? error.message : 'No se ha podido subir el archivo. Inténtalo de nuevo.')
            } finally {
                setUploading(false)
            }
        })
    }

    const isBusy = pending || uploading

    return <form ref={formRef} onSubmit={handleSubmit} className="overflow-hidden rounded-[1.75rem] border border-navy/10 bg-white shadow-xl shadow-navy/10">
        <div className="flex items-center gap-3 bg-navy px-5 py-4 text-white sm:px-6">
            <div className="rounded-2xl bg-gold p-2.5 text-navy shadow-lg shadow-black/15"><Sparkles className="h-5 w-5" /></div>
            <div><p className="font-heading text-xl font-black uppercase leading-none">{translate("Comparte un logro")}</p><p className="mt-1 text-xs text-slate-300">{translate("Un momento bonito para la comunidad Academy.")}</p></div>
        </div>
        <div className="space-y-4 p-4 sm:p-6">
            <input type="hidden" name="child_id" value={selectedChildId} />
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-inner">
                <Textarea name="body" required minLength={2} maxLength={1500} className="min-h-24 resize-none border-0 bg-transparent px-2 py-1 text-base shadow-none focus-visible:ring-0" placeholder={translate("¿Qué logro quieres celebrar hoy? Por ejemplo: gran torneo, primera convocatoria, esfuerzo en los entrenos…")} />
                <WallPhotoPicker progress={progress} files={selection.files} allowVideo disabled={viewOnly || isBusy}
                    onChange={next => { setSelection(next); setMessage(null); setIsError(false) }} />
            </div>

            <fieldset disabled={viewOnly || isBusy} className="space-y-3">
                <legend className="text-sm font-black text-navy">{translate("¿De quién es este logro?")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    {translate(players.map((child) => {
                        const active = child.id === selectedChildId
                        return <button key={child.id} type="button" onClick={() => { setSelectedChildId(child.id); setMessage(null); setIsError(false) }} className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${active ? 'border-gold bg-gold/10 ring-1 ring-gold/40' : 'border-slate-200 bg-white hover:border-gold/50'}`}>
                            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-heading font-black ${active ? 'bg-gold text-navy' : 'bg-navy/8 text-navy'}`}>{translate(child.full_name.slice(0, 1).toUpperCase())}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-navy">{translate(child.full_name)}</span><span className={`mt-0.5 block text-xs ${canShare(child) ? 'text-emerald-700' : 'text-slate-500'}`}>{translate(canShare(child) ? 'Foto y vídeo permitidos' : 'Foto y vídeo desactivados')}</span></span>
                            {translate(active && <CheckCircle2 className="h-5 w-5 shrink-0 text-gold" />)}
                        </button>
                    }))}
                </div>
            </fieldset>

            {selectedChild && guardianId && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm"><span>{translate(canShare(selectedChild) ? 'Tu permiso de imagen está registrado. Elige quién verá esta publicación.' : 'Puedes decidir aquí el permiso de imagen, sin salir del muro.')}</span><Button type="button" variant="outline" size="sm" onClick={() => setEditingPermission(true)}>{translate('Revisar permiso de imagen')}</Button></div>}
            {editingPermission && selectedChild && guardianId && <SignatureModal isOpen onClose={() => setEditingPermission(false)} guardianId={guardianId} documentType={GENERAL_DOCUMENT} documentVersion={CONSENT_VERSION} preferencesOnly players={[{ id: selectedChild.id, fullName: selectedChild.full_name, options: permissionOverrides[selectedChild.id] || selectedChild.consent_options }]} onSuccess={choices => { if (choices?.[0]) setPermissionOverrides(old => ({ ...old, [choices[0].childId]: choices[0].options })); setEditingPermission(false); setMessage(null); setIsError(false) }} />}

            <div className="grid gap-3 sm:grid-cols-2"><label className="rounded-2xl border border-gold/45 bg-gold/10 p-3"><span className="flex items-center gap-2 text-sm font-bold text-navy"><input type="radio" name="visibility" value="community" className="accent-gold" />{translate("Comunidad Academy")}</span><span className="mt-1 block pl-6 text-xs text-slate-600">{translate("Lo ven las familias dentro del portal.")}</span></label><label className="rounded-2xl border border-slate-200 bg-white p-3"><span className="flex items-center gap-2 text-sm font-bold text-navy"><input type="radio" name="visibility" value="private" defaultChecked className="accent-gold" /><LockKeyhole className="h-3.5 w-3.5" />{translate("Solo mi familia y Academy")}</span><span className="mt-1 block pl-6 text-xs text-slate-600">{translate("Solo tu familia y Academy.")}</span></label></div>

            <div className="flex gap-2 rounded-xl border border-gold/25 bg-gold/5 p-3 text-xs leading-relaxed text-slate-600"><ShieldCheck className="h-4 w-4 shrink-0 text-gold" /><p>{translate("Academy puede retirar publicaciones para cuidar la comunidad. Las fotos y vídeos solo se permiten con la autorización interna activa.")}</p></div>
            {translate(message && <p className={`rounded-xl px-3 py-2 text-sm font-medium ${isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`} role="status">{translate(message)}</p>)}
            <Button disabled={viewOnly || isBusy} className="h-12 w-full rounded-xl bg-gold font-black text-navy shadow-lg shadow-gold/25 hover:bg-gold-light">{translate(isBusy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{translate(progress != null ? 'Comprimiendo vídeo…' : uploading ? 'Subiendo archivo…' : 'Publicando…')}</> : <><Send className="mr-2 h-4 w-4" />{translate("Compartir en el muro")}</>)}</Button>
        </div>
    </form>
}
