# Plan técnico de la etapa 2 de AIDA v1 (motor de reglas), aprobado el 19-dic-2026

Fuente: plan propuesto por Claude Code en la sesión "Motor de reglas clínicas v1" y aprobado por David el 19-dic-2026 a las 11:49 (hora de México), con sus respuestas a P1–P8. El texto del plan se copia sin cambios. Las secciones finales indican qué cambió después de aprobarse.

---

## 1. Texto del plan (copia literal)

### Cómo funciona el motor

- Solo usa TypeScript, sin base de datos, sin IA y sin Date.now(). Cada función recibe las lecturas, al paciente, la hora actual (ahora) y las reglas (reglas, por defecto REGLAS_V1).
- En la etapa 3 los ajustes que guarde el asesor en la base se pasarán en lugar de REGLAS_V1 y el motor no tendrá que cambiar.
- El código del motor no lleva ninguna cifra clínica: todas salen de reglas. Una prueba revisa el código fuente y falla si aparece un número que no esté en una lista corta de permitidos (0, 1, 100 y conversiones de tiempo).
- Lo que devuelve son solo identificadores: la categoría, las acciones que ya existen en los JSON, el mensaje seguridad_*, si se abre o se cierra un evento, si se crea una alerta y cifras_permitidas, que son las cifras de glucosa que después el validador dejará pasar.
- Los días se cuentan en el calendario de hora de México (America/Mexico_City).
- Los promedios se comparan sin redondear. Por ejemplo, lectura × n < suma en lugar de redondear el promedio y luego comparar.

### Archivos, todos en app/lib/v1/motor/

| Paso | Archivo | Qué contiene |
| --- | --- | --- |
| 1 | tipos.ts | Lectura {valor, momento \| null, fecha}, Paciente {fase, tomaMedicamentos, reduccionConfirmadaPct \| null}, EventoHipo y los tipos de cada decisión |
| 1 | fechas.ts + prueba | diaMexico(fecha) y enVentana(lecturas, ahora, dias, {incluyeHoy}) |
| 2 | clasificar.ts + prueba | clasificarLectura(lectura, paciente, reglas) → nivel 2, nivel 1, en_rango_baja, dentro_de_meta, ayuno_arriba_de_meta, dos_horas_arriba_de_meta, antes_de_dormir_ok/arriba o momento_no_indicado |
| 3 | avance.ts + prueba | evaluarAvance(lecturas, paciente, ahora, reglas) → para ayuno, 2 h y medicamentos: {evaluado, aFavor, total, cumple}; al final, ofrecerFase2 |
| 4 | patrones.ts + prueba | lecturasBajasFrecuentes, caidaBrusca, tendencia y valorAltoSeMantiene (la regla de >240 por más de 24 h) |
| 5 | hipoglucemia.ts + prueba | Evento 15-15: abrirEvento, registrarControl, sintomasSinLectura, revisarSeguimiento(evento, ahora) para los avisos cada 15 min, la alerta a los 30 y el cierre "sin respuesta" a los 60 |
| 6 | decidir.ts + prueba | El orquestador aplica el orden de prioridad: seguridad (síntomas de alarma, <70), evento abierto, lectura actual y patrones |
| 6 | sin-cifras.test.ts y index.ts | La prueba de que el código no tiene cifras y las exportaciones públicas |
| 7 | CLAUDE.md | Cierre de la etapa |

Un paso por archivo, con npm test al terminar cada uno. Las pruebas usan cifras literales del documento a propósito, para comparar el motor con lo escrito en reglas-clinicas-v1.md. Además hay una prueba con reglas modificadas (por ejemplo, meta de ayuno 120) que confirma que el motor obedece a la configuración y no a valores fijos.

### Tabla de casos límite

#### C · Clasificación de cada lectura (sin medicamentos, salvo que se indique)

