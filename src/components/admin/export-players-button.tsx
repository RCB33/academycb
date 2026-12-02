'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

export function ExportPlayersButton({ consolidated = false }: { consolidated?: boolean }) {
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const response = await fetch('/api/admin/players/export' + (consolidated ? '?include=requests' : ''), { cache: 'no-store' })
      if (!response.ok) throw new Error('No se pudo descargar el Excel. Revisa tu sesión e inténtalo de nuevo.')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'academy-jugadores.xlsx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      toast.success(consolidated ? 'Consolidado de jugadores y solicitudes descargado.' : 'Excel descargado con todos los jugadores dados de alta.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descargar el Excel.')
    } finally { setBusy(false) }
  }
  return <Button onClick={download} disabled={busy} className="min-h-12 bg-navy text-white hover:bg-navy/90">
    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
    {busy ? 'Preparando Excel…' : consolidated ? 'Descargar consolidado web' : 'Descargar todos en Excel'}
  </Button>
}
