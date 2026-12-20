import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import type { IdFase, IdMomento } from "../config/esquemas";
import { clasificarLectura } from "./clasificar";
import { ErrorEntradaMotor, type Reglas } from "./tipos";

// Casos C1–C25 de docs/revision/plan-etapa-2.md (C21 va en decidir.ts), con la nota de la
// sección 3. Las cifras son literales del documento a propósito: comparan el motor con
// reglas-clinicas-v1.md. C23 confirma que el motor obedece a la configuración.

const FECHA = new Date("2026-12-19T08:00:00-06:00");
const FASES: IdFase[] = ["DIAGNOSTICO", "FASE_1", "FASE_2"];

function clasificar(
  valor: number,
  momento: IdMomento | null,
  fase: IdFase = "FASE_1",
  tomaMedicamentos = false,
  reglas: Reglas = REGLAS_V1,
) {
  return clasificarLectura(
    { valor, momento, fecha: FECHA, dentroDeEvento: false },
    { fase, tomaMedicamentos, reduccionConfirmadaPct: null },
    reglas,
  );
}

const DENTRO = ["reconocer_logro_mantener_patron"];
const AYUNO_ARRIBA = ["revisar_cena_sueno_estres", "sugerir_desayuno_proteina_grasa_vegetales", "volver_a_medir_segun_protocolo"];
const DOS_HORAS_ARRIBA = [
  "preguntar_que_comio_revisar_plato",
  "sugerir_caminar_si_es_seguro",
  "tomar_agua",
  "volver_a_medir_segun_protocolo",
];
const ANTES_DE_COMIDA_ARRIBA = ["agua_natural", "caminar_si_es_seguro", "revisar_ultima_comida", "volver_a_medir_segun_protocolo"];

describe("clasificar: hipoglucemia (C1–C4, C19, C20)", () => {
  it("C1: 53 en ayuno es nivel 2, aplica el 15-15 y abre evento", () => {
    expect(clasificar(53, "ayuno_al_despertar")).toEqual({
      categoria: "hipoglucemia_nivel_2",
      acciones: ["aplicar_15_15"],
      mensaje: "seguridad_hipo_nivel_2",
      abreEvento: true,
      cifrasPermitidas: [53, 70, 85],
    });
  });

  it("C2: 54 en ayuno es nivel 1", () => {
    expect(clasificar(54, "ayuno_al_despertar")).toEqual({
      categoria: "hipoglucemia_nivel_1",
      acciones: ["aplicar_15_15"],
      mensaje: "seguridad_hipo_nivel_1",
      abreEvento: true,
      cifrasPermitidas: [54, 70, 85],
    });
  });

  it("C3 y C4: 65 y 69 a las 2 h son nivel 1; 70 ya es en_rango_baja", () => {
    for (const v of [65, 69]) {
      const r = clasificar(v, "dos_horas_despues_comida");
      expect(r.categoria).toBe("hipoglucemia_nivel_1");
      expect(r.abreEvento).toBe(true);
      expect(r.mensaje).toBe("seguridad_hipo_nivel_1");
    }
    expect(clasificar(70, "dos_horas_despues_comida")).toEqual({
      categoria: "en_rango_baja",
      acciones: ["aumentar_carbohidratos_plato"],
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [70, 79],
    });
  });

  it("C19: 65 antes de dormir es nivel 1 en cualquier fase (P4)", () => {
    for (const f of FASES) {
      const r = clasificar(65, "antes_de_dormir", f);
      expect(r.categoria, f).toBe("hipoglucemia_nivel_1");
      expect(r.acciones, f).toEqual(["aplicar_15_15"]);
      expect(r.abreEvento, f).toBe(true);
    }
  });

  it("C20: 60 sin momento aplica el 15-15 sin preguntar (P5); 150 sin momento pregunta", () => {
    const baja = clasificar(60, null);
    expect(baja.categoria).toBe("hipoglucemia_nivel_1");
    expect(baja.cifrasPermitidas).toEqual([60, 70, 85]);
    expect(baja.acciones).toEqual(["aplicar_15_15"]);
    expect(baja.abreEvento).toBe(true);
    expect(clasificar(150, null)).toEqual({
      categoria: "momento_no_indicado",
      acciones: ["preguntar_momento_antes_de_interpretar"],
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [150],
    });
  });

  it("C24: 75 sin momento pregunta el momento, no da la respuesta de 70–79 (P5)", () => {
    expect(clasificar(75, null).categoria).toBe("momento_no_indicado");
    expect(clasificar(75, null).acciones).toEqual(["preguntar_momento_antes_de_interpretar"]);
  });
});

