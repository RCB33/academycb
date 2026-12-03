import { LegalPage } from '../components/legal-page'

const title = 'Política de privacidad de la aplicación Costa Brava Cup'
const email = 'costabravaacademy@gmail.com'

export const metadata = {
    title,
    description: 'Tratamiento de datos personales en la aplicación Costa Brava Cup y en su versión web de consulta.',
    alternates: { canonical: 'https://www.academycostabrava.com/privacidad-app' },
}

const treatments = [
    ['Cuenta anónima y favoritos', 'Guardar tus equipos favoritos', 'Ejecución del servicio'],
    ['Notificaciones push', 'Avisarte de los partidos de tus equipos favoritos', 'Tu consentimiento, retirable en los ajustes del dispositivo'],
    ['Personal', 'Gestionar resultados, partidos y plantillas', 'Ejecución del servicio y relación con la organización'],
    ['Datos de jugadores y fotos', 'Mostrar plantillas, resultados, estadísticas y, si se autoriza, en redes sociales de la academia', 'Consentimiento de los padres, madres o tutores legales, recogido al inscribir al equipo'],
]

export default function AppPrivacyPage() {
    return (
        <LegalPage lang="es" title={title} updated="03/12/2026">
            <section>
                <h2>1. Responsable del tratamiento</h2>
                <ul>
                    <li>Titular: Manuel Matías Martínez</li>
                    <li>Nombre comercial: Costa Brava Cup, organizado por Academy Costabrava</li>
                    <li>NIF: 41531898Q</li>
                    <li>Domicilio: RBLA. Generalitat 36. Sant Feliu de Guíxols (Girona)</li>
                    <li>Correo de contacto: <a href={`mailto:${email}`}>{email}</a></li>
                    <li>Teléfono: <a href="tel:+34654139429">+34 654 139 429</a></li>
                    <li>Web: <a href="https://www.academycostabrava.com/">https://www.academycostabrava.com/</a></li>
                </ul>
            </section>
            <section>
                <h2>2. Ámbito</h2>
                <p>Esta política se aplica a la aplicación móvil Costa Brava Cup (iOS y Android) y a su versión web de consulta. No se aplica a servicios de terceros a los que se acceda desde la aplicación.</p>
            </section>
            <section>
                <h2>3. Datos que tratamos</h2>
                <p><strong>a) Usuarios de consulta (familias, aficionados y visitantes):</strong> cuenta anónima generada automáticamente, sin nombre ni correo; equipos marcados como favoritos; token de notificaciones push del dispositivo, solo si aceptas las notificaciones.</p>
                <p><strong>b) Personal (administradores, responsables de campo y entrenadores):</strong> correo electrónico y contraseña para acceder al área de gestión; nombre y rol dentro de la aplicación; registro de los cambios que hacen en partidos (resultados, goles, sanciones, retrasos) y en la plantilla de su equipo.</p>
                <p><strong>c) Datos de equipos y jugadores:</strong> equipos: nombre, categoría, grupo, entrenador y escudo. Jugadores: nombre, apellidos, dorsal y posición, y, cuando la familia lo autoriza, fotografía de perfil. No recogemos fecha de nacimiento, documentos de identidad ni datos de salud.</p>
            </section>
            <section>
                <h2 id="finalidad">4. Finalidad y base jurídica</h2>
                <div className="mt-4 overflow-x-auto rounded-lg border" role="region" aria-labelledby="finalidad" tabIndex={0}>
                    <table className="w-full min-w-[35rem] border-collapse text-left text-sm leading-6">
                        <thead className="bg-navy text-white">
                            <tr>{['Tratamiento', 'Finalidad', 'Base jurídica'].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr>
                        </thead>
                        <tbody>{treatments.map(([name, purpose, basis]) => (
                            <tr key={name} className="border-t align-top even:bg-slate-50">
                                <th scope="row" className="p-3">{name}</th>
                                <td className="p-3">{purpose}</td>
                                <td className="p-3">{basis}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                </div>
            </section>
            <section>
                <h2>5. Menores de edad</h2>
                <p>Los datos de menores se tratan solo con la autorización expresa de sus padres, madres o tutores legales, recogida al inscribir el equipo. Esa autorización cubre la publicación de nombres y, si se ha dado, de imágenes en la aplicación y en las redes sociales de la academia. Para retirarla o pedir la supresión de un dato, escribe a <a href={`mailto:${email}`}>{email}</a> indicando equipo y categoría.</p>
            </section>
            <section>
                <h2>6. Destinatarios y proveedores</h2>
                <ul>
                    <li>Supabase: alojamiento de la base de datos y autenticación.</li>
                    <li>Expo: envío de notificaciones push.</li>
                    <li>Google (Firebase Cloud Messaging): notificaciones en Android.</li>
                    <li>Apple (Apple Push Notification service): notificaciones en iOS.</li>
                    <li>Vercel: alojamiento de la versión web</li>
                </ul>
                <p>No vendemos datos ni los cedemos para publicidad. No usamos analítica publicitaria dentro de la aplicación.</p>
            </section>
            <section>
                <h2>7. Transferencias internacionales</h2>
                <p>Algunos proveedores (por ejemplo Google o Apple) pueden tratar datos fuera del Espacio Económico Europeo, con las garantías del RGPD, en concreto las cláusulas contractuales tipo de la Comisión Europea.</p>
            </section>
            <section>
                <h2>8. Conservación</h2>
                <ul>
                    <li>Cuenta anónima y favoritos: hasta que dejes de usar la app o borres tus datos.</li>
                    <li>Token de notificaciones: hasta que desactives las notificaciones o desinstales la app.</li>
                    <li>Datos de jugadores, equipos y fotos: durante la temporada del torneo, salvo solicitud de supresión.</li>
                    <li>Datos del personal: mientras mantengan su función en el torneo.</li>
                </ul>
            </section>
            <section>
                <h2>9. Tus derechos</h2>
                <p>Puedes ejercer acceso, rectificación, supresión, limitación, oposición y portabilidad escribiendo a <a href={`mailto:${email}?subject=Protecci%C3%B3n%20de%20datos`}>{email}</a> con el asunto &quot;Protección de datos&quot;. Responderemos en el plazo legal de un mes. Si no quedas satisfecho, puedes reclamar ante la Agencia Española de Protección de Datos (<a href="https://www.aepd.es/">www.aepd.es</a>).</p>
            </section>
            <section>
                <h2>10. Seguridad</h2>
                <p>Medidas técnicas y organizativas razonables: acceso restringido por roles, cifrado en tránsito y control de permisos en la base de datos. Ningún sistema es totalmente seguro.</p>
            </section>
            <section>
                <h2>11. Modo sin conexión</h2>
                <p>Los responsables de campo pueden registrar resultados sin cobertura. Esos datos se guardan en el dispositivo y se envían al servidor al recuperar la conexión.</p>
            </section>
            <section>
                <h2>12. Cambios</h2>
                <p>Si cambiamos la forma de tratar los datos, actualizaremos esta página y, si el cambio es relevante, lo comunicaremos en la aplicación.</p>
            </section>
        </LegalPage>
    )
}
