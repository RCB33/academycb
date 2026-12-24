'use client'

import { isVideo } from '@/lib/wall-video'
import { uploadWallVideo } from '@/components/portal/upload-wall-video'
import { WallCarousel } from '@/components/portal/wall-carousel'
import { WallPhotoPicker, appendWallPhotos, type WallSelection } from '@/components/portal/wall-photo-picker'
import { publishWallAlbum } from '@/app/actions/wall-album'
import { CommunityInteractions } from '@/components/portal/community-interactions'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MessageSquareHeart, Send, Trash2 } from 'lucide-react'
import { createAcademyWallPost, deleteCommunityPost } from '@/app/actions/community-wall'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

export function WallModeration({ initialPosts, engagement }: { initialPosts: any[]; engagement: {post_id:string;likes:number;liked:boolean;comments:number}[] }) {
    const router = useRouter()
    const [progress, setProgress] = useState<number | null>(null)
    const [selection, setSelection] = useState<WallSelection>({ id: '', files: [] })
    const video = selection.files.length === 1 && isVideo(selection.files[0])
    const [authorized, setAuthorized] = useState(false)
    const publishing = useRef(false)
    const [removed, setRemoved] = useState<string[]>([])
    const posts = initialPosts.filter(post => !removed.includes(post.id))
    const [pending, startTransition] = useTransition()
    const removePost = (id: string) => {
        if (!confirm('¿Eliminar esta publicación del Muro Academy?')) return
        startTransition(async () => {
            const result = await deleteCommunityPost(id)
            if (!result.success) { toast.error(result.error || 'No se pudo eliminar'); return }
            setRemoved((current) => [...current, id])
            toast.success('Publicación eliminada')
        })
    }
    return <div className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">Comunicación</p><h1 className="mt-1 flex items-center gap-3 text-3xl font-black text-slate-900"><MessageSquareHeart className="h-8 w-8 text-gold" />Muro Academy</h1><p className="mt-2 text-sm text-slate-500">Espacio privado donde las familias comparten logros deportivos. Academy mantiene el control para eliminar contenido cuando sea necesario.</p></header>
        <Card><CardHeader><CardTitle>Publicar como Academy</CardTitle><CardDescription>Comparte una felicitación, novedad o aviso directamente con las familias.</CardDescription></CardHeader><CardContent><form onSubmit={(event) => {
            event.preventDefault()
            if (publishing.current || (video && !authorized)) return
            publishing.current = true
            const form = event.currentTarget
            const data = new FormData(form)
            startTransition(async () => {
                try {
                    data.set('source', 'admin')
                    if (video && authorized) data.set('authorized', 'yes')
                    if (!video && selection.files.length) await appendWallPhotos(data, selection)
                    const result = video ? await uploadWallVideo(data, selection, setProgress) : selection.files.length > 1 ? await publishWallAlbum(data) : await createAcademyWallPost(data)
                    if (!result.success) { toast.error(result.error || 'No se pudo publicar'); return }
                    form.reset()
                    setAuthorized(false)
                    setSelection({ id: '', files: [] })
                    toast.success('Mensaje publicado en el Muro Academy')
                    router.refresh()
                } catch { toast.error('No se pudo publicar. Comprueba la conexión y vuelve a intentarlo.') }
                finally { publishing.current = false }
            })
        }}>
            <Textarea required name="body" aria-label="Mensaje para las familias" minLength={2} maxLength={1500} disabled={pending} placeholder="Comparte una novedad, felicitación o aviso para las familias…" />
            <div className="mt-4"><WallPhotoPicker progress={progress} allowVideo files={selection.files} onChange={next => { setAuthorized(false); setSelection(next) }} disabled={pending}/></div>
            {video ? <label className="mt-3 flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0" required disabled={pending} checked={authorized} onChange={event => setAuthorized(event.target.checked)} />
                He comprobado que todas las personas que aparecen tienen autorización para compartir su imagen y voz en el Muro Academy.
            </label> : <p className="mt-2 text-xs text-slate-500">Usa imágenes autorizadas para compartir con las familias.</p>}
            <Button disabled={pending || (video && !authorized)} className="mt-3 bg-gold font-bold text-navy hover:bg-gold/80"><Send className="mr-2 h-4 w-4" />{pending ? 'Publicando…' : video ? 'Publicar vídeo' : 'Publicar'}</Button>
        </form></CardContent></Card>
        <section className="grid gap-4 lg:grid-cols-2">{posts.map((post) => <Card key={post.id}><CardHeader className="pb-2"><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-lg">{post.child_id ? 'Logro de familia' : 'Academy Costa Brava'}</CardTitle><CardDescription>{new Date(post.created_at).toLocaleString('es-ES')} · {post.visibility === 'private' ? 'Privada' : 'Comunidad Academy'}</CardDescription></div><Button disabled={pending} size="icon" variant="ghost" className="shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700" aria-label="Eliminar publicación" onClick={() => removePost(post.id)}><Trash2 className="h-4 w-4" /></Button></div></CardHeader><CardContent><p className="whitespace-pre-wrap text-sm text-slate-700">{post.body}</p>{post.urls.length > 1 ? <WallCarousel urls={post.urls}/> : post.media_type === 'video' && post.urls[0] ? <video controls playsInline preload="metadata" className="mt-3 max-h-[60dvh] w-full rounded-lg bg-navy" src={post.urls[0]}/> : post.media_path && <p className="mt-3 text-xs font-medium text-slate-500">Incluye {post.media_type === 'video' ? 'un vídeo' : 'una imagen'}.</p>}</CardContent>{post.visibility==='community' && engagement.some(e=>e.post_id===post.id) && <CommunityInteractions postId={post.id} moderator initial={engagement.find(e=>e.post_id===post.id)!}/>}</Card>)}</section>
        {posts.length === 0 && <Card><CardContent className="py-10 text-center text-sm text-slate-500">Aún no hay publicaciones en el muro.</CardContent></Card>}
    </div>
}
