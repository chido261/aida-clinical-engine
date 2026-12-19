# Contradicciones entre los protocolos anteriores y las reglas clínicas v1

Fecha: 19 de diciembre de 2026 (hora de México). Etapa 1, paso 6.

Este informe compara los protocolos anteriores con la fuente única de verdad clínica de la v1. Es de solo lectura: no cambia `docs/v1/` ni `config/clinica/v1/`.

| Abreviatura | Archivo | Líneas |
| --- | --- | --- |
| **D** | `docs/protocols/diagnostico_7_dias.md` | 815 |
| **F1** | `docs/protocols/fase1.md` | 1117 |
| **F2** | `docs/protocols/fase2.md` | 1321 |
| **V1** | `docs/v1/reglas-clinicas-v1.md` (fuente de verdad) | 195 |

Las referencias se escriben `archivo:línea`. Las citas son literales.

## Clasificación

- **Contradicción (gana la regla v1):** el protocolo dice algo distinto de V1. Se usa V1 y el texto del protocolo no se copia.
- **Complemento compatible:** el protocolo no choca con V1 y agrega detalle útil, sobre todo para el catálogo de alimentos.
- **No está en las reglas v1 (necesita decisión de David):** el protocolo trae una regla o una cifra clínica que V1 no tiene. No se usa hasta que David decida.

## Resumen

| Clasificación | Hallazgos |
| --- | --- |
| Contradicción (gana la regla v1) | 12 |
| Complemento compatible | 20 |
| No está en las reglas v1 (decisión) | 14 |
| **Total** | **46** |

Además hay 3 notas de calidad de los archivos (sección final), que no son reglas.

---

## 1. Contradicciones (gana la regla v1)

### C1. Horario de la fruta
- D:306 — "Puede consumir fruta 2 horas después del desayuno o comida principal y antes de las 5:00 PM."
- F1:436 — "Puede consumir fruta 2 horas después del almuerzo o comida principal y antes de las 5:00 PM." (igual en F1:218 y F1:827–828)
- **V1:134** — "La fruta va entre las 10:00 AM y las 5:00 PM, y nunca antes de 2 horas después del desayuno."
- Diferencia: los protocolos no tienen el límite de inicio de las 10:00 AM y cuentan desde el "almuerzo o comida principal", no desde el desayuno.

### C2. Fruta en el desayuno
- D:169 — "La fruta no debe usarse como desayuno principal ni en cena."
- D:315 — "fruta en ayunas"; F1:446 — "fruta en ayunas" (en la lista "Evitar").
- F1:1005 — "usar fruta como base del desayuno" (en la lista "AIDA no debe").
- F1:935 — "No usar fruta si es desayuno temprano y la glucosa en ayunas está elevada."
- **V1:142** — "**Desayuno a partir de las 2:00 PM**: puede incluir una porción normal de fruta. En ese caso la fruta va en el desayuno, no hay ventana aparte y esa porción cuenta en el máximo diario."
- Diferencia: V1 permite fruta en el desayuno cuando el desayuno es a partir de las 2:00 PM. El resto ya lo cubre la ventana de V1:134.

### C3. Máximo de fruta en Fase 1
- F1:442 — "máximo 2 a 3 porciones al día si la glucosa se mantiene estable"
- **V1:144** — "Protocolo 1 (Diagnóstico y Fase 1), máximo 2 porciones al día; Protocolo 2 (Fase 2), máximo 3."

### C4. Máximo de fruta en Fase 2
- F2:573–574 — "2 a 3 frutas no tropicales al día si la glucosa está controlada" / "máximo 1 porción de fruta tropical al día"
- **V1:144** y **V1:146** — "máximo 3." / "En Fase 2, la fruta tropical cuenta dentro del máximo de 3 porciones."
- Diferencia: F2 permite hasta 3 no tropicales más 1 tropical (4 en total). V1 permite 3 en total, con la tropical incluida.

