import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildAuthConfig, renderPreview } from './configure-auth-emails.mjs'

const template = buildAuthConfig(true).mailer_templates_recovery_content

function checkAddress(html, expected) {
    const visible = html.match(/<strong>([^<]+)<\/strong>/)[1].replaceAll('&amp;', '&')
    const href = html.match(/href="([^"]*#codigo=[^"]+)"/)[1].replaceAll('&amp;', '&')
    const fragment = new URLSearchParams(new URL(href).hash.slice(1))
    assert.equal(visible, expected)
    assert.equal(fragment.get('email'), visible)
    assert.match(fragment.get('codigo'), /^\d{6,10}$/)
}

test('la muestra que usa el generador por defecto abre con su correo visible', () => {
    checkAddress(renderPreview(template), 'familia+academy@example.invalid')
})

for (const email of ['tutor@example.invalid', 'familia+junior@example.invalid', 'tutor$&qa@example.invalid']) {
    test('la muestra conserva la dirección ' + email, () => {
        checkAddress(renderPreview(template, email), email)
    })
}
