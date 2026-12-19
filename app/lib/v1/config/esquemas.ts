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

export type Fuente = z.infer<typeof esquemaFuente>;
export type IdFase = z.infer<typeof esquemaIdFase>;
export type Fase = z.infer<typeof esquemaFase>;
export type ArchivoFases = z.infer<typeof esquemaArchivoFases>;
