# AIDA: guía del proyecto para Claude Code

## Qué es AIDA
AIDA (Artificial Intelligence Diabetes Assistance) es una asesora educativa para adultos
con diabetes tipo 2. Es el proyecto de tesis de David Rodríguez, especialista en nutrición.
AIDA educa y acompaña: no diagnostica, no indica ni cambia dosis, no promete curas y no
sustituye la consulta médica.

- App web (PWA) con Next.js, Prisma y Postgres en Neon, publicada en Vercel.
- Producción: rama `main` → https://bajatuglucosa.com
- Reconstrucción v1: rama `v1` (despliegues de prueba Preview en Vercel).
- Entrega v1 con pacientes reales: sábado 9 de enero de 2027.

## Fuente de verdad
Estos documentos mandan sobre cualquier otro documento o código:

- `docs/v1/plan-aida-v1.md`: qué construir y decisiones de diseño.
- `docs/v1/reglas-clinicas-v1.md`: única fuente de reglas clínicas.
- `docs/v1/voz-de-aida.md`: personalidad y mensajes.
- `docs/v1/alcance-privacidad-consentimiento.md`: alcance, aviso de privacidad y consentimiento.

`PROJECT_CONTEXT_AIDA.md`, `docs/protocols/`, `docs/AIDA_*.md` y `config/aida/*.json` están
desactualizados: solo sirven como referencia. Si contradicen a `docs/v1/`, gana `docs/v1/`
y se avisa a David antes de usar ese contenido.

## Reglas de trabajo
- Responder en español, claro y breve.
- Fechas siempre en hora de México (America/Mexico_City).
- Trabajar paso a paso: un archivo o función a la vez, con prueba antes de avanzar.
- No empezar una etapa nueva sin la aprobación de David.
- Nunca mostrar valores de los archivos `.env*`.
- Antes de cualquier commit o push a `main`: mostrar archivos y diff, y esperar la
  confirmación de David.
- Las reglas clínicas deciden; la IA solo redacta. Ningún rango, umbral ni mensaje clínico
  se escribe fuera de `docs/v1/` y `config/clinica/v1/`.
- Los mensajes de seguridad (hipoglucemia, urgencias, 70–79, pedido de dosis) son
  variantes fijas aprobadas por David. La IA no los redacta.
- Al reportar contenido clínico, copiar valores y textos de forma literal; no reinterpretar
  cifras.
- Nunca enviar nombre, celular ni lecturas de pacientes a la búsqueda web ni a servicios
  que no estén previstos en el plan.
- Las migraciones de base de datos son solo aditivas (no borrar ni renombrar).
- Nunca usar la base de producción para desarrollo ni para Preview.
- Correr las pruebas antes de cada commit.

## Arquitectura v1 (resumen)
Plan detallado: `docs/v1/plan-aida-v1.md` y el plan técnico aprobado el 18-dic-2026
(`docs/revision/plan-maestro-v1.md`).
El plan de la etapa 2 (casos C, A, B, CB, T, H, GA y decisiones P1–P8) está en
`docs/revision/plan-etapa-2.md`.

1. Intérprete: extrae la glucosa, el momento, los síntomas y la intención del mensaje.
2. Motor de reglas: TypeScript puro; lee las fichas de fase y los ajustes vigentes.
3. Efectos en base de datos: lecturas, hipoglucemia, alertas, notificaciones y listas.
4. Redactor: variantes fijas para seguridad; para lo demás, IA + validador.
5. El validador bloquea cifras de glucosa que no estén en la decisión y cualquier dosis
   o unidad de medicamento. Porciones, minutos y horas sí se permiten.

- Código nuevo: `app/lib/v1/`, `app/api/v1/`, página `/aida`.
- Valores clínicos iniciales: `config/clinica/v1/`; los ajustes editables viven en la base
  de datos, con historial.
- Chat 1 (`/chat`), Chat2 (`/chat2`) y `app/lib/aida*` son código viejo: no se extienden.

## Estado actual
_Actualizar al cerrar cada etapa._

