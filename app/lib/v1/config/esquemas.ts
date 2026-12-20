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
/** Identificador de acción que el redactor convierte en texto. */
const esquemaAccion = z.string().regex(/^[a-z0-9_]+$/, "acción: solo minúsculas, números y _");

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
    excluye_hipoglucemias: z.boolean(),
    con_menos_no_se_evalua: z.boolean(),
    solo_primero_del_dia: z.boolean(),
    fuentes: z.array(esquemaFuente).min(1),
  }),
  dos_horas: z.strictObject({
    a_favor: z
      .strictObject({ min: mgDl, max: mgDl, incluye_extremos: z.boolean() })
      .refine((r) => r.min < r.max, { message: "dos_horas.a_favor: min debe ser menor que max" }),
    pct_minimo: porcentaje,
    minimo_lecturas: z.number().int().positive(),
    con_menos_no_se_evalua: z.boolean(),
    excluye_hipoglucemias: z.boolean(),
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
  oferta: z.strictObject({
    accion: esquemaAccion,
    se_revisa: z.literal("cada_lectura_con_momento_fuera_de_evento"),
    fuentes: z.array(esquemaFuente).min(1),
  }),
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
const acciones =z.array(esquemaAccion).min(1);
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
  z.strictObject({ id: z.literal("antes_de_comida_arriba_de_meta"), acciones, fuentes }),
  z.strictObject({ id: z.literal("momento_no_indicado"), acciones, fuentes }),
]);
export const idsRespuesta = [
  "en_rango_baja",
  "dentro_de_meta",
  "ayuno_arriba_de_meta",
  "dos_horas_arriba_de_meta",
  "antes_de_comida_arriba_de_meta",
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
      acciones_debajo: acciones,
      acciones_arriba: acciones,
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
      solo_primero_del_dia: z.boolean(),
      excluye_hipoglucemias: z.boolean(),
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
    solo_primero_del_dia: z.boolean(),
    excluye_hipoglucemias: z.boolean(),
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
    ayuno_solo_primero_del_dia: z.boolean(),
    excluye_hipoglucemias: z.boolean(),
    promedio_en_mensaje: z.literal("redondeado_al_entero"),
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
      antes_de_tiempo: z.strictObject({
        cuenta_como_control: z.boolean(),
        acciones,
        mensaje_nivel_2_si_corresponde: z.boolean(),
      }),
      colacion_70_84_una_vez_por_15_15: z.boolean(),
      max_alertas_por_evento: z.literal(1),
      tramos: z.tuple([
        z.strictObject({ id: z.literal("menor_70"), menor_que: mgDl, acciones, evento: z.literal("abierto") }),
        z.strictObject({ id: z.literal("de_70_a_84"), min: mgDl, max: mgDl, acciones, evento: z.literal("abierto") }),
        z.strictObject({ id: z.literal("recuperado"), desde: mgDl, acciones, evento: z.literal("cerrar") }),
      ]),
      dos_controles_seguidos_70_84: z.strictObject({
        controles: z.number().int().min(2),
        acciones,
        fuente: esquemaFuente,
      }),
      lecturas_dentro_del_evento: z.strictObject({
        solo_respuesta_de_control: z.literal(true),
        cuentan_para_patrones: z.boolean(),
        cuentan_para_avance: z.boolean(),
        fuentes,
      }),
      fuentes,
    }),
    urgencias: z.strictObject({
      criterios: acciones,
      nada_por_la_boca_si: acciones,
      acciones_nada_por_la_boca: acciones,
      mensaje: esquemaMensajeSeguridad,
      cuenta_todos_los_15_15_del_evento: z.literal(true),
      quince_quince_para_urgencias: z.number().int().min(2),
      cierra_evento_como: z.literal("urgencias"),
      crea_alerta_si_no_existe: z.boolean(),
      detiene_avisos: z.boolean(),
      crea_alerta_sin_evento: z.boolean(),
      con_sintomas_de_glucosa_alta: z.strictObject({
        mensaje: esquemaMensajeSeguridad,
        acciones,
        abre_y_cierra_evento_como: z.literal("urgencias"),
        crea_alerta: z.boolean(),
        fuente: esquemaFuente,
      }),
      confusion_sin_lectura: z.strictObject({
        mensaje: esquemaMensajeSeguridad,
        gana_sobre_glucosa_alta: z.boolean(),
        fuente: esquemaFuente,
      }),
      senales_sin_lectura_con_glucosa_alta: z.strictObject({
        mensaje: esquemaMensajeSeguridad,
        gana_sobre_glucosa_alta: z.boolean(),
        crea_alerta: z.boolean(),
        fuente: esquemaFuente,
      }),
      lectura_menor_70_con_senales_sin_evento: z.strictObject({
        senales: acciones,
        mensaje: esquemaMensajeSeguridad,
        acciones,
        abre_y_cierra_evento_como: z.literal("urgencias"),
        crea_alerta: z.boolean(),
        fuente: esquemaFuente,
      }),
      fuentes,
    }),
    sintomas_sin_lectura: z.strictObject({
      acciones,
      si_no_puede_medirse: z.literal("aplicar_15_15"),
      urgencias_si: acciones,
      abre_evento: z.literal(true),
      con_evento_abierto: z.strictObject({
        acciones,
        si_no_puede_medirse: z.literal("repetir_15_15"),
        cuenta_como_15_15: z.literal(true),
        fuente: esquemaFuente,
      }),
      fuentes,
    }),
    seguimiento: z.strictObject({
      abre_evento: z.literal(true),
      primer_aviso_minutos: minutos,
      accion_aviso: esquemaAccion,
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
    crea_alerta: z.boolean(),
    con_senales_de_hipoglucemia: z.strictObject({
      aplica: z.literal("lectura_70_o_mas_sin_evento_abierto"),
      confusion_cuenta_como: z.string().min(1),
      nunca_mensaje_de_hipoglucemia: z.literal(true),
      nada_por_la_boca_como_hipoglucemia: z.boolean(),
      fuente: esquemaFuente,
    }),
    fuentes,
  }),
  se_mantiene: z.strictObject({
    mayor_que: mgDl,
    minimo_lecturas: z.number().int().min(2),
    separadas_mas_de_horas: z.number().int().positive(),
    sin_lecturas_de_240_o_menos_entre_ellas: z.boolean(),
    ventana_dias: dias,
    accion: esquemaAccion,
    fuentes,
  }),
  nunca_dosis_correctivas: z.literal(true),
  nunca_dosis_correctivas_fuente: esquemaFuente,
  referencias,
});

