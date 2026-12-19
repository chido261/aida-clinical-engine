# Plan de AIDA v1

Dec 18, 2026 · @David Rodriguez

La versión 1 de AIDA debe estar funcionando con pacientes reales el Jan 9, 2027, al inicio del nuevo programa. La versión completa para la tesis se entrega en mayo de 2027, y la app se seguirá mejorando con actualizaciones. Este plan se usa junto con «Reglas clínicas oficiales de AIDA v1», «Voz de AIDA» y «AIDA: alcance, aviso de privacidad y consentimiento».

## Un día con AIDA

AIDA toma la iniciativa a lo largo del día y recuerda el contexto de cada conversación. Máximo 4 notificaciones al día; el seguimiento de hipoglucemia no cuenta en ese límite y se envía incluso en horario de silencio.

| Momento | Qué lo activa | Qué hace AIDA |
| --- | --- | --- |
| Al despertar | Hora de despertar del paciente | Notificación: pide la medición en ayunas |
| Responde la lectura | El paciente escribe su valor | Interpreta según su fase. Si está alta, ofrece botones: tips para bajar o ideas de desayuno |
| Conversación libre | El paciente pregunta | Asesora en comidas, dudas y necesidades, con respuestas coherentes y variadas |
| 2 horas después de comer (Fase 1) | El paciente contó que comió | Notificación: pide la medición. Si subió, pregunta qué comió y propone agregarlo a su lista |
| Regreso a la app | Abre la app tras una medición | Retoma el contexto: «Ya pasaron 3 horas desde tu última medición, ¿ya desayunaste?» |
| 3 horas sin abrir | No ha vuelto | Notificación con el mismo mensaje |
| Hora de comer | 3:00 PM, si no ha abierto la app desde las 12:00 | Notificación: «Hora de comer, estoy lista para ayudarte» |
| Noche | Hora calculada según su hora de despertar | Recomienda dormir por debajo de 160; si está arriba, sugiere un paseo de 10 minutos, siempre con ánimo |

## Ciclo del paciente

El paciente avanza por cuatro etapas; el paso entre fases lo calcula AIDA y lo confirma el paciente con un botón.

1. **Registro:** llena el formulario inicial, sin contraseña (la cuenta se identifica por su dispositivo), y acepta el aviso de privacidad. El consentimiento para la investigación es opcional.
2. **Diagnóstico (prueba gratis de 7 días):** se activa al crear la cuenta, con Protocolo 1, conteo de días y opciones para comprar un plan.
3. **Fase 1:** se activa al pagar. Empieza con 6 mediciones al día para construir las 3 listas de alimentos. Las listas nunca se cierran; conforme crece la lista de alimentos seguros, AIDA reduce las mediciones.
4. **Fase 2:** cuando AIDA detecta, en los últimos 14 días, ayunos por debajo de 100 y al menos 90% de las mediciones de 2 horas entre 100 y 140, y la reducción de medicamentos confirmada por el médico si aplica, ofrece el cambio. El paciente lo activa con un botón, y AIDA lo educa para integrar carbohidratos de forma progresiva.

## Funciones del paciente en la versión 1

Nueve funciones para el paciente, más la cuenta y los pagos.

1. **Registro inicial:** nombre, edad, sexo, peso, estatura, hora de despertar, años con diagnóstico, medicamentos y HbA1c. Cualquier dato se puede omitir y completar después.
2. **Chat con AIDA:** estilo WhatsApp, con botones de respuesta rápida.
3. **Registro e interpretación de lecturas** según la fase activa.
4. **Ideas de desayunos, comidas y cenas** según el protocolo de la fase.
5. **Las 3 listas de alimentos** (seguros, que causan pico y sustitutos), construidas dentro del chat con confirmación del paciente.
6. **Notificaciones:** al despertar, 2 horas después de comer, 3 horas sin abrir la app, hora de comer y cierre de la noche.
7. **Seguimiento de hipoglucemia** con aviso a los 15 minutos.
8. **Fases automáticas:** Diagnóstico, Fase 1 y Fase 2.
9. **Registro de ajustes de medicamentos** indicados por el médico.

**Agendar sesión con el asesor:** ante dudas sobre dosis o protocolos, AIDA da información general de guías clínicas y fuentes oficiales, y ofrece un botón para reservar una videollamada con el asesor. El enlace de reservación se configura desde el panel.

**Cuenta y pagos**

- **Cambio de teléfono con celular y clave de activación**, sin login nuevo, para que el paciente conserve su historial.
- **Licencias y Mercado Pago:** planes mensual, trimestral y anual.

## Perfil del paciente y datos que se guardan

Todos los datos se guardan desde el primer día, con fecha y hora, aunque las gráficas y estadísticas lleguen después.

**Lo que el paciente ve en su perfil**

- Sus datos del registro, fecha de inicio y días en el programa
- Fase actual
- Promedios de los últimos 14 días en ayuno y a las 2 horas, comparados con su meta
- Lecturas en meta y, por separado, su progreso hacia el criterio para pasar de fase
- Sus 3 listas de alimentos

**Lo que se guarda**

- Perfil inicial: peso, estatura, HbA1c, medicamentos y dosis al iniciar
- Lecturas: valor, momento (los 6 momentos de medición) y fase
- Comidas reportadas y alimentos agregados a cada lista
- Eventos de hipoglucemia: inicio, resolución y síntomas
- Ajustes de medicamentos confirmados por el médico
- Cambios de fase
- Uso de la app: días activos, mensajes y notificaciones respondidas
- Actualizaciones de peso y HbA1c
- Aceptación del aviso de privacidad y, si aplica, del consentimiento para la investigación

