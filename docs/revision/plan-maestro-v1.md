# Plan maestro de AIDA v1, aprobado el 18-dic-2026 (copia literal)

Plan técnico de AIDA v1 (pacientes reales el sábado 9 de enero de 2027)

> **Nota (19-dic-2026):** las reglas clínicas vigentes están en docs/v1/reglas-clinicas-v1.md y en config/clinica/v1/. Si algo de este plan no coincide con esos archivos, ganan los archivos. Ejemplos de cambios posteriores: la hipoglucemia se da por recuperada con 85 o más, no con 70; la caída brusca aplica solo con medicamentos; en Diagnóstico, con lecturas bajas frecuentes y sin medicamentos, se da la respuesta de 70–79 de Fase 1; la regla de "solo el ayuno al despertar" ya está en el documento. El plan detallado de la etapa 2 está en docs/revision/plan-etapa-2.md.

## Contexto

Hoy AIDA tiene tres chats con lógica clínica repartida (Chat 1 en /chat, Chat2 en /chat2, Chat3 solo en ramas agent/aida3-*), reglas duplicadas en código y en config/aida/*.json, suscripciones push en memoria que se pierden, y rutas /api/dev/* activas en producción. Los 4 documentos de docs/v1/ (versión del 18-dic, tercera revisión) son la fuente de verdad. El objetivo es un solo motor de chat nuevo, en una rama aparte, donde las reglas deciden lo clínico y la IA solo redacta. Se conservan licencias, Mercado Pago, claves, panel y Mi cuenta.

Tus decisiones:

- Vercel Hobby ahora y Pro después.
- Sin login nuevo: la cuenta se identifica por el dispositivo, y para cambiar de teléfono se usan la clave de activación y el celular.
- Los datos de producción son de prueba.
- Si paga durante la prueba, pasa a Fase 1 de inmediato y se le suman los días que faltaban de la prueba.
- Precios 500 / 1,500 / 3,000 MXN. Se conserva ActivationRequest.
- Mensajes de seguridad: 3 o 4 variantes fijas aprobadas por ti.
- Dosis en formato numérico con la opción "no sé".
- Neon y Vercel se configuran juntos.
- Antes de cualquier commit o push a main, te muestro exactamente qué cambia y espero tu confirmación.

## Hallazgos en main

- Urgente: app/api/dev/aida2-memory/route.ts no pide clave: cualquiera puede leer datos de salud de un userId. create-paid-payment puede crear pagos "aprobados" en producción con AIDA_DEV_KEY.
- Al cambiar de teléfono los datos no se trasladan: activateCodeOnDevice crea un UserState nuevo con el deviceId nuevo.
- Las claves se generan con Math.random(), no hay límite de intentos y el panel no puede regenerar la clave.
- En iPhone, Safari y la app agregada a la pantalla de inicio guardan datos por separado: si el paciente se registra en Safari y después instala la app, nace otro deviceId.
- pushStore.ts guarda las suscripciones en memoria y push/send no tiene protección.
- dev.db está versionado en git. Hay dos esquemas (SQLite y Postgres). No hay pruebas automáticas. La IA es OpenAI gpt-4.1-mini y se mantiene.

## Contradicciones: docs/protocols/*.md frente a las reglas v1 (gana reglas-clinicas-v1.md)

Revisión preliminar. El informe completo está en docs/revision/contradicciones-protocolos-v1.md.

| # | Protocolo (literal) | Reglas v1 | Se aplica |
| --- | --- | --- | --- |
| 1 | fase1.md:36,42: ayuno "por debajo de 100", postcomida "100 a 140" como objetivo de la fase | Meta diaria F1: 80–130 / 160 o menos. Los valores 100 y 140 son solo criterio de avance | Las reglas v1 |
| 2 | fase2.md:82,247: permanencia / avance con "HbA1c menor a 5.6%" | No existe ese criterio | Se ignora |
| 3 | fase1.md:218: fruta "2 horas después del almuerzo…"; diagnostico_7_dias.md:306: "del desayuno o comida principal" | 10:00 AM–5:00 PM y nunca antes de 2 h después del desayuno | La tabla de fruta v1 |
| 4 | fase2.md:194: tolerada si queda "en 100 a 140" | "140 mg/dL o menos" | Las reglas v1 |
| 5 | Fruta tropical | Ya coinciden (no recomendada en Diagnóstico y F1; máximo 1 al día en F2) | ✔ |

## 1. Arquitectura: un motor de chat; las reglas deciden y la IA redacta

```
Mensaje o botón del paciente
   ▼
[1] Intérprete: glucosa (regex), momento (6 momentos + antes de dormir), síntomas de alarma,
    pedido de dosis, alimentos + clasificador IA (solo intención en JSON)
   ▼
[2] MOTOR DE REGLAS (TypeScript puro) con AJUSTES VIGENTES + historial reciente del paciente
    orden: seguridad → evento abierto → lectura → hábitos → educación
    → DECISIÓN { caso, glucosas permitidas, acciones, botones, efectos, alertas, versión de ajustes }
   ▼
[3] Efectos en BD (lectura, hipo, alerta para el panel, notificaciones, listas)
   ▼
[4] Redactor: seguridad = variantes fijas aprobadas | resto = IA + VALIDADOR (+1 reintento → plantilla)
   ▼
[5] ChatMessage → pantalla
```

Fichas de fase (config/clinica/v1/fases.json, valores iniciales):

| Ficha | Meta en ayuno | Meta a 2 h | Plato | Mediciones esperadas | Medicamentos |
| --- | --- | --- | --- | --- | --- |
| DIAGNOSTICO | 80–130 | max:160 (incluye 160) | 75/25 | los 6 momentos | solo se registran |
| FASE_1 | 80–130 | max:160 (incluye 160) | 75/25 | 6 momentos, menos las 2 h de platillos solo con alimentos seguros | reducción ≥50% |
| FASE_2 | 80–110 | max:140 (incluye 140) | 40/25/35 | ayuno + alimentos nuevos o pico + pruebas de carbohidrato | ≤10% de la dosis inicial |

Las lecturas antes de comer y antes de cenar se interpretan con la meta en ayuno.

Clasificación de cada lectura (las franjas de seguridad son fijas): <54 hipo nivel 2 → 54–69 hipo nivel 1 → 70–79 en rango, pero baja → dentro de la meta → arriba de la meta (por momento) → con síntomas de alarma, urgencias → sin momento, se pregunta.

Criterio de avance F1 → F2 (bloque avance de la ficha FASE_1, separado de la meta diaria), en una ventana de 14 días:

- Ayuno: al menos 90% de los ayunos por debajo de 100. Las lecturas de 70–79 cuentan a favor; las menores de 70 (hipoglucemia), en contra. Mínimo de 10 ayunos registrados; con menos, no se evalúa.
- 2 horas: al menos 90% de las mediciones de 2 h entre 100 y 140 (incluidos ambos). Las de 70 a 99 sin hipoglucemia también cuentan a favor. En la práctica cuentan a favor las de 70 a 140; las menores de 70, en contra.
- Medicamentos: si los toma, reducción de al menos 50% confirmada por su médico.

Si cumple → AIDA ofrece el cambio → el paciente lo acepta con un botón → PhaseChange.

Reglas de patrón (patrones.json; se evalúan después de cada lectura en ayuno):

- Lecturas bajas frecuentes: 3 o más ayunos de 70–79 en 7 días.
  - Sin medicamentos, Fase 1: ofrecer Fase 2 aunque todavía no cumpla el criterio de 2 h (origen: BAJAS_FRECUENTES en PhaseChange).
  - Sin medicamentos, Fase 2: recordar que verifique que cumple con sus porciones de carbohidratos.
  - Sin medicamentos, Diagnóstico: no se activa nada especial.
  - Con medicamentos (cualquier fase): recomendar consulta médica para valorar la dosis, registrar y crear una alerta en el panel.
- Caída brusca: promedio de ayuno de los 7 días anteriores de 130 o más (con al menos 3 lecturas) y aparece una lectura de 70–79 → consulta médica, registro y alerta.
- Tendencia (en ayuno y a las 2 h): cada lectura arriba de la meta se compara con el promedio de los 7 días anteriores del mismo tipo, solo si hay al menos 3 lecturas. Si mejoró, el motor marca TENDENCIA_MEJORA con la lectura, el promedio y el siguiente objetivo, y AIDA reconoce el avance (ejemplo de voz-de-aida.md).

Respuesta a 70–79 (se combina según medicamentos y fase; voz-de-aida.md:83-87):

- Con medicamentos: consultar pronto al médico para valorar la dosis + el consejo de carbohidratos de su fase.
- Sin medicamentos: no se menciona la dosis. En Fase 1 (y Diagnóstico, que usa el Protocolo 1): "agrega un poco más de carbohidrato saludable". En Fase 2: "verifica que estés cumpliendo con tus porciones de carbohidratos".
- Son mensajes de seguridad: variantes fijas aprobadas por ti para cada una de las 3 combinaciones.

Dudas sobre dosis o protocolos (nuevo):

- El intérprete distingue dos casos:
  - Pide cambiar su dosis ("¿le bajo a la metformina?"): mensaje de seguridad fijo, como antes.
  - Duda informativa ("¿para qué sirve la metformina?", "¿por qué no puedo comer mango?").
- Las preguntas sobre el protocolo de AIDA (qué puede comer, fruta, plato, fases) se responden primero con las fichas y el catálogo, que son la fuente de verdad, sin búsqueda web.
- Las preguntas de información clínica general (qué hace un medicamento, qué es la HbA1c, guías) van a la búsqueda web limitada a sitios oficiales, reutilizando lo de Chat3 (origin/agent/aida3-rebuild-20260719:app/api/chat3/route.ts):
  - la herramienta web_search de OpenAI con filters.allowed_domains;
  - la lista OFFICIAL_DOMAINS: diabetes.org, professional.diabetes.org, who.int, cdc.gov, niddk.nih.gov, nih.gov, medlineplus.gov, fda.gov, gob.mx, imss.gob.mx y salud.gob.mx, editable en config;
  - collectCitations para mostrar las fuentes como enlaces bajo el mensaje.
- A la búsqueda solo se envía el texto de la pregunta: nunca nombre, lecturas ni datos del paciente.
- La respuesta pasa por el mismo validador: se bloquea cualquier dosis o unidad de medicamento y cualquier cifra de glucosa que no esté en la decisión. Así no se cuelan las cifras de otras guías (p. ej., "menos de 180"). Si no pasa, se usa la plantilla de respaldo: "Cualquier ajuste lo decide tu médico…".
- Toda respuesta de este tipo termina con un cierre fijo, "Cualquier ajuste de dosis lo decide tu médico", y el botón [Agendar sesión con mi asesor], que agrega el motor, no la IA.
- Límite de búsquedas por paciente al día: 5, ajustable. Cada búsqueda tiene un costo adicional en OpenAI.
- Enlace de reservación: es un ajuste no clínico (AppSetting.advisorBookingUrl) editable desde el panel, validado como https://. Mientras no lo configures, el botón no aparece. Se registran los toques del botón para la tesis.

Validador (sin cambios respecto a tu ajuste A): bloquea solo cifras de glucosa que no estén en la decisión, y cualquier dosis o unidad de medicamento. Las porciones, minutos y horas pasan. Las glucosas permitidas ahora incluyen también el promedio de tendencia y los valores del criterio de avance (100, 140), cuando la decisión los usa.

Ajustes clínicos editables (BD sobre los valores iniciales de config, con rangos razonables e historial):

- Editables:
  - metas por fase;
  - criterio de avance: umbral del ayuno (90–110), franja de 2 h (mín. 80–110, máx. 120–160), % (50–100), ventana (7–30 días), mínimo de ayunos (5–20);
  - patrones: cuántas lecturas bajas (2–5) en cuántos días (5–14), promedio de caída brusca (110–180), mínimo de lecturas para promedios (2–7);
  - límite de búsquedas web por paciente al día (0–20);
  - límite de notificaciones base global (1–8);
  - horarios.
- Por paciente: el límite de notificaciones solo puede aumentarse sobre el valor base (hasta 8), queda con historial y se ve en su ficha.
- Fijos: franjas de seguridad (<54, <70, 70–79), seguimiento a los 15 min, síntomas de alarma, 240 por más de un día, mensajes de seguridad.

Catálogo de alimentos editable (nuevo):

- Se arma con docs/protocols/*.md (solo nombres, grupos y estado; sin cifras), una vez aprobado el informe de contradicciones.
- Cada alimento tiene, por fase: permitido / permitido con condición / no recomendado, más grupo, si es fruta tropical, región y origen (protocolo / asesor).
- Desde el panel puedes agregar o editar alimentos, por ejemplo regionales, con historial.
- Las ideas de comidas y la detección de alimentos usan este catálogo.
- Prioridad: el catálogo base va el 9-ene; la pantalla de edición puede llegar justo después.

Adherencia y resultados (se calculan, no se guardan aparte):

- Adherencia diaria = interacciones del paciente (mensajes enviados, botones, lecturas registradas) ÷ notificaciones recibidas ese día, con tope de 100%. Abrir la app sin interactuar no cuenta. Los días sin notificaciones no entran en el promedio.
- Resultados: promedios de glucosa por semana y HbA1c al inicio y a los 3 meses. El día 90, AIDA recuerda registrar la HbA1c en el chat y con una notificación de una sola vez.

## 2. Base de datos (cambios respecto a la versión anterior)

La estrategia no cambia: la migración es solo aditiva, se usa la rama de Neon preview y se hace un respaldo pre-v1 antes de publicar.

| Tabla | Cambio |
| --- | --- |
| Patient | + notificationLimitOverride (opcional; solo puede ser mayor que el valor base), usesMedication (calculado desde Medication) |
| GlucoseReading | + rangeClass (HIPO_2, HIPO_1, EN_RANGO_BAJA, EN_META, ARRIBA), trendAvg7d, trendImproved; ya no tiene "cuenta para avance": el avance se calcula con sus propias reglas |
| ClinicalAlert (nueva) | paciente, tipo (HIPO, BAJAS_FRECUENTES_CON_MEDS, CAIDA_BRUSCA, SIN_REGISTRO_2D, ALTAS_REPETIDAS), lecturas relacionadas, creada, revisada por el asesor |
| FoodCatalogItem / FoodCatalogChange (nuevas) | alimento, grupo, estado por fase, tropical, región, origen; historial de cambios |
| ScheduledNotification | + tipo HBA1C_90D |
| ClinicalSetting / ClinicalSettingChange | + claves de patrones y criterio de avance; también guarda los cambios del límite por paciente |
| AppSetting (nueva) | ajustes no clínicos editables: advisorBookingUrl, dominios oficiales; con historial |
| ChatMessage | + sources (enlaces oficiales citados), usedWebSearch |
| PhaseChange | + origin (CRITERIO, BAJAS_FRECUENTES, PAGO, ASESOR) |
| UiEvent (nueva) | eventos de la interfaz, p. ej. toque de "Agendar sesión con mi asesor" (para la tesis) |

## 3. Inicio de sesión

Sin cambios. Consentimiento (confirmado): casilla + nombre escrito + fecha y hora + dispositivo + versión del texto (Consent); al pagar se vincula al celular registrado.

## 4. Notificaciones (cambios)

Límite = notificationLimitOverride ?? base global (4). La prioridad y la reserva de cupo no cambian.
Nuevo aviso único HBA1C_90D a las 15:00 del día 90. Cuenta en el límite y su prioridad va después de "hora de comer".
Todo lo demás (silencio personal, despertar + 15 h, comida a las 15:00 si no abrió desde las 12:00, hipo fuera del límite, despachador para Hobby y Pro, paso guiado en iPhone) sigue igual.

## 5. Qué se conserva y qué se retira

Sin cambios.

## 6. Git y Vercel (cambio)

Regla nueva: antes de cualquier commit o push a main (el hotfix de la etapa 0 y el merge de publicación), te muestro la lista de archivos y el diff exactos, y espero tu confirmación.
Los commits en la rama v1 siguen la forma de trabajo paso a paso.

## 7. Etapas (cambios marcados con ➕)

| # | Fechas | Entrega | Cómo se prueba |
| --- | --- | --- | --- |
| 0 | 19 dic | Hotfix /api/dev/* (te muestro el diff y confirmas antes del commit y del push a main); rama v1; Neon preview y variables (juntos) | /api/dev/aida2-memory responde 404 en producción; el Preview abre |
| 1 | 19–20 dic | Config inicial + zod + trazabilidad + vitest; ➕ patrones.json; informe completo de contradicciones de docs/protocols | npm test; tú validas |
| 2 | 20–22 dic | Motor de reglas; ➕ franja "en rango, pero baja", criterio de avance separado de la meta, lecturas bajas frecuentes, caída brusca, tendencia de 7 días | Tabla de casos. ➕ Casos límite: 160 y 140 exactos; 99/100 en ayuno; 9 contra 10 ayunos registrados; lectura de 2 h de 92 (a favor) y de 65 (en contra); 3 lecturas de 70–79 en 7 días sin medicamentos en Diagnóstico, F1 (ofrece F2) y F2 (recordatorio de porciones), y con medicamentos (alerta); promedio previo de 130 con solo 2 lecturas (no se evalúa) o con 3 (alerta); tendencia en ayuno (150 con promedio de 180) |
| 3 | 22–23 dic | Esquema Prisma + capa de ajustes; ➕ ClinicalAlert, catálogo (tablas + carga inicial desde protocolos aprobados), límite por paciente | Migración en preview; rangos inválidos rechazados |
| 4 | 23 y 26 dic | Paciente, formulario, consentimiento (➕ nuevo mecanismo), iPhone | Teléfonos reales |
| 5 | 26–28 dic | Motor de chat + redactor + validador + /aida; ➕ dudas de dosis o protocolo: respuesta desde fichas y catálogo, o búsqueda en sitios oficiales (reutiliza Chat3) con fuentes citadas, cierre fijo, botón "Agendar sesión con mi asesor" y límite de búsquedas | Guiones; ➕ el validador acepta el promedio de tendencia y rechaza glucosas inventadas; "¿para qué sirve la metformina?" → fuentes oficiales, sin dosis, con botón; "¿cuánta metformina tomo?" → mensaje fijo de seguridad; respuesta web con "500 mg" o "menos de 180" → bloqueada y reemplazada por la plantilla de respaldo |
| 6 | 28–30 dic | Comidas, 3 listas con movimientos, ideas desde el catálogo, medicamentos | Arroz → pico; tortilla pico → seguro; ➕ mango sugerido en F1 = no |
| 7 | 30 dic–2 ene | Notificaciones; ➕ límite por paciente y aviso HBA1C_90D | Paciente de prueba con límite aumentado a 6 |
| 8 | 2–3 ene | Pagos (con días restantes de la prueba), cambio de teléfono, claves, bloquear y extender | Mercado Pago en modo prueba |
| 9 | 3–4 ene | /perfil (➕ meta y progreso de avance por separado); panel: lista, ➕ alertas clínicas (bajas frecuentes, caída brusca), ficha, mensajes, ajustes clínicos, límite por paciente, ➕ enlace de reservación y dominios oficiales; pregunta semanal | Recorrido de asesor y de paciente; ➕ sin enlace configurado el botón no aparece; con enlace, abre la reservación y el toque queda registrado |
| 10 | 5–6 ene | Piloto de 48 h + tu checklist | Fallas cerradas |
| 11 | 7 ene | Publicación (diff del merge a main mostrado y confirmado por ti) | Pruebas rápidas en producción |

Se puede recortar: ➕ la pantalla de edición del catálogo; las encuestas de 30 y 90 días; el botón y el panel "listos para Fase 2"; los códigos por grupo; la limpieza del código viejo.

## 8. Riesgos y preguntas

Riesgos:

- El criterio de avance y las alertas dependen de que haya suficientes lecturas: por eso los mínimos (10 ayunos; 3 lecturas para los promedios).
- Búsqueda web: el texto de páginas externas puede traer cifras o dosis de otras guías. Lo controlan el validador, el cierre fijo y la lista de dominios oficiales. Cada búsqueda tiene un costo adicional en OpenAI, por eso el límite diario por paciente.
- El aviso de privacidad ya menciona al "proveedor de inteligencia artificial". Conviene que el abogado confirme que también cubre la búsqueda web (que solo recibe la pregunta, sin datos del paciente).

Preguntas:

- ✔ Resuelta (18-dic): para el criterio de avance, lecturas bajas frecuentes, caída brusca y tendencia en ayuno cuenta SOLO el ayuno al despertar. Las de antes de comer y antes de cenar se interpretan con la meta de ayuno, pero no cuentan para avanzar de fase. (Ya está en reglas-clinicas-v1.md.)
- El enlace de reservación: pendiente; mientras tanto el botón queda oculto. No bloquea ninguna etapa.

## Requisito de David (19-dic-2026): conversación con IA, no un bot de preguntas y respuestas

AIDA debe funcionar como una IA conversacional: entiende lenguaje natural y el contexto del paciente (historial, fase, perfil, listas de alimentos) y responde de forma natural y personalizada. No debe funcionar buscando el mensaje en una tabla de preguntas y respuestas. El motor de reglas solo decide lo clínico cuando hay una glucosa, síntomas o medicamentos; todo lo demás (dudas de alimentación, motivación, hábitos) lo conversa la IA libremente, usando los protocolos y el catálogo como contexto. En la etapa 5 se probarán conversaciones libres, no solo los casos del motor.