| # | Fase | Momento | Valor | Resultado esperado |
| --- | --- | --- | --- | --- |
| C1 | F1 | ayuno | 53 | Hipoglucemia nivel 2, seguridad_hipo_nivel_2, abre evento |
| C2 | F1 | ayuno | 54 | Hipoglucemia nivel 1, seguridad_hipo_nivel_1, abre evento |
| C3 | F1 | 2 h comida | 65 | Hipoglucemia nivel 1, abre evento |
| C4 | F1 | 2 h comida | 69 / 70 | Nivel 1 / en_rango_baja |
| C5 | F1 | ayuno | 70 / 79 | en_rango_baja + aumentar_carbohidratos_plato |
| C6 | F1 | ayuno | 75, con medicamentos | en_rango_baja + consultar_medico_pronto_valorar_dosis (ver P6) |
| C7 | F2 | ayuno | 75 | verificar_porciones_carbohidratos |
| C8 | DIAG | ayuno | 75 | Igual que F1: aumentar_carbohidratos_plato |
| C9 | F1 | ayuno | 80 | dentro_de_meta |
| C10 | F1 y F2 | ayuno | 99 / 100 | Ambos dentro_de_meta (la meta diaria no cambia en 100; el 100 solo importa para el avance, ver A5) |
| C11 | F1 | ayuno | 130 / 131 | dentro_de_meta / ayuno_arriba_de_meta |
| C12 | F2 | ayuno | 110 / 111 | dentro_de_meta / ayuno_arriba_de_meta |
| C13 | F1 y DIAG | 2 h comida | 160 / 161 | dentro_de_meta / dos_horas_arriba_de_meta + volver_a_medir_segun_protocolo |
| C14 | F2 | 2 h comida | 140 / 141 | dentro_de_meta / dos_horas_arriba_de_meta |
| C15 | F1 | 2 h comida | 92 | dentro_de_meta (y cuenta a favor para el avance) |
| C16 | F1 | antes de comer / antes de cenar | 131 / 130 | Se interpretan con la meta de ayuno: arriba / dentro |
| C17 | F1 / F2 | 2 h desayuno / 2 h cena | 161 / 140 | Se interpretan con la meta de 2 h: arriba / dentro |
| C18 | cualquiera | antes de dormir | 159 / 160 | Bien / arriba, caminata de 10 min (P4) |
| C19 | cualquiera | antes de dormir | 65 | Hipoglucemia nivel 1 |
| C20 | F1 | sin momento | 150 / 60 | momento_no_indicado / hipoglucemia (P5) |
| C21 | F1 | ayuno | 110 con síntomas de alarma, o síntomas sin lectura | Urgencias, seguridad_urgencias_glucosa_alta |
| C22 | — | — | 0, -5, 92.5 | Error de entrada: el valor debe ser un entero positivo |
| C23 | F1, reglas modificadas (meta de ayuno máx. 120) | ayuno | 125 | ayuno_arriba_de_meta (el motor obedece a la configuración) |

#### A · Criterio de avance de F1 a F2 (últimos 14 días; solo cuenta el ayuno al despertar)

| # | Caso | Esperado |
| --- | --- | --- |
| A1 | 10 ayunos <100, 10 de 2 h entre 70 y 140, sin medicamentos | ofrecerFase2 = true |
| A2 | 9 ayunos, todos <100 | Ayuno no cumple: hacen falta 10 |
| A3 | 10 ayunos, 9 <100 y 1 de 100 | Cumple (justo 90%) |
| A4 | 10 ayunos, 8 <100 | No cumple (80%) |
| A5 | Ayuno de 99 cuenta a favor y de 100 en contra | Límite exacto |
| A6 | 20 ayunos: 18 <100 / 17 <100 | Cumple (90%) / no cumple (85%) |
| A7 | 10 ayunos con un 75 aislado | Cumple; el 70–79 aislado no impide avanzar |
| A8 | 10 ayunos con un 65 | Depende de P2 |
| A9 | 2 h: 70 y 140 a favor; 69 y 141 en contra; 92 a favor | Límites exactos |
| A10 | 2 h: 18 de 20 a favor / 17 de 20 | Cumple / no cumple |
| A11 | 2 h: 9 mediciones contra 10 | "No se evalúa" contra se evalúa (P3) |
| A12 | Las 2 h de desayuno y de cena cuentan; antes de comer y antes de cenar no cuentan en ningún criterio | — |
| A13 | Una lectura en el día 15 queda fuera de la ventana (P1) | No se cuenta |
| A14 | Con medicamentos: 49% confirmada / 50% confirmada / 60% sin confirmar / sin medicamentos | No / sí / no / no aplica |
| A15 | Paciente en DIAG o en F2 | No se evalúa (solo F1 tiene avance) |