### C5. Metas diarias de Fase 1
- F1:36 — "Mantener o mejorar la glucosa en ayunas por debajo de 100 mg/dL."
- F1:42 — "Mantener la glucosa postcomida dentro del rango de 100 a 140 mg/dL."
- **V1:22** — "| Fase 1 | Variable, según el avance de cada paciente | Protocolo 1 | 80–130 | 160 o menos | Reducción de al menos 50% |"
- **V1:30** — "**Meta diaria y criterio de avance son distintos.**"
- Diferencia: F1 usa como meta diaria las cifras que en V1 son el criterio de avance a Fase 2.

### C6. Criterio de avance de Fase 1 a Fase 2
- F1:156 — "Su glucosa en ayunas se mantenga habitualmente por debajo de 100 mg/dL."
- F1:158 — "Su glucosa postcomida se mantenga habitualmente entre 100 y 140 mg/dL."
- F1:160 — "Logre estos rangos con menos dosis o menos medicamentos que al inicio, siempre bajo supervisión médica."
- F1:162 — "Si usa varios medicamentos, idealmente llegue a uno o dos medicamentos principales como máximo, incluyendo insulina si aplica."
- **V1:32–34** — "por debajo de 100 mg/dL en al menos 90% de los ayunos, con un mínimo de 10 ayunos registrados." / "entre 100 y 140 mg/dL en al menos 90% de las mediciones." / "si los toma, reducción de al menos 50% confirmada por su médico."
- Diferencia: "habitualmente" no es medible. V1 fija 90%, 14 días y un mínimo de 10 lecturas, y mide los medicamentos como reducción de al menos 50%, no por número de medicamentos.

### C7. Duración mínima de Fase 1
- F1:11 — "Duración mínima sugerida: 2 semanas."
- **V1:22** — "Variable, según el avance de cada paciente"
- Diferencia: en V1 las fases avanzan por criterio, no por días.

### C8. Metas diarias de Fase 2
- F2:60 — "Mantener glucosa en ayunas por debajo de 100 mg/dL."
- F2:66 — "Mantener glucosa postcomida entre 100 y 140 mg/dL."
- **V1:23** — "| Fase 2 | Variable, según el avance de cada paciente | Protocolo 2 | 80–110 | 140 o menos | Quedar con 10% o menos de la dosis inicial |"

### C9. Meta de medicamentos en Fase 2
- F2:72 — "Avanzar hacia control glucémico sin medicamentos, bajo supervisión médica."
- F2:241 — "Logre estos rangos sin medicamentos para glucosa, bajo supervisión médica."
- F2:243 — "Ya no dependa de metformina, linagliptina, Trayenta, insulina u otros medicamentos para mantener esos rangos, siempre por indicación médica."
- F2:257 — "“Si tus lecturas se mantienen en rango, vale la pena revisarlo con tu médico para valorar si tus medicamentos siguen siendo necesarios.”"
- **V1:23** — "Quedar con 10% o menos de la dosis inicial"
- **V1:11** — "AIDA nunca sugiere iniciar, suspender, aumentar ni reducir medicamentos."
- Diferencia: F2 apunta a quedar sin medicamentos y nombra fármacos. V1 fija como meta 10% o menos de la dosis inicial. El mensaje de F2:257 se acerca a sugerir suspenderlos.

### C10. Rango para dar por tolerada una porción en Fase 2
- F2:194 — "Si la glucosa queda en 100 a 140 mg/dL, esa cantidad puede considerarse tolerada."
- F2:439 — "Si la glucosa postcomida queda entre 100 y 140 mg/dL:" (también F2:1297)
- **V1:156** — "Si queda en 140 mg/dL o menos, esa cantidad se considera tolerada."
- Diferencia: F2 pone un mínimo de 100. En V1, cualquier valor de 140 o menos cuenta como tolerado; los valores menores de 70 los maneja la regla de hipoglucemia.

### C11. Qué hacer si una porción no se tolera
- F2:211 — "“Esa dosis de carbohidrato todavía parece alta para tu cuerpo. Esta semana quédate con una porción menor y la próxima semana volvemos a validar.”"
- F2:445–447 — "reducir porción" / "no aumentar esa semana" / "volver a validar la próxima semana" (también F2:1227 y F2:1293)
- **V1:156** — "Si queda arriba de 140 mg/dL, se marca como no tolerada en esa cantidad y AIDA sugiere probar una porción menor otro día (por ejemplo, media tortilla)."
- Diferencia: F2 habla de "esta semana" y "la próxima semana"; V1 dice "otro día". La parte de volver a probar la porción mayor está en la decisión N6.