// ---------------------------------------------------------------------------
// fruta.json, plato.json y notificaciones.json (paso 5).

/** Hora en formato de 24 horas, "HH:MM". */
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "hora: formato HH:MM de 24 horas");
export const minutosDelDia = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const porFaseDe = <T extends z.ZodType>(e: T) => z.strictObject({ DIAGNOSTICO: e, FASE_1: e, FASE_2: e });

export const esquemaArchivoFruta = z
  .strictObject({
    version: z.literal("v1"),
    documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
    ventana: z.strictObject({
      desde: hora,
      hasta: hora,
      incluye_hasta: z.boolean(),
      horas_minimas_despues_desayuno: z.number().int().positive(),
      fuentes,
    }),
    desayunar_antes_de: hora,
    desayunar_antes_de_fuente: esquemaFuente,
    ejemplos: z.array(z.strictObject({ desayuno: hora, desde: hora, hasta: hora })).min(1),
    ejemplos_fuentes: fuentes,
    desayuno_tardio: z.strictObject({
      desde: hora,
      fruta_en_el_desayuno: z.boolean(),
      ventana_aparte: z.boolean(),
      cuenta_en_maximo_diario: z.boolean(),
      fuentes,
    }),
    porcion: z.strictObject({ opciones: textosLiterales, fuentes }),
    max_porciones_dia_por_protocolo: z.strictObject({
      "1": z.number().int().positive(),
      "2": z.number().int().positive(),
    }),
    max_porciones_fuente: esquemaFuente,
    tropical: z.strictObject({
      frutas: textosLiterales,
      por_fase: z.strictObject({
        DIAGNOSTICO: z.strictObject({ recomendada: z.literal(false) }),
        FASE_1: z.strictObject({ recomendada: z.literal(false) }),
        FASE_2: z.strictObject({
          recomendada: z.literal(true),
          max_porciones_dia: z.number().int().positive(),
          cuenta_en_maximo_diario: z.boolean(),
        }),
      }),
      fuentes,
    }),
  })
  .superRefine((f, ctx) => {
    const v = f.ventana;
    if (minutosDelDia(v.desde) >= minutosDelDia(v.hasta)) {
      ctx.addIssue({ code: "custom", path: ["ventana"], message: "ventana: desde debe ser antes que hasta" });
    }
    if (f.tropical.por_fase.FASE_2.max_porciones_dia > f.max_porciones_dia_por_protocolo["2"]) {
      ctx.addIssue({
        code: "custom",
        path: ["tropical"],
        message: "la fruta tropical de Fase 2 no puede superar el máximo diario del Protocolo 2",
      });
    }
  });

