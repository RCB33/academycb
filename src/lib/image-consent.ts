export const GENERAL_DOCUMENT = 'Condiciones Generales Academia'
export const IMAGE_DOCUMENT = 'Autorización de imagen y vídeo'
export const CONSENT_VERSION = '2026.11'
export type ImageConsentOptions = { portal_internal: boolean; public_communications: boolean }
export type ConsentPlayer = { id: string; fullName: string; options: ImageConsentOptions }
export const NO_IMAGE_CONSENT: ImageConsentOptions = { portal_internal: false, public_communications: false }

export function imageConsentOptions(value: unknown): ImageConsentOptions {
    const options = value && typeof value === 'object' ? value as Record<string, unknown> : {}
    return { portal_internal: options.portal_internal === true, public_communications: options.public_communications === true }
}

// The portal accepts earlier signed versions too. Records are fetched newest first.
export function guardianSignatureLabel(records: readonly {
    guardian_id: string
    document_type: string
    document_version?: string | null
}[], guardianId: string): string | null {
    const signature = records.find(s => s.guardian_id === guardianId && s.document_type === GENERAL_DOCUMENT)
    if (!signature) return null
    return 'Condiciones y privacidad firmadas' + (signature.document_version ? ' · v' + signature.document_version : '')
}