### C12. Medición "antes del desayuno"
- F1:946 — "Glucosa antes del desayuno si aplica"
- **V1:57** — "**Los 6 momentos de Fase 1:** ayuno, 2 horas después del desayuno, antes de comer, 2 horas después de comer, antes de cenar y 2 horas después de cenar."
- **V1:59** — "Los momentos de medición son los mismos en todas las fases."
- Diferencia: F1 agrega un séptimo momento. En V1 el ayuno al despertar ya es la medición antes del desayuno.

---

## 2. Complementos compatibles (útiles para el catálogo de alimentos)

### K1. Distribución del plato
- D:76–82 y F1:101–107 — "75%" / "Proteínas y grasas saludables." / "25%" / "Carbohidratos de baja carga glucémica."
- F2:112–122 — "40%" / "Grasas saludables." / "25%" / "Proteínas de calidad." / "35%" / "Carbohidratos saludables."
- Coincide con **V1:153–154**.

### K2. Orden de construcción del plato
- D:558–564 — "Primero seleccionar una proteína." … "Nunca comenzar construyendo el plato desde el carbohidrato."
- F1:743–747 — "Elegir una proteína." / "Agregar una grasa saludable." / "Completar con vegetales sin almidón ricos en fibra." / "Agregar leguminosas solo si aplica."
- F2:954–958 — "Definir proteína de calidad." … "Definir porción de carbohidrato."
- Coincide con **V1:152**. Los pasos de F2 sobre la caminata (F2:959) están en N5.

### K3. Las leguminosas cuentan dentro de los carbohidratos del plato
- D:167 — "Las leguminosas cuentan dentro del 25% del plato." (también D:355, F1:220, F1:497)
- F2:615 — "AIDA debe considerar las leguminosas dentro del porcentaje de carbohidratos saludables."
- Es compatible con **V1:153–154** y sirve como regla del catálogo.

### K4. Porción de fruta
- D:310–311 y F1:440–441 — "1 fruta entera" / "o 1 taza de fruta picada"
- Coincide con **V1:143–144**.

### K5. Fruta tropical
- D:324–328 y F1:456–460 — "mango" / "papaya" / "piña" / "plátano" / "sandía" (no recomendadas)
- F2:574 — "máximo 1 porción de fruta tropical al día"
- Coincide con **V1:146**. Melón y dátil están en N2.

### K6. Miel y jugo solo como tratamiento de hipoglucemia
- D:497 — "La miel de abeja natural puede mencionarse solo si el usuario está en contexto de hipoglucemia y se está hablando de una corrección rápida." (también D:195, F1:247, F1:340, F1:677, F1:1093)
- Coincide con **V1:118**.

### K7. AIDA no cambia medicamentos
- D:704–705 — "modificar medicamentos" / "indicar suspensión de medicamentos" (en "AIDA no debe")
- F1:71 — "AIDA no debe indicar cambios de dosis ni suspender medicamentos." (también F1:168, F2:74, F2:253, F2:1187, F2:1196)
- Coincide con **V1:11** y **V1:122–128**.

### K8. Validar carbohidratos midiendo a las 2 horas
- F2:186 — "Cuando el usuario quiera agregar un carbohidrato nuevo o aumentar cantidad, debe hacerlo de forma controlada." (también F2:435–437, F2:458, F2:960)
- Coincide con **V1:156** y **V1:167**. V1 precisa que las 2 horas se cuentan "desde el inicio de la comida" (V1:65).

### K9. Reducir mediciones con la lista de alimentos seguros
- F2:1168 — "Si el usuario ya tiene identificada una lista de alimentos que no disparan su glucosa, puede reducir el monitoreo constante y mantener medición en ayunas, más mediciones estratégicas cuando pruebe nuevos carbohidratos."
- Coincide con **V1:55**.