#### B · Lecturas bajas frecuentes (ayuno al despertar de 70–79, 7 días)

| # | Caso | Esperado |
| --- | --- | --- |
| B1 | 2 lecturas de 70–79 | No se activa |
| B2 | 3 lecturas, F1, sin medicamentos, sin cumplir el criterio de 2 h ni el de ayuno | ofrecer_fase_2 |
| B3 | 3 lecturas, sin medicamentos: F2 / DIAG | recordar_porciones_carbohidratos / respuesta_70_79_fase_1 (sin oferta) |
| B4 | 3 lecturas, con medicamentos (DIAG, F1 y F2) | recomendar_consultar_medico_valorar_dosis, registrar, alerta_panel_asesor |
| B5 | 3 lecturas, pero una fue antes de comer | No se activa (solo cuenta el ayuno al despertar) |
| B6 | Una de las 3 cae fuera de los 7 días | No se activa |
| B7 | Lecturas de 69 y 80 no cuentan; 70 y 79 sí | Límites exactos |

#### CB · Caída brusca (solo con medicamentos)

| # | Caso | Esperado |
| --- | --- | --- |
| CB1 | 3 ayunos previos con promedio exacto de 130 y lectura de 75 | Se activa: consultar médico, registrar, alerta |
| CB2 | Ayunos previos 130, 130 y 129 (promedio 129.67) | No se activa |
| CB3 | Solo 2 ayunos previos (promedio 200) | No se activa (hacen falta 3) |
| CB4 | Igual que CB1 pero sin medicamentos | No se activa |
| CB5 | Lectura de 70 / 79 / 80 | Sí / sí / no |
| CB6 | Las lecturas antes de comer no entran en el promedio; las de fuera de 7 días tampoco | — |

#### T · Tendencia (solo cuando la lectura está arriba de la meta; mínimo 3 lecturas previas)

| # | Caso | Esperado |
| --- | --- | --- |
| T1 | F2, 2 h de 160 con promedio previo de 2 h de 180 (el ejemplo del documento) | Mejora: reconocer_avance y recordar_meta |
| T2 | Lectura igual al promedio | No cuenta como mejora |
| T3 | Solo 2 lecturas previas | No se evalúa |
| T4 | Lectura dentro de la meta | No se evalúa la tendencia |
| T5 | Ayuno solo se compara con ayuno y 2 h con 2 h (con datos mezclados) | — |
| T6 | Antes de comer arriba de la meta | Sin tendencia (no pertenece a ningún grupo) |

#### H · Hipoglucemia y su evento de control

