import { z } from "zod";

// Esquemas de la configuración clínica de AIDA v1 (config/clinica/v1/*.json).
// Aquí solo se valida la forma y la coherencia interna. Los valores clínicos salen
// de docs/v1/reglas-clinicas-v1.md; trazabilidad.test.ts comprueba que coincidan.

/** Cita literal del documento de reglas: la sección (título "## ...") y el texto exacto. */
export const esquemaFuente = z.strictObject({
  seccion: z.string().min(1),
  cita: z.string().min(1),
});

const mgDl = z.number().int().positive();
const porcentaje = z.number().int().min(0).max(100);
const dias = z.number().int().positive();

export const idsFase = ["DIAGNOSTICO", "FASE_1", "FASE_2"] as const;
export const esquemaIdFase = z.enum(idsFase);

const esquemaMetaAyuno = z
  .strictObject({
    min: mgDl,
    max: mgDl,
    incluye_extremos: z.boolean(),
    fuente: esquemaFuente,
  })
  .refine((m) => m.min < m.max, { message: "meta_ayuno: min debe ser menor que max" });

const esquemaMeta2h = z.strictObject({
  max: mgDl,
  incluye_max: z.boolean(),
});

const esquemaMedicamentos = z.discriminatedUnion("criterio", [
  z.strictObject({
    criterio: z.literal("solo_registro"),
    fuente: esquemaFuente,
  }),
  z.strictObject({
    criterio: z.literal("reduccion_minima"),
    reduccion_minima_pct: porcentaje,
    fuente: esquemaFuente,
  }),
  z.strictObject({
    criterio: z.literal("dosis_restante_maxima"),
    dosis_restante_maxima_pct: porcentaje,
    fuente: esquemaFuente,
  }),
]);

const esquemaAvance = z.strictObject({
  hacia: esquemaIdFase,
  ventana_dias: dias,
  ventana_fuente: esquemaFuente,
  ayuno: z.strictObject({
    menor_que: mgDl,
    pct_minimo: porcentaje,
    minimo_lecturas: z.number().int().positive(),
    solo_ayuno_al_despertar: z.boolean(),
    lectura_70_79_aislada_no_impide: z.boolean(),
    fuentes: z.array(esquemaFuente).min(1),
  }),
  dos_horas: z.strictObject({
    a_favor: z
      .strictObject({ min: mgDl, max: mgDl, incluye_extremos: z.boolean() })
      .refine((r) => r.min < r.max, { message: "dos_horas.a_favor: min debe ser menor que max" }),
    pct_minimo: porcentaje,
    minimo_lecturas: z.number().int().positive(),
    con_menos_no_se_evalua: z.boolean(),
    fuentes: z.array(esquemaFuente).min(1),
  }),
  medicamentos: z.strictObject({
    reduccion_minima_pct: porcentaje,
    requiere_confirmacion_medico: z.boolean(),
    no_aplica_sin_medicamentos: z.boolean(),
    fuentes: z.array(esquemaFuente).min(1),
  }),
  activacion: z.literal("boton_paciente"),
  activacion_fuente: esquemaFuente,
});

export const esquemaFase = z
  .strictObject({
    id: esquemaIdFase,
    nombre: z.string().min(1),
    orden: z.number().int().min(0),
    duracion_dias: dias.nullable(),
    duracion_fuente: esquemaFuente.optional(),
    protocolo: z.union([z.literal(1), z.literal(2)]),
    meta_ayuno: esquemaMetaAyuno,
    meta_2h: esquemaMeta2h,
    medicamentos: esquemaMedicamentos,
    avance: esquemaAvance.nullable(),
    fuente: esquemaFuente,
  })
  .refine((f) => f.duracion_dias !== null || f.duracion_fuente !== undefined, {
    message: "duracion_dias null requiere duracion_fuente con la cita literal",
  });

