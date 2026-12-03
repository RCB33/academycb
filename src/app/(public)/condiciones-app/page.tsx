import { LegalPage } from '../components/legal-page'

const title = 'Condiciones de uso de la aplicación Costa Brava Cup'

export const metadata = {
    title,
    description: 'Condiciones de consulta y gestión del torneo en la aplicación Costa Brava Cup.',
    alternates: { canonical: 'https://www.academycostabrava.com/condiciones-app' },
}

export default function AppTermsPage() {
    return (
        <LegalPage lang="es" title={title} updated="03/12/2026">
            <section>
                <h2>1. Objeto</h2>
                <p>La aplicación muestra información del torneo Costa Brava Cup: partidos, resultados, clasificaciones, estadísticas y plantillas. Es un servicio informativo y de gestión para la organización.</p>
            </section>
            <section>
                <h2>2. Usuarios</h2>
                <p>Familias y aficionados pueden consultar la información sin cuenta. El personal (administradores, responsables de campo y entrenadores) accede con credenciales asignadas por la organización, y debe usarlas de forma personal y no compartirlas.</p>
            </section>
            <section>
                <h2>3. Uso correcto</h2>
                <p>Está prohibido manipular datos, intentar acceder a áreas no autorizadas o interferir en el funcionamiento de la aplicación. Los responsables y entrenadores solo pueden modificar los datos de su ámbito asignado.</p>
            </section>
            <section>
                <h2>4. Exactitud de la información</h2>
                <p>La organización revisa los resultados, pero pueden producirse errores. Cualquier error puede comunicarse a <a href="mailto:costabravaacademy@gmail.com">costabravaacademy@gmail.com</a> y se corregirá.</p>
            </section>
            <section>
                <h2>5. Menores e imágenes</h2>
                <p>La participación de menores y la publicación de sus nombres, plantillas y, en su caso, imágenes se rige por la autorización firmada por sus padres, madres o tutores legales al inscribir al equipo. Las imágenes de la aplicación no pueden descargarse ni reutilizarse con fines comerciales.</p>
            </section>
            <section>
                <h2>6. Propiedad intelectual</h2>
                <p>El logotipo, el nombre Costa Brava Cup, los textos y el diseño son propiedad de la organización o cuentan con la autorización correspondiente. Su uso fuera de la aplicación requiere permiso expreso.</p>
            </section>
            <section>
                <h2>7. Disponibilidad</h2>
                <p>Se procura que la aplicación esté disponible, pero puede haber interrupciones por mantenimiento, por la cobertura en el campo o por causas ajenas a la organización.</p>
            </section>
            <section>
                <h2>8. Notificaciones</h2>
                <p>Las notificaciones son informativas y dependen de los servicios de Apple, Google y Expo. Pueden retrasarse o no llegar.</p>
            </section>
            <section>
                <h2>9. Cambios</h2>
                <p>La organización puede actualizar la aplicación y estas condiciones. Si el cambio es relevante, se comunicará en la aplicación.</p>
            </section>
            <section>
                <h2>10. Ley aplicable</h2>
                <p>Se aplica la legislación española. Para cualquier conflicto, los juzgados y tribunales de Girona, sin perjuicio de los derechos que correspondan a los consumidores.</p>
            </section>
        </LegalPage>
    )
}