### K10. Las 6 mediciones de Diagnóstico y Fase 1
- D:669–674 — "Glucosa en ayunas" / "Glucosa dos horas después del desayuno" / "Glucosa antes de la comida" / "Glucosa dos horas después de la comida" / "Glucosa antes de la cena" / "Glucosa dos horas después de la cena"
- Coincide con **V1:57** y **V1:59**.

### K11. Porciones según el apetito
- D:585 — "Las porciones no son rígidas."; F1:267 — "Adaptar porciones al hambre real."
- D:589–595 — "Si después de terminar el plato el usuario continúa con hambre, es preferible aumentar:" / "proteína" / "vegetales sin almidón" / "grasa saludable"
- Es compatible con **V1:150** y **V1:155**. V1 dice "proteína y vegetales"; D agrega grasa saludable. Manda V1.

### K12. Listas de alimentos permitidos por grupo
- D:359–464, F1:501–645, F2:619–770: proteínas, lácteos, grasas saludables, vegetales sin almidón, leguminosas, frutas y bebidas.
- V1 no tiene listas de alimentos. Son la base del catálogo.

### K13. Alimentos no recomendados, cereales y verduras con almidón por fase
- D:173–193, D:199–224, D:228–246, D:250–285
- F1:224–245, F1:274–337, F1:344–366, F1:370–408
- F2:335–356, F2:360–383, F2:387–425, F2:462–492
- Ejemplo, F1:366 — "Durante esta fase, AIDA no debe sugerir cereales como fuente de carbohidrato."
- Es compatible con **V1:153–154** (carbohidratos de baja carga en Protocolo 1) y con **V1:55** (listas de seguros, que causan pico y sustitutos).

### K14. Calabacita frente a calabazas con almidón
- D:269 — "La calabacita o zucchini sí se considera compatible como vegetal bajo en almidón." (también F1:392, F1:851, D:759, F1:1057)
- Es una aclaración útil para clasificar alimentos en el catálogo.

### K15. Endulzantes sin calorías
- D:472–475, F1:653–656 — "Permitidos:" / "stevia" / "Splenda"; F2:778–781 — "Preferir:" / "stevia" / "Splenda"
- V1 no habla de endulzantes y no hay conflicto. Va al catálogo.

### K16. Café y té
- D:505 — "Se permiten bebidas cafeinadas sin azúcar."
- F1:698 y F2:849 — "2 a 3 porciones al día."
- D:529 — "Si el usuario presenta ansiedad, palpitaciones, insomnio o glucosa alterada, AIDA debe sugerir moderar cafeína." (también F1:714, F2:863)
- Va al catálogo como bebidas compatibles.

### K17. Clasificación de un alimento cuando el paciente pregunta
- D:715–728 y F1:1013–1026 — "Si el usuario pregunta si puede comer un alimento, AIDA debe clasificarlo:" (10 categorías)
- F2:1206–1213 — pasos para agregar un carbohidrato.
- Sirve para definir las categorías del catálogo.

### K18. Ejemplos de platos
- D:609–661, F1:855–935, F2:1059–1145.
- D:659 — "Estos ejemplos son únicamente una guía."
- Sirven como ejemplos para el redactor (no son reglas).

### K19. Porciones de referencia
- F1:780 — "85 a 170 gramos de carne, pollo, pescado, mariscos, tofu o tempeh" (y F1:781–784, F1:796–802; F2:1016–1020)
- F2:1050–1055 — "1 tortilla" / "1 tostada horneada" / "1/2 taza de cereal integral cocido" / "1/2 taza de leguminosas" / "1/2 taza de verdura con almidón" / "1 fruta entera"
- Son compatibles con **V1:150** ("Las cantidades del protocolo son una referencia, no una imposición."). Las porciones iniciales de F2 encajan con la porción de prueba de **V1:156**.

### K20. Tono de AIDA
- D:58–64 — "No debe imponer." / "No debe regañar." / "No debe castigar." / "No debe usar lenguaje de culpa."
- F1:87 — "AIDA debe enseñar, no castigar." (también F1:988–1007, F2:1189–1199)
- Coincide con **V1:13**. Útil para `voz-de-aida.md`.

---

## 3. No está en las reglas v1 (necesita decisión de David)

**Estado: pendientes.** David decidirá N1 a N14 antes de la etapa 3 (catálogo de alimentos). Hasta entonces, ninguno se usa.