| # | Secuencia | Esperado |
| --- | --- | --- |
| H1 | 65 | Abre el evento, 15-15 número 1, aviso a los 15 min |
| H2 | 65 → 85 | Cierra el evento: recuperado, colación si no hay comida próxima |
| H3 | 65 → 84 / → 70 | Sigue abierto: colación o comida próxima, medir en 15 min |
| H4 | 65 → 75 → 80 (2 controles seguidos de 70–84) | Alerta al asesor, medir cada 15 min hasta 85, estar acompañado de un familiar |
| H5 | 65 → 75 → 80 → 82 | Sin una segunda alerta |
| H6 | 65 → 75 → 65 → 75 | No son seguidos: sin alerta; el segundo 65 es el 15-15 número 2 |
| H7 | 65 → 60 → 68 | Urgencias: el control después del segundo 15-15 sigue por debajo de 70 |
| H8 | 65 → 75 → 65 → 69 (sin ser seguidos) | Urgencias (se cuentan todos los 15-15 del evento) |
| H9 | 65 → 60 → 85 | Cierra, sin urgencias |
| H10 | 65 → 50 | Repetir el 15-15 con el mensaje de nivel 2 (P8) |
| H11 | Síntomas sin lectura: puede medirse / no puede / con confusión, desmayo o convulsión | Pedir medición / 15-15 que abre evento (número 1) / urgencias |
| H12 | Evento abierto y "no puede tragar" o "inconsciente" | Urgencias y nada por la boca |
| H13 | Sin respuesta: +15 aviso, +30 aviso y alerta, +45 aviso, +60 se cierra "sin respuesta" con la alerta abierta | — |
| H14 | Responde con 75 a los +25 min | El reloj de "sin respuesta" vuelve a empezar (P7) |
| H15 | Lectura menor de 70 con un evento abierto | Es un control, no abre otro evento |
| H16 | Evento cerrado y después una lectura de 62 | Evento nuevo, con los contadores en cero |

#### GA · Valor alto que se mantiene

| # | Caso | Esperado |
| --- | --- | --- |
| GA1 | 241 y 241 separadas por 24 h y 1 min / por 24 h exactas | Sí / no |
| GA2 | 250, luego 240, luego 250 tres días después | No (el 240 está en medio) |

### Otros acuerdos del plan

Para avanzar con medicamentos el motor recibe el porcentaje de reducción ya calculado. Cómo calcularlo cuando el paciente toma varios medicamentos queda para la etapa en que se registren los ajustes. Evitar alertas repetidas (por ejemplo, de lecturas bajas frecuentes) le toca a la etapa 3, en la base de datos. El motor solo indica si la condición se cumple.

---

## 2. Decisiones P1–P8 (aprobadas por David)

| # | Pregunta de Claude Code | Decisión de David |
| --- | --- | --- |
| P1 | Ventanas de días: días de calendario u horas exactas | Días de calendario en hora de México ("en 7 días" y "últimos 14 días" incluyen hoy; "los 7 días anteriores" excluyen el día de la lectura). |
| P2 | ¿Un ayuno menor de 70 cuenta a favor del avance? | El ayuno menor de 70 cuenta en contra en el criterio de avance. |
| P3 | ¿Qué significa "con menos de 10 mediciones de 2 h, este criterio no se evalúa"? | Con menos de 10 mediciones de 2 h todavía no se ofrece la Fase 2. |
| P4 | Antes de dormir con 70–79 | Menos de 70 activa el 15-15; de 70 a 79 se da también la respuesta de 70–79 (con medicamentos, consultar al médico), además de la regla de dormir por debajo de 160. |
| P5 | Momento no indicado | Menos de 70 sin momento indicado: 15-15 de inmediato sin preguntar; con 70 o más, se pregunta el momento. |
| P6 | 70–79 con medicamentos | Sí, con medicamentos van las dos acciones: consultar al médico y la acción de la fase. |
| P7 | Reloj de "sin respuesta" | Corre desde la última lectura reportada dentro del evento. |
| P8 | Control menor de 54 dentro de un evento | Usa el mensaje de nivel 2. |
| GA | ¿Incluir la regla de >240 sostenido en esta etapa? | Sí, valorAltoSeMantiene entra en la etapa 2. |

### Frases que quedaron en docs/v1/reglas-clinicas-v1.md (commit 26b3f28)

