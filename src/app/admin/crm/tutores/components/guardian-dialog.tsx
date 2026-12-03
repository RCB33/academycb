'use client'

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { createGuardian, updateGuardian } from "@/app/actions/guardians"
import { toast } from "sonner"
import { Loader2, UserPlus, Pencil, Key } from "lucide-react"
import { useRouter } from "next/navigation"
import { Switch } from "@/components/ui/switch"

interface Props {
    mode: 'create' | 'edit'
    guardian?: any
    trigger?: React.ReactNode
    onUpdate?: () => void
}

export function GuardianDialog({ mode, guardian, trigger, onUpdate }: Props) {
    const [open, setOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [emailConflict, setEmailConflict] = useState<{ message: string; href: string } | null>(null)
    const conflictId = useId()
    const router = useRouter()

    const [formData, setFormData] = useState({
        full_name: guardian?.full_name || '',
        email: guardian?.email || '',
        phone: guardian?.phone || '',
        notes: guardian?.notes || '',
        createPortalAccount: false
    })

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setEmailConflict(null)
        setLoading(true)

        try {
            if (mode === 'create') {
                const result = await createGuardian(formData)
                if (result.success) {
                    toast.success("Tutor creado correctamente")
                    setOpen(false)
                    setFormData({ full_name: '', email: '', phone: '', notes: '', createPortalAccount: false })
                    if (onUpdate) onUpdate()
                    router.refresh()
                } else {
                    toast.error(result.error || "Error al crear tutor")
                }
            } else {
                const result = await updateGuardian(guardian.id, { full_name: formData.full_name, email: formData.email, phone: formData.phone })
                if (result.success) {
                    toast.success("Datos actualizados")
                    setOpen(false)
                    if (onUpdate) onUpdate()
                    router.refresh()
                } else if (result.conflictHref) {
                    setEmailConflict({ message: result.error, href: result.conflictHref })
                } else {
                    toast.error(result.error || "Error al actualizar")
                }
            }
        } catch (error) {
            toast.error("Error desconocido")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => {
            if (loading) return
            if (nextOpen && mode === 'edit') setFormData({ full_name: guardian?.full_name || '', email: guardian?.email || '', phone: guardian?.phone || '', notes: guardian?.notes || '', createPortalAccount: false })
            setEmailConflict(null)
            setOpen(nextOpen)
        }}>
            <DialogTrigger asChild>
                {trigger ? trigger : (
                    mode === 'create' ? (
                        <Button className="bg-[#0C2241] hover:bg-[#1a365d] text-white">
                            <UserPlus className="mr-2 h-4 w-4" /> Nuevo Tutor
                        </Button>
                    ) : (
                        <Button variant="outline" size="sm">
                            <Pencil className="mr-2 h-4 w-4" /> Editar
                        </Button>
                    )
                )}
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>{mode === 'create' ? 'Registrar Nuevo Tutor' : 'Editar Tutor'}</DialogTitle>
                    <DialogDescription>
                        {mode === 'create'
                            ? 'Añade los datos de contacto principales del tutor o responsable del alumno.'
                            : 'Edita nombre, correo y teléfono. Estos datos se comparten con las fichas de sus hijos vinculados.'}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="grid gap-4 py-4">
                    <div className="grid gap-2">
                        <Label htmlFor="full_name">Nombre Completo *</Label>
                        <Input
                            id="full_name"
                            value={formData.full_name}
                            onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                            placeholder="Ej: Marcos Alonso"
                            minLength={2}
                            maxLength={120}
                            required
                        />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                            id="email"
                            type="email"
                            value={formData.email}
                            disabled={loading}
                            aria-invalid={Boolean(emailConflict)}
                            aria-describedby={emailConflict ? conflictId : undefined}
                            onChange={(e) => {
                                setEmailConflict(null)
                                setFormData({ ...formData, email: e.target.value })
                            }}
                            placeholder="ejemplo@email.com"
                            maxLength={200}
                        />
                        {emailConflict && (
                            <div id={conflictId} role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                                <p className="font-semibold">{emailConflict.message}</p>
                                <p>Revisa los jugadores y el acceso familiar de esa ficha. Si es un duplicado vacío y sin acceso, puedes quitarle el correo y volver aquí a guardar. Si pertenece a otra familia, escribe otro correo aquí.</p>
                                {guardian?.user_id && <p>Si el cambio de acceso al portal ya está en curso, espera a que el tutor confirme los correos.</p>}
                                <a href={emailConflict.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center font-semibold underline">
                                    {emailConflict.href === '/admin/crm/tutores' ? 'Buscar ficha en Tutores' : 'Abrir la otra ficha'} ↗
                                </a>
                            </div>
                        )}
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="phone">Teléfono</Label>
                        <Input
                            id="phone"
                            type="tel"
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            placeholder="+34 600 000 000"
                            maxLength={40}
                        />
                    </div>
                    {mode === 'create' && (
                        <div className="grid gap-2">
                            <Label htmlFor="notes">Notas Internas</Label>
                            <Textarea
                                id="notes"
                                value={formData.notes}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                placeholder="Instrucciones de cobro especial, horarios de contacto, etc."
                                rows={3}
                            />
                        </div>
                    )}
                    {mode === 'create' && (
                        <div className="flex items-center justify-between space-x-2 rounded-lg border p-4 bg-muted/50">
                            <div className="space-y-0.5">
                                <Label className="text-sm font-medium flex items-center gap-2">
                                    <Key className="w-4 h-4 text-emerald-600" />
                                    Activar acceso al Portal Familias
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                    Si lo activas y tiene email, recibirá una invitación segura para establecer su propia contraseña.
                                </p>
                            </div>
                            <Switch
                                checked={formData.createPortalAccount}
                                onCheckedChange={(checked) => setFormData({ ...formData, createPortalAccount: checked })}
                                disabled={!formData.email}
                            />
                        </div>
                    )}
                    {mode === 'edit' && guardian?.user_id && <p className="text-xs text-slate-500">El correo de contacto no cambia el correo de acceso al Portal Familias.</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={loading} onClick={() => setOpen(false)}>Cancelar</Button>
                        <Button type="submit" disabled={loading} className="bg-[#0C2241] hover:bg-[#1a365d] text-white">
                            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {mode === 'create' ? 'Crear' : 'Guardar Cambios'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