const componentePlato = z.strictObject({ componente: z.string().min(1), pct: porcentaje });
const platoSuma100 = z
  .array(componentePlato)
  .min(2)
  .refine((c) => c.reduce((s, x) => s + x.pct, 0) === 100, { message: "el plato debe sumar 100%" });

export const esquemaArchivoPlato = z.strictObject({
  version: z.literal("v1"),
  documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
  unidad: z.literal("mg/dL"),
  porciones_son_referencia: z.literal(true),
  porciones_fuente: esquemaFuente,
  construccion: z.strictObject({
    orden: z.array(esquemaAccion).min(1),
    leguminosas_solo_si_aplica: z.boolean(),
    criterio_leguminosas: esquemaAccion.nullable(),
    nunca_empezar_por: z.literal("carbohidrato"),
    fuentes,
  }),
  por_fase: porFaseDe(platoSuma100),
  por_fase_fuentes: fuentes,
  si_sigue_con_hambre: z.strictObject({
    aumentar: acciones,
    antes_que: z.literal("carbohidratos"),
    fuente: esquemaFuente,
  }),
  validacion_carbohidratos: z.strictObject({
    fases: z.array(esquemaIdFase).min(1),
    ejemplo_porcion: z.string().min(1),
    medir_a_las_horas: z.number().int().positive(),
    tolerada_hasta: mgDl,
    incluye_max: z.boolean(),
    si_no_tolerada: z.strictObject({
      marca: z.literal("no_tolerada_en_esa_cantidad"),
      sugerir: esquemaAccion,
      ejemplo: z.string().min(1),
    }),
    fuentes,
  }),
});

export const idsNotificacion = [
  "dos_horas_despues_comer",
  "medicion_ayunas",
  "noche",
  "hora_de_comer",
  "tres_horas_sin_abrir",
] as const;

const tipoNotificacion = <I extends (typeof idsNotificacion)[number], S extends z.ZodRawShape>(id: I, extra: S) =>
  z.strictObject({
    id: z.literal(id),
    nombre_en_prioridad: z.string().min(1),
    prioridad: z.number().int().positive(),
    ...extra,
    fuentes,
  });