export const esquemaArchivoFases = z
  .strictObject({
    version: z.literal("v1"),
    documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
    unidad: z.literal("mg/dL"),
    fases: z.array(esquemaFase).length(idsFase.length),
  })
  .superRefine((archivo, ctx) => {
    archivo.fases.forEach((fase, i) => {
      if (fase.id !== idsFase[i] || fase.orden !== i) {
        ctx.addIssue({
          code: "custom",
          path: ["fases", i],
          message: `Se esperaba ${idsFase[i]} con orden ${i}; llegó ${fase.id} con orden ${fase.orden}`,
        });
      }
      // La ruta v1 solo avanza por criterio de Fase 1 a Fase 2.
      const esperaAvance = fase.id === "FASE_1";
      if (esperaAvance !== (fase.avance !== null)) {
        ctx.addIssue({
          code: "custom",
          path: ["fases", i, "avance"],
          message: esperaAvance ? "FASE_1 debe tener bloque avance" : `${fase.id} no lleva bloque avance`,
        });
      }
      if (fase.avance && fase.avance.hacia !== "FASE_2") {
        ctx.addIssue({
          code: "custom",
          path: ["fases", i, "avance", "hacia"],
          message: "El avance de FASE_1 debe ir hacia FASE_2",
        });
      }
    });
  });

// ---------------------------------------------------------------------------
// lecturas.json: momentos de medición y respuesta a cada lectura.
// (Las lecturas menores de 70 y las altas con síntomas van en el paso 4.)

export const idsMomento = [
  "ayuno_al_despertar",
  "dos_horas_despues_desayuno",
  "antes_de_comer",
  "dos_horas_despues_comida",
  "antes_de_cenar",
  "dos_horas_despues_cena",
  "antes_de_dormir",
] as const;
export const esquemaIdMomento = z.enum(idsMomento);

export const gruposPatrones = ["ayuno_al_despertar", "dos_horas"] as const;
const esquemaGrupoPatrones = z.enum(gruposPatrones);

/** Identificador de acción para el motor (el texto al paciente lo redacta el redactor). */
const esquemaAccion = z.string().regex(/^[a-z0-9_]+$/, "acción: solo minúsculas, números y _");
const acciones = z.array(esquemaAccion).min(1);
const fuentes = z.array(esquemaFuente).min(1);

const rangoMgDl = z
  .strictObject({ min: mgDl, max: mgDl, incluye_extremos: z.boolean() })
  .refine((r) => r.min < r.max, { message: "rango: min debe ser menor que max" });

const minutos = z.number().int().positive();

const esquemaMomento = z.strictObject({
  id: esquemaIdMomento,
  interpreta_con: z.enum(["meta_ayuno", "meta_2h"]).nullable(),
  cuenta_para_avance: z.boolean(),
  grupo_patrones: esquemaGrupoPatrones.nullable(),
});

const esquemaRespuesta = z.discriminatedUnion("id", [
  z
    .strictObject({
      id: z.literal("en_rango_baja"),
      min: mgDl,
      max: mgDl,
      incluye_extremos: z.boolean(),
      cuenta_en_rango_para_avance: z.boolean(),
      acciones_si_toma_medicamentos: acciones,
      acciones_por_fase: z.strictObject({ DIAGNOSTICO: acciones, FASE_1: acciones, FASE_2: acciones }),
      fuentes,
    })
    .refine((r) => r.min < r.max, { message: "en_rango_baja: min debe ser menor que max" }),
  z.strictObject({ id: z.literal("dentro_de_meta"), acciones, fuentes }),
  z.strictObject({ id: z.literal("ayuno_arriba_de_meta"), acciones, fuentes }),
  z.strictObject({
    id: z.literal("dos_horas_arriba_de_meta"),
    caminata_minutos: z
      .strictObject({ min: minutos, max: minutos })
      .refine((r) => r.min < r.max, { message: "caminata_minutos: min debe ser menor que max" }),
    acciones,
    fuentes,
  }),
  z.strictObject({ id: z.literal("momento_no_indicado"), acciones, fuentes }),
]);
export const idsRespuesta = [
  "en_rango_baja",
  "dentro_de_meta",
  "ayuno_arriba_de_meta",
  "dos_horas_arriba_de_meta",
  "momento_no_indicado",
] as const;