## Adherencia, uso y percepción

Cuatro indicadores para la tesis, calculados con los datos que AIDA ya guarda.

| Indicador | Cómo se calcula |
| --- | --- |
| Adherencia | Interacciones del paciente con AIDA frente a las notificaciones recibidas. Por ejemplo, si recibe 4 notificaciones al día e interactúa al menos 4 veces, está al pendiente. Abrir la app sin interactuar no cuenta. |
| Uso de la app | Días activos por semana, mensajes enviados y notificaciones respondidas |
| Percepción de ayuda | Pregunta semanal en el chat, con botones del 1 al 5: «¿Qué tanto te ayudó AIDA esta semana?» |
| Percepción de mejoría | Encuesta breve a los 30 y 90 días: cómo se siente, si entiende mejor su glucosa y si recomendaría AIDA |

**Resultados clínicos:** se miden con la evolución de los promedios de glucosa y con la HbA1c al inicio y a los 3 meses. AIDA le recuerda al paciente registrar su HbA1c a los 90 días.

Por confirmar con el asesor de tesis: si la encuesta final debe usar una escala validada, como la System Usability Scale (SUS).

## Panel del asesor

El panel reúne el seguimiento clínico y la administración de cuentas. Lo que ya existe en la app se revisa y se aprovecha.

| Función | Detalle | Estado |
| --- | --- | --- |
| Lista de pacientes | Fase, días en el programa y última lectura | Nueva |
| Alertas | Hipoglucemias recientes, pacientes sin registrar 2 días o más, lecturas muy altas repetidas | Nueva |
| Ficha del paciente | Promedios, 3 listas y ajustes de medicamentos | Nueva |
| Listos para Fase 2 | Pacientes que cumplen el criterio de avance | Nueva |
| Mensajes a un paciente | El asesor escribe y el paciente lo recibe en el chat como mensaje de AIDA | Nueva |
| Bloquear cuenta | Suspende el acceso del paciente | Existe algo parecido (cancelar) |
| Extender cuenta | Suma días al periodo del paciente | Existe |
| Códigos de extensión | Por paciente o por grupo. Suman 30, 90 o 365 días. Vencen si no se usan en el plazo que define el asesor. | Existe la base (códigos de activación) |
| Pagos y licencias | Planes mensual, trimestral y anual | Existe |

**Ajustes clínicos editables.** En la versión 1, el asesor puede cambiar desde su panel los valores numéricos clave: metas por fase, criterios de avance, límite diario de notificaciones y horarios. Cada cambio se valida contra rangos razonables y queda registrado con fecha. La edición de textos (ideas de comidas y mensajes) llega después; los mensajes de seguridad se mantienen fijos y solo cambian con una revisión cuidadosa.

**Límite de notificaciones:** 4 al día como valor base para todos; el asesor puede aumentarlo por paciente según sus necesidades.

**Catálogo de alimentos editable.** El asesor puede agregar o modificar alimentos de cada protocolo, por ejemplo alimentos regionales de otros estados, indicando su grupo y si están permitidos, permitidos con condición o no recomendados en cada fase. Si el calendario no alcanza, llega justo después del 9 de enero.

## Para después (tesis, mayo 2027)

Estas funciones se agregan después del 9 de enero, usando los datos acumulados desde el primer día.

- Gráficas de lecturas para el paciente
- Hojas de control en PDF para llevar al médico
- Pantalla de estadísticas para la tesis
- Encuestas de percepción con escala validada, si el asesor de tesis lo pide

## Decisiones de diseño

Tres decisiones guían la construcción para que AIDA sea segura, constante y se mantenga dentro de su alcance.

1. **Las reglas deciden; la IA redacta.** Un motor de reglas, que lee «Reglas clínicas oficiales de AIDA v1», decide todo lo clínico: cómo interpretar la lectura, cuándo activar el 15-15, cuándo recomendar urgencias y cuándo avanzar de fase. La IA solo redacta el mensaje con la voz de AIDA y conversa sobre comidas y dudas, sin cambiar valores ni indicaciones clínicas.
2. **Notificaciones que sí lleguen.** El registro incluye un paso guiado para agregar AIDA a la pantalla de inicio, necesario para recibir notificaciones en iPhone. Más adelante se evalúa WhatsApp como canal de recordatorios.
3. **Herramienta educativa.** AIDA educa y acompaña; no diagnostica, no indica dosis y no promete curas. La comunicación y la publicidad del programa dicen lo mismo.

## Indicaciones para Claude Code

Estas son las condiciones de partida para diseñar y programar la versión 1.

- **Base:** la rama `main`, que es la versión en producción en Vercel con base de datos Postgres en Neon. Las ramas `agent/aida3-*` se consultan solo para rescatar ideas, como el tono de Chat3.
- **Un solo motor de chat**, nuevo, que reemplace a Chat 1, Chat2 y Chat3.
- **Una sola fuente de verdad clínica:** «Reglas clínicas oficiales de AIDA v1», guardada en el proyecto. Ningún rango ni mensaje clínico se escribe fuera de ella.
- **Fases como configuración:** cada fase es una ficha de reglas editable; el código no repite reglas por fase.
- **Aprovechar lo que ya funciona:** licencias, Mercado Pago, códigos de activación, panel de administración y Mi cuenta.
- **Notificaciones reales:** las suscripciones deben guardarse en la base de datos y los envíos deben programarse. Hoy se pierden al reiniciar el servidor.
- **Seguridad:** revisar que las rutas `/api/dev/*` no queden activas en producción.
- **Forma de trabajo:** paso a paso, un archivo o función a la vez, con pruebas de cada parte antes de avanzar.