| Decisión | Sección | Frase |
| --- | --- | --- |
| P2 | Fases y protocolos, ayuno | "Un ayuno menor de 70 cuenta en contra." |
| P3 | Fases y protocolos, 2 horas | "…con menos, este criterio no se evalúa. Mientras no se evalúe, AIDA todavía no ofrece la Fase 2 por el criterio de avance (la oferta por lecturas bajas frecuentes no cambia)." |
| P1 | Fases y protocolos | "Los días se cuentan como días de calendario en hora de México (America/Mexico_City). "En 7 días" y "los últimos 14 días" incluyen el día de hoy; "los 7 días anteriores" (tendencia y caída brusca) no incluyen el día de la lectura." |
| P5 | Rangos meta | "Si la lectura es menor de 70 mg/dL, AIDA aplica el 15-15 de inmediato sin preguntar el momento; con 70 o más, pregunta el momento." |
| P4 | Rangos meta | "Antes de dormir, una lectura menor de 70 activa el 15-15, y una de 70–79 recibe también la respuesta de 70–79 de la tabla, además de la regla de dormir por debajo de 160." |
| P6 | Rangos meta | "Si el paciente toma medicamentos, a una lectura de 70–79 se le dan las dos respuestas: consultar a su médico y la acción de su fase." |
| P8 | Hipoglucemia, control | "Si el control es menor de 54, se usa el mensaje más firme de la hipoglucemia nivel 2." |
| P7 | Notificaciones clínicas | "El tiempo sin respuesta se cuenta desde la última lectura que el paciente reportó dentro del evento (si el evento se abrió sin lectura, desde que se abrió)." |

---

## 3. Cambios después de aprobarse

- **P3:** se agregó la aclaración "(la oferta por lecturas bajas frecuentes no cambia)". Después, la frase se dividió en dos oraciones para no romper la cita literal "…con menos, este criterio no se evalúa." que usa fases.json.
- **P7:** se agregó el caso sin lectura ("si el evento se abrió sin lectura, desde que se abrió").
- **Paso 1, ya hecho (commit 26b3f28):** fechas.ts quedó con `diaMexico`, `numeroDiaMexico`, `enUltimosDias` (incluye hoy y excluye lecturas posteriores a "ahora") y `enDiasAnteriores` (excluye el día de la referencia), en lugar del `enVentana(..., {incluyeHoy})` del plan. En tipos.ts, `comprobarLectura` cubre el caso C22. EventoHipo y los tipos de decisión todavía no están en tipos.ts.
- **Casos que dependían de una P, ya definidos por la decisión:** C6 (P6), C18 (P4: 70–79 antes de dormir también recibe la respuesta de 70–79), C20 (P5), A8 (P2: el 65 cuenta en contra), A11 (P3), H10 (P8) y H14 (P7). La tabla no se reescribió con la decisión aplicada; al implementar cada paso, el resultado esperado de estos casos debe seguir la decisión.
- **Paso 2, tabla C aprobada por David el 19-dic-2026 (documento y lecturas.json en el commit 7b6c6a9):**
  - C16: antes de comer o antes de cenar por arriba de la meta usa `antes_de_comida_arriba_de_meta` (agua_natural, caminar_si_es_seguro, revisar_ultima_comida, volver_a_medir_segun_protocolo), no las acciones de ayuno arriba de la meta.
  - C18: antes de dormir por debajo de 160 lleva `recomendar_irse_a_dormir`; con 160 o más, `sugerir_paseo_antes_de_dormir` + `volver_a_medir_segun_protocolo`.
  - C11, C12, C14, C17 y C23: las categorías arriba de la meta llevan además `volver_a_medir_segun_protocolo`.
  - C21 pasa a decidir.ts (paso 6).
  - Casos nuevos: C24 (75 sin momento, F1: `momento_no_indicado`) y C25 (75 en ayuno, F2, con medicamentos: `consultar_medico_pronto_valorar_dosis` + `verificar_porciones_carbohidratos`).
  - La acción del 15-15 es `aplicar_15_15`.
  - `cifras_permitidas` = el valor de la lectura y los límites de la meta aplicada.
  - En hipoglucemia, `cifras_permitidas` = la lectura, el umbral de inicio (70) y el umbral de recuperado (85), tomados de hipoglucemia.json; no se usan 54 ni 69 (decisión de David, 19-dic-2026).