export const esquemaArchivoLecturas = z
  .strictObject({
    version: z.literal("v1"),
    documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
    unidad: z.literal("mg/dL"),
    momentos: z.array(esquemaMomento).length(idsMomento.length),
    momentos_fuentes: fuentes,
    dos_horas_desde: z.literal("inicio_de_la_comida"),
    dos_horas_fuente: esquemaFuente,
    plan_diario: z.strictObject({
      fases: z.array(esquemaIdFase).min(1),
      momentos: z.array(esquemaIdMomento).min(1),
      fuentes,
    }),
    antes_de_dormir: z.strictObject({
      dormir_menor_que: mgDl,
      caminata_minutos: minutos,
      fuentes,
    }),
    respuestas: z.array(esquemaRespuesta).length(idsRespuesta.length),
  })
  .superRefine((archivo, ctx) => {
    const ids = archivo.momentos.map((m) => m.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["momentos"], message: "Hay momentos repetidos" });
    }
    archivo.momentos.forEach((m, i) => {
      // Sin rango no hay grupo de patrones ni avance (antes de dormir).
      if (m.interpreta_con === null && (m.cuenta_para_avance || m.grupo_patrones !== null)) {
        ctx.addIssue({
          code: "custom",
          path: ["momentos", i],
          message: `${m.id}: sin rango no puede contar para avance ni para patrones`,
        });
      }
      // El grupo de patrones debe ser coherente con la meta que lo interpreta.
      const grupoEsperado = m.interpreta_con === "meta_2h" ? "dos_horas" : "ayuno_al_despertar";
      if (m.grupo_patrones !== null && m.grupo_patrones !== grupoEsperado) {
        ctx.addIssue({
          code: "custom",
          path: ["momentos", i, "grupo_patrones"],
          message: `${m.id}: grupo ${m.grupo_patrones} no corresponde a ${m.interpreta_con}`,
        });
      }
    });
    const planRepetido = new Set(archivo.plan_diario.momentos).size !== archivo.plan_diario.momentos.length;
    if (planRepetido || archivo.plan_diario.momentos.includes("antes_de_dormir")) {
      ctx.addIssue({
        code: "custom",
        path: ["plan_diario", "momentos"],
        message: "plan_diario: momentos repetidos o con 'antes_de_dormir' (no se interpreta con rangos)",
      });
    }
    const idsResp = archivo.respuestas.map((r) => r.id);
    for (const id of idsRespuesta) {
      if (!idsResp.includes(id)) {
        ctx.addIssue({ code: "custom", path: ["respuestas"], message: `Falta la respuesta ${id}` });
      }
    }
  });

// ---------------------------------------------------------------------------
// patrones.json: lecturas bajas frecuentes, caída brusca, tendencia y comparación semanal.

export const esquemaArchivoPatrones = z.strictObject({
  version: z.literal("v1"),
  documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
  unidad: z.literal("mg/dL"),
  lecturas_bajas_frecuentes: z
    .strictObject({
      min: mgDl,
      max: mgDl,
      incluye_extremos: z.boolean(),
      minimo_lecturas: z.number().int().positive(),
      ventana_dias: dias,
      grupo: z.literal("ayuno_al_despertar"),
      sin_medicamentos: z.strictObject({
        DIAGNOSTICO: z.strictObject({ accion: esquemaAccion }),
        FASE_1: z.strictObject({
          accion: z.literal("ofrecer_fase_2"),
          exige_criterio_ayuno_avance: z.boolean(),
          exige_criterio_2h: z.boolean(),
        }),
        FASE_2: z.strictObject({ accion: esquemaAccion }),
      }),
      con_medicamentos: z.strictObject({ en_cualquier_fase: z.boolean(), acciones }),
      fuentes,
    })
    .refine((r) => r.min < r.max, { message: "lecturas_bajas_frecuentes: min debe ser menor que max" }),
  caida_brusca: z.strictObject({
    promedio_previo_minimo: mgDl,
    promedio_ventana_dias: dias,
    promedio_minimo_lecturas: z.number().int().positive(),
    lectura: rangoMgDl,
    solo_con_medicamentos: z.boolean(),
    grupo: z.literal("ayuno_al_despertar"),
    acciones,
    fuentes,
  }),
  tendencia: z.strictObject({
    ventana_dias: dias,
    minimo_lecturas: z.number().int().positive(),
    solo_si_arriba_de_meta: z.boolean(),
    grupos: z.array(esquemaGrupoPatrones).min(1),
    mejora: z.literal("menor_que_promedio"),
    acciones_si_mejora: acciones,
    fuentes,
  }),
  comparacion_semanal: z.strictObject({ dias, fuente: esquemaFuente }),
});