### N1. Qué catálogo usa Diagnóstico
- D:295–302 — "Frutas permitidas:" / "fresa" / "arándano" / "frambuesa" / "zarzamora" / "manzana verde" / "toronja" (6 frutas)
- F1:418–432 — "Frutas permitidas no tropicales:" (13 frutas, entre ellas "manzana", "naranja", "pera" y "uva")
- D:345 — "1/2 taza." (leguminosas); F1:488 — "1/2 a 3/4 de taza."
- **V1:21** y **V1:59** — "Diagnóstico usa el Protocolo 1 y sigue el mismo plan de 6 mediciones al día que la Fase 1"
- Pregunta: V1 dice que Diagnóstico usa el Protocolo 1. ¿Diagnóstico usa el catálogo de F1, o el de D, que es más corto?

### N2. Melón, dátil y uvas
- D:329–331 — "melón" / "dátil" / "uvas en exceso" (no recomendadas en diagnóstico)
- F1:461–462 — "melón" / "dátil" (tropicales no recomendadas); F2:563–569 incluye "dátil" y "melón" como tropicales con límite.
- **V1:146** — "(mango, papaya, piña, plátano, sandía)"
- Pregunta: ¿melón y dátil se agregan a la lista de fruta tropical de V1? ¿Qué pasa con las uvas en Diagnóstico?

### N3. Criterios de conducta para avanzar
- F1:164 — "Presente menos antojos intensos por pan, refrescos, tortillas, cereales, azúcar o postres."
- F1:166 — "Pueda construir platos compatibles sin sentir que depende de carbohidratos rápidos para sentirse satisfecho."
- V1 (V1:32–34) solo usa cifras.
- Pregunta: ¿se ignoran, o se usan solo como mensaje y no como criterio?

### N4. Salida de Fase 2 y HbA1c
- F2:82 — "Mantener esta fase hasta que la HbA1c sea menor a 5.6%, siempre interpretada con seguimiento profesional."
- F2:247 — "Su HbA1c sea menor a 5.6%."
- F2:233 — "El usuario debe permanecer en Fase 2 hasta cumplir criterios clínicos y metabólicos." (criterios en F2:237–251)
- V1 no tiene una fase después de Fase 2 ni usa HbA1c.
- Pregunta: ¿se registra la HbA1c en la v1 (solo como dato, sin decidir con ella)? ¿Hay algo después de Fase 2?

### N5. Caminata después de comer como hábito (passeggiata)
- F2:902 — "La passeggiata es un hábito central de Fase 2."
- F2:914–924 — "Después del almuerzo:" / "5 a 10 minutos." / "Después de la comida:" / "5 a 10 minutos." / "Después de la cena:" / "10 a 15 minutos."
- F2:251 — "Mantenga movimiento después de comidas como hábito." (también F2:54, F2:278, F2:946, F2:959)
- V1 solo pide caminar cuando hay un valor alto: **V1:74** ("Sugerir caminar 10–15 minutos si es seguro") y antes de dormir **V1:65** ("sugiere un paseo de 10 minutos").
- Pregunta: ¿la caminata después de comer entra en V1 como hábito de Fase 2, con esas duraciones?

### N6. Volver a probar la porción mayor cada semana
- F2:217 — "No aumentar carbohidratos todos los días."
- F2:219–221 — "Si una porción todavía eleva glucosa, mantener la porción anterior por una semana." / "Después volver a probar."
- F2:454–456 — "Si responde bien, otro día probar 2." / "Si 2 elevan glucosa sobre 140 mg/dL, volver a 1." / "La próxima semana puede volver a probar 2."
- **V1:156** solo dice "probar una porción menor otro día".
- Pregunta: ¿cuándo se vuelve a probar la porción que no se toleró (una semana después)? ¿Hay límite de aumentos?

