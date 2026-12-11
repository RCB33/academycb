'use client'

import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { useLocale } from '@/lib/i18n/client'
import { usePwa } from './pwa-provider'

const messages = {
  es: {
    title: 'Guarda el portal en tu pantalla de inicio',
    browser: 'Tu navegador te pedirá que confirmes la instalación.',
    button: 'Instalar Academy',
    ios: ['Abre esta página en Safari y pulsa Compartir. También puedes encontrarlo en el menú de la página.', 'Elige «Añadir a pantalla de inicio» y confirma con «Añadir».'],
    other: ['Abre el menú de tu navegador. Si estás en WhatsApp o en el correo, abre primero esta página en tu navegador.', 'Busca «Instalar aplicación» o «Añadir a pantalla de inicio» y confirma si aparece la opción.'],
    dismissed: 'Has cancelado la instalación.',
    failed: 'No se ha podido abrir la ventana de instalación.',
    accepted: 'Has confirmado la instalación en tu navegador.',
  },
  ca: {
    title: 'Desa el portal a la pantalla d’inici',
    browser: 'El navegador et demanarà que confirmis la instal·lació.',
    button: 'Instal·lar Academy',
    ios: ['Obre aquesta pàgina a Safari i prem Compartir. També ho pots trobar al menú de la pàgina.', 'Tria «Afegir a la pantalla d’inici» i confirma amb «Afegir».'],
    other: ['Obre el menú del navegador. Si ets al WhatsApp o al correu, obre primer aquesta pàgina al navegador.', 'Busca «Instal·lar aplicació» o «Afegir a la pantalla d’inici» i confirma si apareix l’opció.'],
    dismissed: 'Has cancel·lat la instal·lació.',
    failed: 'No s’ha pogut obrir la finestra d’instal·lació.',
    accepted: 'Has confirmat la instal·lació al navegador.',
  },
  en: {
    title: 'Save the portal to your home screen',
    browser: 'Your browser will ask you to confirm installation.',
    button: 'Install Academy',
    ios: ['Open this page in Safari and tap Share. You can also find Share in the page menu.', 'Choose “Add to Home Screen”, then tap “Add”.'],
    other: ['Open your browser menu. If you are in WhatsApp or an email app, open this page in your browser first.', 'Look for “Install app” or “Add to Home Screen” and confirm if the option is available.'],
    dismissed: 'You cancelled the installation.',
    failed: 'The installation window could not open.',
    accepted: 'You confirmed the installation in your browser.',
  },
}

export function InstallApp() {
  const text = messages[useLocale()]
  const { installed, ios, prompt, clearPrompt } = usePwa()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<'dismissed' | 'failed' | 'accepted' | null>(null)
  if (installed) return null

  async function install() {
    if (!prompt || busy) return
    setBusy(true)
    setOutcome(null)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      setOutcome(choice.outcome)
    } catch {
      setOutcome('failed')
    } finally {
      clearPrompt()
      setBusy(false)
    }
  }

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 text-navy shadow-sm" aria-label={text.title}>
    <div className="flex items-center gap-3"><Smartphone aria-hidden="true" className="h-6 w-6 shrink-0 text-gold" /><h2 className="text-lg font-bold">{text.title}</h2></div>
    {outcome && <p role="status" className="mt-3 text-sm font-medium">{text[outcome]}</p>}
    {prompt ? <>
      <p className="mt-2 text-base text-slate-600">{text.browser}</p>
      <button type="button" disabled={busy} onClick={install} className="mt-3 min-h-11 rounded-xl bg-gold px-4 py-2 text-base font-bold disabled:opacity-60">{text.button}</button>
    </> : outcome !== 'accepted' && <ol className="mt-3 list-decimal space-y-2 pl-5 text-base text-slate-700 marker:font-bold">{(ios ? text.ios : text.other).map(step => <li key={step}>{step}</li>)}</ol>}
  </section>
}