// ---------------------------------------------------------------------------
// hipoglucemia.json y glucosa-alta.json: reglas de seguridad.
// Los textos al paciente son variantes fijas aprobadas por David (voz-de-aida.md);
// aquí solo va el identificador del mensaje ("seguridad_...").

const esquemaMensajeSeguridad = z.string().regex(/^seguridad_[a-z0-9_]+$/, "mensaje: debe empezar con seguridad_");
const referencias = z.array(z.url()).min(1);
const textosLiterales = z.array(z.string().min(1)).min(1);

export const esquemaArchivoHipoglucemia = z
  .strictObject({
    version: z.literal("v1"),
    documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
    unidad: z.literal("mg/dL"),
    inicio: z.strictObject({ menor_que: mgDl, sintomas_leves: textosLiterales, fuentes }),
    niveles: z.tuple([
      z.strictObject({
        id: z.literal("nivel_1"),
        min: mgDl,
        max: mgDl,
        incluye_extremos: z.literal(true),
        mensaje: esquemaMensajeSeguridad,
        fuentes,
      }),
      z.strictObject({
        id: z.literal("nivel_2"),
        menor_que: mgDl,
        mensaje_mas_firme: z.literal(true),
        mensaje: esquemaMensajeSeguridad,
        fuentes,
      }),
    ]),
    regla_15_15: z.strictObject({
      carbohidrato_g: z.number().int().positive(),
      opciones: textosLiterales,
      esperar_minutos: minutos,
      fuentes,
    }),
    control: z.strictObject({
      a_los_minutos: minutos,
      recuperado_desde: mgDl,
      tramos: z.tuple([
        z.strictObject({ id: z.literal("menor_70"), menor_que: mgDl, acciones, evento: z.literal("abierto") }),
        z.strictObject({ id: z.literal("de_70_a_84"), min: mgDl, max: mgDl, acciones, evento: z.literal("abierto") }),
        z.strictObject({ id: z.literal("recuperado"), desde: mgDl, acciones, evento: z.literal("cerrar") }),
      ]),
      dos_controles_seguidos_70_84: z.strictObject({ acciones }),
      fuentes,
    }),
    urgencias: z.strictObject({
      criterios: acciones,
      nada_por_la_boca_si: acciones,
      mensaje: esquemaMensajeSeguridad,
      cuenta_todos_los_15_15_del_evento: z.literal(true),
      fuentes,
    }),
    sintomas_sin_lectura: z.strictObject({
      acciones,
      si_no_puede_medirse: z.literal("aplicar_15_15"),
      urgencias_si: acciones,
      abre_evento: z.literal(true),
      fuentes,
    }),
    seguimiento: z.strictObject({
      abre_evento: z.literal(true),
      primer_aviso_minutos: minutos,
      repetir_cada_minutos: minutos,
      incluso_en_silencio: z.boolean(),
      cuenta_en_limite_diario: z.boolean(),
      sin_respuesta: z
        .strictObject({
          avisos_para_alerta: z.number().int().positive(),
          minutos_para_alerta: minutos,
          avisos_continuan: z.boolean(),
          cerrar_evento_a_los_minutos: minutos,
          estado_cierre: z.literal("sin_respuesta"),
          alerta_queda_abierta: z.boolean(),
        })
        .refine((s) => s.minutos_para_alerta < s.cerrar_evento_a_los_minutos, {
          message: "sin_respuesta: la alerta debe crearse antes de cerrar el evento",
        }),
      fuentes,
    }),
    riesgo_mayor: z.strictObject({
      medicamentos: textosLiterales,
      pregunta_en_registro: z.boolean(),
      refuerza_vigilancia_al_reducir_carbohidratos: z.boolean(),
      accion_de_refuerzo: esquemaAccion.nullable(),
      fuentes,
    }),
    miel_y_jugo_son_tratamiento: z.literal(true),
    miel_y_jugo_fuente: esquemaFuente,
    referencias,
  })
  .superRefine((h, ctx) => {
    // Umbrales encadenados, sin huecos ni encimes:
    // nivel 2 (< nivel_1.min) | nivel 1 (min–max) | inicio (< menor_que) | 70–84 | recuperado.
    const [n1, n2] = h.niveles;
    const [bajo, medio, recuperado] = h.control.tramos;
    const reglas: Array<[boolean, string]> = [
      [n1.min < n1.max, "nivel_1: min debe ser menor que max"],
      [n2.menor_que === n1.min, "nivel_2.menor_que debe ser igual a nivel_1.min"],
      [n1.max + 1 === h.inicio.menor_que, "nivel_1.max + 1 debe ser igual a inicio.menor_que"],
      [bajo.menor_que === h.inicio.menor_que, "control menor_70 debe usar el umbral de inicio"],
      [medio.min === h.inicio.menor_que, "control de_70_a_84.min debe ser el umbral de inicio"],
      [medio.max + 1 === h.control.recuperado_desde, "control de_70_a_84.max + 1 debe ser recuperado_desde"],
      [recuperado.desde === h.control.recuperado_desde, "control recuperado.desde debe ser recuperado_desde"],
      [h.control.recuperado_desde > h.inicio.menor_que, "recuperado_desde debe ser mayor que el umbral de inicio"],
    ];
    for (const [ok, message] of reglas) {
      if (!ok) ctx.addIssue({ code: "custom", path: [], message });
    }
  });