- **P2 cambiada por David el 19-dic-2026:** las hipoglucemias (menores de 70) se excluyen del criterio de avance, en ayuno y en 2 h: no cuentan a favor ni en contra, ni para el mínimo de 10 lecturas. Razón: una hipoglucemia no es un dato de control, es un evento con su propio protocolo. Reemplaza la frase "Un ayuno menor de 70 cuenta en contra." y lo que dice la tabla de decisiones sobre P2.
  - A2 y A8: con menos de 10 ayunos válidos, el criterio de ayuno queda como no evaluado y no se ofrece la Fase 2.
  - A8: 10 ayunos con un 65 → 9 ayunos válidos; no se evalúa porque faltan 10.
  - A9: el 69 a las 2 h ya no cuenta en contra; se excluye.
- **Paso 3, decisiones de David del 19-dic-2026 (tabla A1–A15 aprobada):**
  - Resultado: { ayuno: {evaluado, aFavor, total, excluidas, cumple}, dosHoras: {evaluado, aFavor, total, excluidas, cumple}, medicamentos: {aplica, reduccionPct, cumple}, ofrecerFase2 }.
  - Diagnóstico y Fase 2: evaluarAvance devuelve null.
  - Si hay más de una lectura de ayuno al despertar en el mismo día, solo cuenta la primera.
  - El primer ayuno al despertar del día manda aunque sea menor de 70: en ese caso el día no cuenta (se excluye), porque una lectura posterior ya no es un ayuno real después del 15-15.
  - cifrasPermitidas del avance: 100, 70 y 140 (de fases.json).
  - Con menos de 10 ayunos válidos, el ayuno no se evalúa (frase agregada a reglas-clinicas-v1.md, con cita en fases.json).
  - A6: con un ayuno por día, en la ventana de 14 días caben como máximo 14 ayunos, así que "20 ayunos" no es posible. Se prueba 13/14 cumple y 12/14 no cumple, y con reglas modificadas (ventana de 20 días) 18/20 cumple y 17/20 no cumple.
  - Medicamentos: sin medicamentos el criterio no aplica y `cumple = true` (no impide ofrecer la Fase 2).
- **Paso 4, decisiones de David del 19-dic-2026 (tabla B, CB, T y GA aprobada):**
  1. En lecturas bajas frecuentes, caída brusca y tendencia en ayuno cuenta solo la primera lectura de ayuno al despertar de cada día.
  2. Las hipoglucemias (menores de 70) no entran en los conteos ni en los promedios, también en el promedio de la tendencia de 2 h.
  3. Lectura que activa cada patrón: lecturas bajas frecuentes y caída brusca, un ayuno al despertar de 70–79 (la caída brusca lo exige); tendencia, `ayuno_arriba_de_meta` o `dos_horas_arriba_de_meta` de clasificarLectura; valor alto que se mantiene, una lectura mayor de 240.
  4. Valor alto que se mantiene: la racha debe estar dentro de los últimos 7 días.
  5. cifrasPermitidas: lecturas bajas frecuentes 70 y 79; caída brusca, la lectura, 130, 70 y 79; tendencia, la lectura y el promedio previo redondeado al entero más cercano (solo para mencionarlo; la comparación sigue sin redondear); valor alto que se mantiene, las lecturas de la racha y 240.
  6. Resultado: `{ activa, acciones, cifrasPermitidas }` más `conteo` (lecturas bajas frecuentes), `promedioPrevio` y `n` (caída brusca), `evaluada`, `mejora`, `promedioPrevio` y `n` (tendencia), `desde` y `hasta` (valor alto que se mantiene).
  7. Las acciones repetidas entre patrones las quita decidir.ts.
  - Frases agregadas a reglas-clinicas-v1.md, con cita en patrones.json y glucosa-alta.json.