- **Etapa 0 (cerrada, 18-dic-2026):**
  - Hotfix que elimina `/api/dev/*` en `main` (`2faca22`); 404 verificado en producción.
  - Rama `v1` creada con `docs/v1/` (`32b0815`) y este `CLAUDE.md`.
  - Neon: rama `preview` (copia de production, sin expiración). Vercel: `DATABASE_URL`
    de Preview apunta a esa rama; Production y Development siguen en producción.
  - Local: `.env.local` usa la rama `preview` con `APP_MODE=cloud` (la app aplica
    licencias y prueba como en la nube). La credencial de producción en `.env` está
    comentada.
- **No correr comandos de Prisma en local hasta la etapa 3** (`db:migrate`, `db:push`,
  `db:studio`, `prisma ...`): sin `PRISMA_ENV` usan `schema.prisma` (SQLite) y fallan
  con Postgres; con `PRISMA_ENV=production` van directo a producción. En la etapa 3
  `prisma.config.ts` pasa a un solo esquema Postgres que lee `.env.local`.
- **Etapa 1 (cerrada, 19-dic-2026):**
  - `config/clinica/v1/`: 10 archivos JSON (fases, lecturas, patrones, hipoglucemia,
    glucosa-alta, fruta, plato, notificaciones, principios, medicamentos) con 139 citas.
    Cada valor lleva `fuente {seccion, cita}`.
  - `app/lib/v1/config/`: esquemas zod (`esquemas.ts`) y carga validada y congelada
    (`cargar.ts`, `REGLAS_V1`).
  - Pruebas (vitest, 94): trazabilidad de cada cita y cifra contra
    `reglas-clinicas-v1.md`, cobertura de secciones y casos inválidos.
  - Informe `docs/revision/contradicciones-protocolos-v1.md` (`82d3493`): 12
    contradicciones (gana v1), 20 complementos para el catálogo y 14 puntos por decidir
    (N1–N14).
- **Siguiente: etapa 2 (requiere aprobación de David).** Motor de reglas en TypeScript
  puro que lee `REGLAS_V1`: clasificación de cada lectura, criterio de avance separado
  de la meta, lecturas bajas frecuentes, caída brusca, tendencia de 7 días e
  hipoglucemia; con tabla de casos límite en pruebas.
- **Pendientes:**
  - Decisiones N1–N14 del informe de contradicciones (David, antes de la etapa 3,
    catálogo de alimentos).
  - Textos de seguridad en `docs/v1/voz-de-aida.md` (`seguridad_hipo_nivel_1`,
    `seguridad_hipo_nivel_2`, `seguridad_urgencias_hipo`,
    `seguridad_urgencias_glucosa_alta`, `seguridad_pedido_dosis`); cada variante la
    aprueba David.
  - Definir las marcas "refuerza la vigilancia" y "leguminosas solo si aplica"
    (`criterio_leguminosas` sigue en `null` en `plato.json`).
  - Enlace de reservación para "Agendar sesión con mi asesor" (decisión de David; el
    botón queda oculto mientras no exista).
  - Actualizar `next` (hoy 16.1.6) por la vulnerabilidad crítica.
- **Pruebas en Windows:** correr `npm test` desde `C:\...` (unidad en mayúscula). Si la
  terminal abre la ruta como `c:\...`, vitest carga dos copias y todas las suites
  fallan con "Cannot read properties of undefined (reading 'config')".

## Comandos útiles
```bash
npm run dev        # servidor de desarrollo (http://localhost:3000)
npm run build      # prisma generate + next build
npm run lint       # ESLint
npx tsc --noEmit   # revisión de tipos
npm test           # pruebas (vitest)
```
Base de datos (Prisma; **no usar en local hasta la etapa 3**, ver "Estado actual"):
```bash
npm run db:generate   # generar el cliente
npm run db:studio     # ver datos (solo contra la base de desarrollo o preview)
npm run db:migrate    # nueva migración (solo contra desarrollo o preview, nunca producción)
```
Para revisar otras ramas sin cambiar de rama: `git show <rama>:<ruta>`.
