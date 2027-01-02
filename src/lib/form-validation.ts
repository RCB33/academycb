import { z } from 'zod'

type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
export type InvalidField = { field: FormControl | HTMLAnchorElement; label: string; message: string }

// Browser validationMessage uses the device language and can echo the typed email.
// Keep native validity and translate these messages with the form's locale.
function validationHint(field: FormControl) {
    const v = field.validity
    if (v.customError) return field.validationMessage
    if (v.valueMissing) {
        if (field.type === 'checkbox') return 'Marca esta casilla para continuar.'
        if (field.type === 'radio' || field.tagName === 'SELECT') return 'Selecciona una opción.'
        return 'Completa este campo.'
    }
    if (v.typeMismatch && field.type === 'email') return 'Escribe un correo electrónico válido.'
    if (v.rangeUnderflow || v.rangeOverflow) return 'Elige un valor dentro del intervalo permitido.'
    if (v.tooShort) return 'El texto es demasiado corto.'
    if (v.tooLong) return 'El texto es demasiado largo.'
    return 'Revisa el formato de este campo.'
}

// Match the enrollment API before attempting a submission. Native type=email
// accepts a local hostname and required text fields can contain just spaces.
function enrollmentHint(field: FormControl) {
    const value = field.value?.trim() || ''
    if (field.type === 'tel' && field.name === 'phone' && field.value !== '' &&
        !/^\+?[0-9\s()-]{9,20}$/.test(value)) return 'Indica un teléfono válido.'
    if (field.type === 'email' && field.name === 'email' &&
        (value.length > 200 || !z.regexes.email.test(value))) return 'Escribe un correo electrónico válido.'
    if (value.length < 2 || value.length > 120) {
        if (field.name === 'guardian_name') return 'Indica el nombre completo del tutor/a.'
        if (/^player_\d+_child_name$/.test(field.name)) return 'Indica el nombre completo del jugador.'
    }
}

// Keep native constraints, but provide persistent feedback instead of relying
// on a mobile browser bubble which may be hidden by the sticky header.
export function invalidFormFields(form: HTMLFormElement): InvalidField[] {
    return Array.from(form.elements).flatMap(element => {
        if (!('willValidate' in element) || !('validity' in element)) return []
        const field = element as FormControl
        if (!field.willValidate) return []
        // Point to one checkbox per missing group without requiring that specific option.
        const choiceError = field.dataset?.choiceError
        if (choiceError) {
            const label = field.closest('[data-player]')?.getAttribute('data-player') || ''
            return [{ field, label, message: choiceError }]
        }
        const message = field.validity.valid ? enrollmentHint(field) : validationHint(field)
        if (!message) return []
        let label = field.getAttribute('aria-label') || ''
        if (!label && field.labels?.[0]) {
            const copy = field.labels[0].cloneNode(true) as HTMLElement
            copy.querySelectorAll('input,select,textarea,button').forEach(node => node.remove())
            label = copy.textContent?.trim() || ''
        }
        const player = field.closest('[data-player]')?.getAttribute('data-player')
        if (player) label = `${player} · ${label}`
        return [{ field, label: label || field.name || 'Campo obligatorio', message }]
    })
}

export function focusInvalidField(field: InvalidField['field']) {
    field.focus({ preventScroll: true })
    field.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
