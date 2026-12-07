'use client'

import { DraftInput, DraftSelect } from '@/components/forms/form-draft'
import { orderedClothingSizes } from '@/lib/size-guide'
import { SizeGuide } from '@/components/portal/size-guide'
import { useT } from '@/lib/i18n/client'
import type { AcademyEquipmentOffer } from '@/lib/offering'

export function AcademyEquipment({prefix,equipment,owns,onOwnsChange}:{prefix:string;equipment?:AcademyEquipmentOffer|null;owns:boolean;onOwnsChange:(owns:boolean)=>void}) {
  const t=useT()
  if(!equipment) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{t('No se pudo cargar la equipación de Academia. Recarga el formulario o contacta con Secretaría.')}</p>
  const input='mt-2 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm'
  return <fieldset className="space-y-4 rounded-xl border border-gold/50 bg-white p-4">
    <legend className="px-2 text-sm font-bold text-navy">{t('Equipación de entrenamiento obligatoria')}</legend>
    <p className="text-sm font-bold text-navy">{equipment.name} · {equipment.price.toFixed(2)} €</p>
    <p className="text-sm text-slate-600">{t('Todos los jugadores entrenan con la equipación oficial. Si necesitas comprarla, se suma una sola vez al primer pago, junto con la cuota y los extras que correspondan.')}</p>
    <label className="flex items-start gap-3 text-sm"><DraftInput type="checkbox" required name={`${prefix}equipment_ack`} value="yes" className="mt-1 h-5 w-5 shrink-0 accent-[#c9a830]"/><span>{t('Entiendo que la equipación oficial es obligatoria para entrenar en Academy.')}</span></label>
    <input type="hidden" name={`${prefix}equipment_owns`} value={owns?'yes':'no'}/>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={owns} onChange={e=>onOwnsChange(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#c9a830]"/><span>{t('Ya tengo la equipación oficial Academy.')}</span></label>
    {owns ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{t('No se añade otra equipación al pago. Secretaría comprobará que ya la tienes antes de aceptar la plaza.')}</p> : <>
      <label className="block text-sm font-bold">{t('Talla de la equipación')}<DraftSelect required name={`${prefix}equipment_size`} className={input} defaultValue=""><option value="">{t('Elige tu talla')}</option>{orderedClothingSizes(equipment.sizes).map(size=><option key={size} value={size}>{size}</option>)}</DraftSelect></label>
      <SizeGuide url={equipment.size_guide_url} productName={equipment.name}/>
      <label className="block text-sm font-bold">{t('Número de pie para los calcetines (EU)')}<DraftInput required name={`${prefix}equipment_foot_size`} type="number" inputMode="decimal" min="20" max="50" step="0.5" placeholder="Ej. 34" className={input}/></label>
      <p className="text-xs text-slate-500">{t('Secretaría revisará la talla y el número de pie y coordinará la entrega de la equipación.')}</p>
    </>}
  </fieldset>
}