export const esquemaArchivoNotificaciones = z
  .strictObject({
    version: z.literal("v1"),
    documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
    zona_horaria: z.literal("America/Mexico_City"),
    zona_horaria_fuente: esquemaFuente,
    paciente_puede_desactivar: z.literal(false),
    obligatorias: z.tuple([z.literal("medicion_ayunas"), z.literal("seguimiento_hipoglucemia")]),
    reglas_fuentes: fuentes,
    limite_diario: z.strictObject({
      base: z.number().int().positive(),
      ampliable_por_asesor: z.boolean(),
      no_cuentan: z.array(z.literal("seguimiento_hipoglucemia")).min(1),
      fuentes,
    }),
    tipos: z.tuple([
      tipoNotificacion("dos_horas_despues_comer", {
        horas_desde_inicio_comida: z.number().int().positive(),
        disparo_por_fase: porFaseDe(esquemaAccion),
      }),
      tipoNotificacion("medicion_ayunas", { minutos_despues_de_despertar: z.number().int().min(0) }),
      tipoNotificacion("noche", {
        horas_despues_de_despertar: z.number().int().positive(),
        recomienda_dormir_menor_que: mgDl,
        inicia_silencio: z.literal(true),
      }),
      tipoNotificacion("hora_de_comer", { hora, si_no_abrio_desde: hora }),
      tipoNotificacion("tres_horas_sin_abrir", {
        horas_sin_abrir: z.number().int().positive(),
        fuera_de_silencio: z.literal(true),
        puede_repetirse: z.boolean(),
        proposito: esquemaAccion,
      }),
    ]),
    prioridad_fuentes: fuentes,
    silencio: z.strictObject({
      desde: z.literal("noche"),
      hasta: z.literal("hora_de_despertar"),
      fuente: esquemaFuente,
    }),
    seguimiento_hipoglucemia: z.strictObject({ ver: z.literal("hipoglucemia.json#seguimiento") }),
    sin_costo_por_envio: z.boolean(),
    sin_costo_fuente: esquemaFuente,
  })
  .superRefine((n, ctx) => {
    // Prioridades 1..5, sin repetir, en el orden en que están los tipos.
    n.tipos.forEach((t, i) => {
      if (t.prioridad !== i + 1) {
        ctx.addIssue({
          code: "custom",
          path: ["tipos", i, "prioridad"],
          message: `${t.id}: se esperaba prioridad ${i + 1}`,
        });
      }
    });
    const comer = n.tipos[3];
    if (minutosDelDia(comer.si_no_abrio_desde) >= minutosDelDia(comer.hora)) {
      ctx.addIssue({
        code: "custom",
        path: ["tipos", 3],
        message: "hora_de_comer: si_no_abrio_desde debe ser antes de la hora del aviso",
      });
    }
  });

// ---------------------------------------------------------------------------
// principios.json y medicamentos.json.

export const esquemaArchivoPrincipios = z.strictObject({
  version: z.literal("v1"),
  documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
  alcance: z.strictObject({
    educativo: z.literal(true),
    no_diagnostica: z.literal(true),
    no_indica_dosis: z.literal(true),
    no_sustituye_consulta: z.literal(true),
    fuente: esquemaFuente,
  }),
  una_ficha_por_fase: z.literal(true),
  una_ficha_por_fase_fuente: esquemaFuente,
  nunca_cambia_medicamentos: z.tuple([
    z.literal("iniciar"),
    z.literal("suspender"),
    z.literal("aumentar"),
    z.literal("reducir"),
  ]),
  nunca_cambia_medicamentos_fuente: esquemaFuente,
  prioridad_respuesta: z.tuple([
    z.literal("seguridad"),
    z.literal("evento_clinico_abierto"),
    z.literal("lectura_actual"),
    z.literal("habitos"),
    z.literal("educacion"),
  ]),
  prioridad_respuesta_fuente: esquemaFuente,
  tono: acciones,
  tono_fuente: esquemaFuente,
});

export const esquemaArchivoMedicamentos = z.strictObject({
  version: z.literal("v1"),
  documento: z.literal("docs/v1/reglas-clinicas-v1.md"),
  principio_fuente: esquemaFuente,
  registro_inicial: z.strictObject({
    campos: z.tuple([z.literal("nombre"), z.literal("dosis"), z.literal("horario")]),
    fuente: esquemaFuente,
  }),
  mensaje_permitido: z.strictObject({ id: esquemaAccion, fuente: esquemaFuente }),
  hojas_de_control: z.strictObject({ accion: esquemaAccion, fuente: esquemaFuente }),
  registro_ajuste: z.strictObject({ acciones, fuente: esquemaFuente }),
  pide_cambiar_dosis: z.strictObject({
    acciones,
    mensaje: esquemaMensajeSeguridad,
    fuente: esquemaFuente,
  }),
  dudas_dosis_protocolos: z.strictObject({
    acciones,
    sin_indicar_cambios: z.literal(true),
    fuente: esquemaFuente,
  }),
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
export type ArchivoFruta = z.infer<typeof esquemaArchivoFruta>;
export type ArchivoPlato = z.infer<typeof esquemaArchivoPlato>;
export type ArchivoNotificaciones = z.infer<typeof esquemaArchivoNotificaciones>;
export type ArchivoPrincipios = z.infer<typeof esquemaArchivoPrincipios>;
export type ArchivoMedicamentos = z.infer<typeof esquemaArchivoMedicamentos>;