export const esquemaArchivoGlucosaAlta = z.strictObject({
  version: z.literal("v1"),
  documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
  unidad: z.literal("mg/dL"),
  principio_fuente: esquemaFuente,
  valor_alto: z.strictObject({
    definicion: z.literal("arriba_de_meta_de_fase_para_el_momento"),
    antes_de_dormir_desde: mgDl,
    fuentes,
  }),
  sin_sintomas: z.strictObject({
    tono: z.literal("calma"),
    acciones,
    caminata_minutos: z
      .strictObject({ min: minutos, max: minutos })
      .refine((r) => r.min < r.max, { message: "caminata_minutos: min debe ser menor que max" }),
    manda_tabla_por_momento: z.literal(true),
    solo_agrega_a_tabla: acciones,
    fuentes,
  }),
  sintomas_alarma: z.strictObject({
    sintomas: textosLiterales,
    accion: z.literal("urgencias"),
    aplica_sin_lectura: z.boolean(),
    aplica_con_lectura_normal: z.boolean(),
    mensaje: esquemaMensajeSeguridad,
    fuentes,
  }),
  se_mantiene: z.strictObject({
    mayor_que: mgDl,
    minimo_lecturas: z.number().int().min(2),
    separadas_mas_de_horas: z.number().int().positive(),
    sin_lecturas_de_240_o_menos_entre_ellas: z.boolean(),
    accion: esquemaAccion,
    fuentes,
  }),
  nunca_dosis_correctivas: z.literal(true),
  nunca_dosis_correctivas_fuente: esquemaFuente,
  referencias,
});

export type Fuente = z.infer<typeof esquemaFuente>;
export type IdFase = z.infer<typeof esquemaIdFase>;
export type Fase = z.infer<typeof esquemaFase>;
export type ArchivoFases = z.infer<typeof esquemaArchivoFases>;
export type IdMomento = z.infer<typeof esquemaIdMomento>;
export type ArchivoLecturas = z.infer<typeof esquemaArchivoLecturas>;
export type ArchivoPatrones = z.infer<typeof esquemaArchivoPatrones>;
export type ArchivoHipoglucemia = z.infer<typeof esquemaArchivoHipoglucemia>;
export type ArchivoGlucosaAlta = z.infer<typeof esquemaArchivoGlucosaAlta>;