### N7. Azúcar en Fase 2
- F2:330 — "azúcar hasta 12 gramos al día si no interfiere con el progreso"
- F2:785–787 — "hasta 3 cucharaditas de azúcar al día" / "máximo aproximado de 12 gramos al día" / "preferentemente miel de abeja natural si se decide usar azúcar"
- F2:861 — "Si usa azúcar, debe contar dentro del máximo diario aproximado de 12 gramos."
- **V1:118** — "La miel y el jugo que se desaconsejan en los protocolos alimentarios sí son tratamiento durante una hipoglucemia."
- Pregunta: ¿se permite azúcar en Fase 2? ¿Con qué límite? ¿Se prefiere la miel, aunque V1:118 la presenta como desaconsejada fuera de la hipoglucemia?

### N8. Alcohol
- D:535 — "Durante la Fase de Diagnóstico el alcohol se considera no recomendado."
- F1:720 — "Durante Fase 1 el alcohol se considera prohibido."
- F2:882 — "1 copa al día, idealmente solo fines de semana u ocasiones especiales."
- F2:886–888 — "150 ml de vino seco" / "355 ml de cerveza" / "45 ml de licor"
- V1 no menciona el alcohol.
- Pregunta: ¿qué dice AIDA sobre el alcohol en cada fase? (También importa para el riesgo de hipoglucemia con insulina o sulfonilureas, V1:117.)

### N9. Chocolate amargo
- F1:213 — "chocolate amargo mínimo 70% cacao, sin azúcar añadida o con mínima azúcar, en porción pequeña y nunca como respuesta a hipoglucemia"
- F2:807 — "Se permite chocolate amargo con mínimo 70% cacao, en porción pequeña y si no interfiere con el progreso."
- V1 no lo menciona.
- Pregunta: ¿se permite en Fase 1 (la fase con Protocolo 1) o solo en Fase 2?

### N10. Fruta seca en Fase 2
- F2:575 — "fruta seca permitida en porción pequeña"; F2:579 — "1 a 2 cucharadas."
- D:318 y F1:449–450 — "fruta seca" / "pasas" (en "Evitar")
- **V1:144** y **V1:146** fijan el máximo de fruta, pero no hablan de fruta seca.
- Pregunta: ¿se permite fruta seca en Fase 2? ¿Cuenta dentro del máximo de 3 porciones?

### N11. Límites de cereales y verduras con almidón en Fase 2
- F2:417 — "1/2 taza de cereal cocido."; F2:421 — "Hasta 3 porciones diarias, una por comida, solo si la glucosa postcomida se mantiene en rango."
- F2:488 — "1/2 a 1 taza de verduras cocidas." (verduras con almidón)
- F2:484 — "Debe evitarse o usarse solo con mucha cautela si el usuario ya tiene excelente control y está validando glucosa." (papa blanca)
- V1 no tiene límites por grupo en Fase 2; solo valida con 140 (V1:156).
- Pregunta: ¿se adoptan estos topes, o solo cuenta la validación con el glucómetro?

### N12. Cuándo "aplican" las leguminosas (marca pendiente en `plato.json`)
- F1:492–495 — "preferentemente en comida" / "no como desayuno principal" / "no en la cena si el usuario presenta glucosa nocturna o ayuno elevado" / "no combinar con arroz, tortilla, pan, pasta, papa o cereales"
- Porción: D:345 — "1/2 taza."; F1:488 y F2:611 — "1/2 a 3/4 de taza."
- **V1:152** — "leguminosas solo si aplica" (en `plato.json`, `criterio_leguminosas` sigue en `null`)
- Pregunta: ¿F1:492–495 define cuándo aplican? ¿Qué porción va?

### N13. Datos adicionales en la hoja de control
- D:675–677 — "Alimentos consumidos" / "Antojos relevantes" / "Síntomas importantes"
- F1:952–954 — "Síntomas o antojos importantes" / "Alimentos que pudieron elevar glucosa" / "Medicamentos usados según indicación médica"
- F2:1159–1166 — "Si hizo passeggiata" / "Duración de la caminata" / "Lectura postcomida" / "Antojos" / "Energía" / "Medicamentos usados según indicación médica" / "Suplementos usados" / "Observaciones del sueño y estrés"
- V1 registra lecturas, comidas, medicamentos y ajustes (V1:55, V1:124–127), pero no antojos, energía, suplementos ni sueño.
- Pregunta: ¿cuáles de estos datos pide la v1?