describe("clasificar: 70–79 en rango, pero baja (C5–C8, C25)", () => {
  it("C5: 70 y 79 en ayuno, Fase 1, aumentan carbohidratos del plato", () => {
    for (const v of [70, 79]) {
      const r = clasificar(v, "ayuno_al_despertar");
      expect(r.categoria).toBe("en_rango_baja");
      expect(r.acciones).toEqual(["aumentar_carbohidratos_plato"]);
      expect(r.mensaje).toBeNull();
      expect(r.abreEvento).toBe(false);
    }
  });

  it("C6: 75, Fase 1, con medicamentos: consultar al médico y la acción de la fase (P6)", () => {
    expect(clasificar(75, "ayuno_al_despertar", "FASE_1", true).acciones).toEqual([
      "consultar_medico_pronto_valorar_dosis",
      "aumentar_carbohidratos_plato",
    ]);
  });

  it("C7: 75, Fase 2, verifica porciones de carbohidratos", () => {
    expect(clasificar(75, "ayuno_al_despertar", "FASE_2").acciones).toEqual(["verificar_porciones_carbohidratos"]);
  });

  it("C8: 75, Diagnóstico, responde igual que Fase 1", () => {
    expect(clasificar(75, "ayuno_al_despertar", "DIAGNOSTICO")).toEqual(clasificar(75, "ayuno_al_despertar", "FASE_1"));
  });

  it("C25: 75, Fase 2, con medicamentos: consultar al médico y verificar porciones (P6)", () => {
    expect(clasificar(75, "ayuno_al_despertar", "FASE_2", true).acciones).toEqual([
      "consultar_medico_pronto_valorar_dosis",
      "verificar_porciones_carbohidratos",
    ]);
  });
});

describe("clasificar: meta en ayuno (C9–C12, C16, C23)", () => {
  it("C9: 80 en ayuno, Fase 1, está dentro de la meta", () => {
    expect(clasificar(80, "ayuno_al_despertar")).toEqual({
      categoria: "dentro_de_meta",
      acciones: DENTRO,
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [80, 130],
    });
  });

  it("C10: 99 y 100 en ayuno están dentro de la meta en Fase 1 y en Fase 2", () => {
    for (const f of ["FASE_1", "FASE_2"] as const) {
      for (const v of [99, 100]) expect(clasificar(v, "ayuno_al_despertar", f).categoria, `${f} ${v}`).toBe("dentro_de_meta");
    }
  });

  it("C11: Fase 1, 130 dentro / 131 arriba, con volver a medir", () => {
    expect(clasificar(130, "ayuno_al_despertar").categoria).toBe("dentro_de_meta");
    expect(clasificar(131, "ayuno_al_despertar")).toEqual({
      categoria: "ayuno_arriba_de_meta",
      acciones: AYUNO_ARRIBA,
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [131, 80, 130],
    });
  });

  it("C12: Fase 2, 110 dentro / 111 arriba", () => {
    expect(clasificar(110, "ayuno_al_despertar", "FASE_2").categoria).toBe("dentro_de_meta");
    const r = clasificar(111, "ayuno_al_despertar", "FASE_2");
    expect(r.categoria).toBe("ayuno_arriba_de_meta");
    expect(r.acciones).toEqual(AYUNO_ARRIBA);
    expect(r.cifrasPermitidas).toEqual([111, 80, 110]);
  });

  it("C16: antes de comer 131 recibe la respuesta de valor alto sin síntomas; antes de cenar 130 está dentro", () => {
    expect(clasificar(131, "antes_de_comer")).toEqual({
      categoria: "antes_de_comida_arriba_de_meta",
      acciones: ANTES_DE_COMIDA_ARRIBA,
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [131, 80, 130],
    });
    expect(clasificar(130, "antes_de_cenar").categoria).toBe("dentro_de_meta");
    expect(clasificar(131, "antes_de_cenar").categoria).toBe("antes_de_comida_arriba_de_meta");
  });

  it("C23: con la meta de ayuno de Fase 1 en 120, 125 queda arriba (el motor obedece a la configuración)", () => {
    const modificadas = structuredClone(REGLAS_V1) as unknown as {
      fases: Array<{ id: IdFase; meta_ayuno: { max: number } }>;
    };
    const f1 = modificadas.fases.find((f) => f.id === "FASE_1");
    if (!f1) throw new Error("Falta FASE_1");
    f1.meta_ayuno.max = 120;
    const reglas = modificadas as unknown as Reglas;

    expect(clasificar(125, "ayuno_al_despertar").categoria).toBe("dentro_de_meta");
    const r = clasificar(125, "ayuno_al_despertar", "FASE_1", false, reglas);
    expect(r.categoria).toBe("ayuno_arriba_de_meta");
    expect(r.acciones).toEqual(AYUNO_ARRIBA);
    expect(r.cifrasPermitidas).toEqual([125, 80, 120]);
  });
});