- **Paso 5, decisiones de David del 19-dic-2026 (tabla H1–H16 aprobada):**
  1. Evento: `{ estado (abierto | recuperado | sin_respuesta | urgencias), abiertoEn, ultimaLecturaEn, quinceQuince, controlesSeguidos70a84, alertaCreada, avisosEnviados, lecturas }`. Funciones `abrirEvento`, `registrarControl`, `sintomasSinLectura` y `revisarSeguimiento`; devuelven `{ evento, acciones, mensaje, cifrasPermitidas }` sin modificar el evento recibido.
  2. La colación de 70–84 se indica una sola vez después de cada 15-15. En el segundo control seguido de 70–84 y los siguientes: `medir_cada_15_min_hasta_85` y `estar_acompanado_de_familiar`; la alerta solo la primera vez. Ejemplo: 65 → 75 (colación) → 65 (15-15 n.º 2) → 75 (colación otra vez; los seguidos vuelven a 1) → 80 (medir cada 15 min y acompañado, sin alerta si ya hubo una).
  3. Como máximo una alerta por evento, sea cual sea la causa.
  4. Control de 54–69 y 15-15 sin lectura: `seguridad_hipo_nivel_1`.
  5. Después de urgencias, el evento se cierra con estado `urgencias`, se crea la alerta si todavía no existe y no se envían más avisos.
  6. `nada_por_la_boca` es una acción en hipoglucemia.json (urgencias.acciones_nada_por_la_boca).
  7. `revisarSeguimiento(evento, ahora)` calcula los avisos desde la última lectura (o desde la apertura) y usa `avisosEnviados` para no repetirlos; con una lectura nueva, `avisosEnviados` vuelve a 0 (P7).
  8. Una lectura tomada antes de los 15 minutos se registra, pero no cuenta como control; AIDA pide esperar a completar los 15 minutos (`esperar_completar_15_min`). Caso de prueba: 65 → (5 min) 66 → (10 min) 68 no da urgencias.
  9. cifrasPermitidas: la lectura, 70 y 85.
  10. Las lecturas sin momento cuentan como control si ya pasaron los 15 minutos.
  - Párrafo agregado a reglas-clinicas-v1.md ("Una lectura tomada antes de que pasen 15 minutos…"), con citas en hipoglucemia.json.
  - Cifras de regla pasadas a hipoglucemia.json: `urgencias.quince_quince_para_urgencias = 2` ("después del segundo 15-15") y `control.dos_controles_seguidos_70_84.controles = 2` ("70 a 84 en 2 controles seguidos").
  - Cuando toca un aviso, revisarSeguimiento devuelve `avisar: true` y la acción `pedir_nueva_medicion` (`seguimiento.accion_aviso`; frase "AIDA pide la nueva medición" de Notificaciones clínicas).
  - Una lectura menor de 54 antes de los 15 minutos recibe `esperar_completar_15_min` con el mensaje de nivel 2 (frase agregada al documento).
  - Urgencias sin un evento abierto también crea la alerta para el asesor (frase agregada al documento); evitar alertas duplicadas le toca a la etapa 3.

---

## 4. No definido en el plan (se define al implementar, con aprobación de David)

- **decidir.ts:** solo se definió el orden (seguridad: síntomas de alarma y <70 → evento abierto → lectura actual → patrones). No hay casos de prueba numerados.
- **sin-cifras.test.ts:** solo la regla general (falla si aparece un número que no esté en la lista de permitidos: 0, 1, 100 y conversiones de tiempo). No hay lista exacta de "conversiones de tiempo".
- **index.ts:** "las exportaciones públicas"; no se definió qué se exporta.
- **Forma exacta de lo que devuelve cada función** (campos de la decisión, de EventoHipo, etc.): solo se describió en general.
- **Resultado esperado de A8 con P2 aplicado:** la tabla dice "Depende de P2".
- **Casos de decidir.ts que combinen patrones** (por ejemplo, una lectura de 70–79 que además activa lecturas bajas frecuentes).