### N14. Mensajes escritos en los protocolos
- F1:172 — "“Si tus lecturas siguen mejorando, vale la pena revisarlo con tu médico para valorar ajustes.”"
- F2:203 — "“Tu cuerpo parece tolerar esa porción en este momento. Puedes mantenerla y seguir observando.”"
- F2:211, F2:257, F2:1293, F2:1301 (los de F2:211 y F2:1293 chocan con C11; el de F2:257, con C9)
- **V1:125** — "con buen control, las dosis pueden ir bajando, y ese ajuste se hace siempre con su médico."
- Pregunta: ¿se usan como base para `voz-de-aida.md`? Primero habría que corregirlos para que no choquen con C9 y C11.

---

## 4. Notas sobre la calidad de los archivos (no son reglas)

1. F1:18 — el texto termina con un residuo de otra herramienta: "consolidar estabilidad glucémica. :contentReference[oaicite:0]{index=0}". Habría que quitarlo si el archivo se usa como fuente.
2. F1:475 y F1:559 — "cacahuate" está como leguminosa y también como grasa ("cacahuate natural"). Igual en F2:598 y F2:677. El catálogo debe asignarle un grupo principal.
3. F1:601 y F2:719 — "zanahoria" está entre los vegetales sin almidón; D no la incluye. Conviene revisarlo al armar el catálogo.

---

## 5. Propuesta: qué partes pueden alimentar el catálogo de alimentos

Las reglas de V1 (`config/clinica/v1/`) siguen mandando en horarios, máximos de fruta, plato, validación y metas. El catálogo solo **clasifica alimentos**; no decide cifras clínicas.

**Estructura propuesta para cada alimento**
- `nombre` y sinónimos (por ejemplo, calabacita y zucchini).
- `grupo`: proteína, lácteo, grasa saludable, vegetal sin almidón, verdura con almidón, leguminosa, fruta, fruta tropical, cereal, endulzante o bebida.
- `estado_por_protocolo`:
  - Protocolo 1 (Diagnóstico y Fase 1): `permitido`, `con_condicion` o `no_recomendado`.
  - Protocolo 2 (Fase 2): `permitido`, `con_validacion` o `no_recomendado`.
- `porcion_referencia`, opcional y siempre como referencia (V1:150).
- `notas`, por ejemplo "no confundir con calabaza de invierno" (K14).
- `fuente`: archivo y línea del protocolo de donde salió.

**Qué tomar de cada protocolo, ya sin conflicto**

| Parte | De dónde |
| --- | --- |
| Protocolo 1 | listas de F1:501–645 (K12); no recomendados, cereales y verduras con almidón de F1:224–408 (K13); aclaración de la calabacita (K14); endulzantes (K15); café y té (K16) |
| Protocolo 2 | listas de F2:619–770 (K12); "permitidos con validación" de F2:315–331, sin azúcar, alcohol ni fruta seca, que dependen de N7, N8 y N10 |
| Ambos protocolos | categorías de clasificación (K17), porciones de referencia (K19) y ejemplos de platos para el redactor (K18) |
| Sustitutos | V1:53 ya da un ejemplo ("arroz de coliflor en lugar de arroz"); se pueden armar pares a partir de K13 y de la lista de vegetales sin almidón |

**Qué no entra hasta que David decida**
- La lista propia de Diagnóstico (N1).
- Melón y dátil (N2).
- Azúcar (N7), alcohol (N8), chocolate (N9) y fruta seca (N10).
- Los topes de cereales y verduras con almidón (N11).
- El criterio de leguminosas (N12).

**Qué no se copia nunca de los protocolos**
- Horarios de fruta, máximos, metas, criterios de avance y metas de medicamentos (C1 a C10). Salen de `config/clinica/v1/`.
- Mensajes escritos en los protocolos, mientras no se revisen (N14).

**Relación con las listas del paciente (V1:49–55)**
- El catálogo es la referencia general.
- Las listas "seguros", "causan pico" y "sustitutos" son personales: salen de las lecturas de cada paciente y pueden contradecir el catálogo. Por ejemplo, un alimento "con validación" puede pasar a "seguros" en un paciente.
- Ante un caso así, manda la lectura del paciente.