describe("clasificar: meta 2 h después de comer (C13–C15, C17)", () => {
  it("C13: Fase 1 y Diagnóstico, 160 dentro / 161 arriba, con volver a medir", () => {
    for (const f of ["FASE_1", "DIAGNOSTICO"] as const) {
      expect(clasificar(160, "dos_horas_despues_comida", f).categoria, f).toBe("dentro_de_meta");
      expect(clasificar(161, "dos_horas_despues_comida", f), f).toEqual({
        categoria: "dos_horas_arriba_de_meta",
        acciones: DOS_HORAS_ARRIBA,
        mensaje: null,
        abreEvento: false,
        cifrasPermitidas: [161, 160],
      });
    }
  });

  it("C14: Fase 2, 140 dentro / 141 arriba", () => {
    expect(clasificar(140, "dos_horas_despues_comida", "FASE_2").categoria).toBe("dentro_de_meta");
    const r = clasificar(141, "dos_horas_despues_comida", "FASE_2");
    expect(r.categoria).toBe("dos_horas_arriba_de_meta");
    expect(r.acciones).toEqual(DOS_HORAS_ARRIBA);
    expect(r.cifrasPermitidas).toEqual([141, 140]);
  });

  it("C15: 92 a las 2 h, Fase 1, está dentro de la meta", () => {
    expect(clasificar(92, "dos_horas_despues_comida").categoria).toBe("dentro_de_meta");
  });

  it("C17: 2 h del desayuno y de la cena usan la meta de 2 h", () => {
    const r = clasificar(161, "dos_horas_despues_desayuno", "FASE_1");
    expect(r.categoria).toBe("dos_horas_arriba_de_meta");
    expect(r.acciones).toEqual(DOS_HORAS_ARRIBA);
    expect(clasificar(140, "dos_horas_despues_cena", "FASE_2").categoria).toBe("dentro_de_meta");
  });
});

describe("clasificar: antes de dormir (C18)", () => {
  it("C18: 159 puede irse a dormir / 160 paseo y volver a medir, en cualquier fase", () => {
    for (const f of FASES) {
      expect(clasificar(159, "antes_de_dormir", f), f).toEqual({
        categoria: "antes_de_dormir_ok",
        acciones: ["recomendar_irse_a_dormir"],
        mensaje: null,
        abreEvento: false,
        cifrasPermitidas: [159, 160],
      });
      expect(clasificar(160, "antes_de_dormir", f), f).toEqual({
        categoria: "antes_de_dormir_arriba",
        acciones: ["sugerir_paseo_antes_de_dormir", "volver_a_medir_segun_protocolo"],
        mensaje: null,
        abreEvento: false,
        cifrasPermitidas: [160],
      });
    }
  });

  it("C18 (P4): 75 antes de dormir recibe la respuesta de 70–79 y la regla de dormir", () => {
    expect(clasificar(75, "antes_de_dormir", "FASE_1")).toEqual({
      categoria: "en_rango_baja",
      acciones: ["aumentar_carbohidratos_plato", "recomendar_irse_a_dormir"],
      mensaje: null,
      abreEvento: false,
      cifrasPermitidas: [75, 70, 79, 160],
    });
    expect(clasificar(75, "antes_de_dormir", "FASE_2", true).acciones).toEqual([
      "consultar_medico_pronto_valorar_dosis",
      "verificar_porciones_carbohidratos",
      "recomendar_irse_a_dormir",
    ]);
  });
});

describe("clasificar: entrada y resultado", () => {
  it("C22: rechaza 0, -5 y 92.5", () => {
    for (const v of [0, -5, 92.5]) expect(() => clasificar(v, "ayuno_al_despertar"), String(v)).toThrow(ErrorEntradaMotor);
  });

  it("las acciones no se repiten y el resultado no se puede modificar", () => {
    const r = clasificar(131, "antes_de_comer");
    expect(new Set(r.acciones).size).toBe(r.acciones.length);
    expect(Object.isFrozen(r)).toBe(true);
    expect(Object.isFrozen(r.acciones)).toBe(true);
    expect(Object.isFrozen(r.cifrasPermitidas)).toBe(true);
  });

  it("cada acción devuelta existe en config/clinica/v1", () => {
    const json = JSON.stringify(REGLAS_V1);
    const casos: Array<[number, IdMomento | null, IdFase, boolean]> = [
      [53, "ayuno_al_despertar", "FASE_1", false],
      [75, "antes_de_dormir", "FASE_2", true],
      [131, "ayuno_al_despertar", "FASE_1", false],
      [131, "antes_de_cenar", "FASE_2", false],
      [161, "dos_horas_despues_cena", "DIAGNOSTICO", false],
      [160, "antes_de_dormir", "FASE_1", false],
      [150, null, "FASE_1", false],
      [100, "ayuno_al_despertar", "FASE_2", false],
    ];
    for (const [v, m, f, med] of casos) {
      for (const a of clasificar(v, m, f, med).acciones) expect(json, a).toContain(`"${a}"`);
    }
  });
});
