import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import type { IdFase, IdMomento } from "../config/esquemas";
import { evaluarAvance } from "./avance";
import type { Lectura, Paciente, Reglas } from "./tipos";

// Casos A1–A15 de docs/revision/plan-etapa-2.md, con la nota de la sección 3
// (P1, P2 cambiada, P3, un ayuno por día y ayuno no evaluado con menos de 10).
// Las cifras son literales del documento a propósito.

// "Ahora": 19-dic-2026, 20:00 en hora de México (UTC−6).
const AHORA = new Date("2026-12-19T20:00:00-06:00");

/** Fecha "AAAA-MM-DD" de hace `n` días de calendario (n = 0 es hoy). */
const diaHace = (n: number) => new Date(Date.UTC(2026, 11, 19 - n)).toISOString().slice(0, 10);
const en = (n: number, hora: string) => new Date(`${diaHace(n)}T${hora}:00-06:00`);

const lectura = (valor: number, momento: IdMomento | null, fecha: Date, dentroDeEvento = false): Lectura => ({
  valor,
  momento,
  fecha,
  dentroDeEvento,
});

/** Un ayuno al despertar por día, empezando hoy y hacia atrás. */
const ayunos = (valores: number[]) => valores.map((v, i) => lectura(v, "ayuno_al_despertar", en(i, "07:00")));

const MOMENTOS_2H: IdMomento[] = ["dos_horas_despues_desayuno", "dos_horas_despues_comida", "dos_horas_despues_cena"];
const HORAS_2H = ["10:00", "16:00", "22:00"];
/** Mediciones de 2 h: hasta 3 por día (desayuno, comida y cena), empezando hoy y hacia atrás. */
const dosHoras = (valores: number[]) =>
  valores.map((v, i) => {
    const dia = Math.floor(i / 3);
    // Hoy solo hay lecturas hasta las 20:00: la de la cena de hoy pasa a la mañana.
    const hora = dia === 0 && i % 3 === 2 ? "08:00" : HORAS_2H[i % 3];
    return lectura(v, MOMENTOS_2H[i % 3], en(dia, hora));
  });

const repetir = (valor: number, n: number) => Array<number>(n).fill(valor);
const BUENAS_2H = dosHoras(repetir(120, 10));
const BUENOS_AYUNOS = ayunos(repetir(90, 10));

const paciente = (fase: IdFase = "FASE_1", tomaMedicamentos = false, reduccionConfirmadaPct: number | null = null): Paciente => ({
  fase,
  tomaMedicamentos,
  reduccionConfirmadaPct,
});

function avance(lecturas: Lectura[], p: Paciente = paciente(), reglas: Reglas = REGLAS_V1) {
  const r = evaluarAvance(lecturas, p, AHORA, reglas);
  if (r === null) throw new Error("Se esperaba un resultado de avance");
  return r;
}

/** Copia editable de las reglas para las pruebas con configuración modificada. */
function reglasConAvance(cambiar: (a: { ventana_dias: number; ayuno: { menor_que: number } }) => void): Reglas {
  const copia = structuredClone(REGLAS_V1) as unknown as {
    fases: Array<{ id: IdFase; avance: { ventana_dias: number; ayuno: { menor_que: number } } | null }>;
  };
  const f1 = copia.fases.find((f) => f.id === "FASE_1");
  if (!f1?.avance) throw new Error("Falta el avance de FASE_1");
  cambiar(f1.avance);
  return copia as unknown as Reglas;
}

describe("avance: caso completo y estructura (A1, A15)", () => {
  it("A1: 10 ayunos <100 y 10 de 2 h entre 70 y 140, sin medicamentos → ofrece la Fase 2", () => {
    expect(avance([...BUENOS_AYUNOS, ...BUENAS_2H])).toEqual({
      ayuno: { evaluado: true, aFavor: 10, total: 10, excluidas: 0, cumple: true },
      dosHoras: { evaluado: true, aFavor: 10, total: 10, excluidas: 0, cumple: true },
      medicamentos: { aplica: false, reduccionPct: null, cumple: true },
      ofrecerFase2: true,
      cifrasPermitidas: [100, 70, 140],
    });
  });

  it("A15: Diagnóstico y Fase 2 no tienen criterio de avance (null)", () => {
    for (const f of ["DIAGNOSTICO", "FASE_2"] as const) {
      expect(evaluarAvance([...BUENOS_AYUNOS, ...BUENAS_2H], paciente(f), AHORA), f).toBeNull();
    }
  });

  it("el resultado no se puede modificar", () => {
    const r = avance([...BUENOS_AYUNOS, ...BUENAS_2H]);
    expect(Object.isFrozen(r)).toBe(true);
    expect(Object.isFrozen(r.ayuno)).toBe(true);
    expect(Object.isFrozen(r.cifrasPermitidas)).toBe(true);
  });
});

describe("avance: criterio de ayuno (A2–A8)", () => {
  it("A2: 9 ayunos, todos <100 → no evaluado y no se ofrece la Fase 2", () => {
    const r = avance([...ayunos(repetir(90, 9)), ...BUENAS_2H]);
    expect(r.ayuno).toEqual({ evaluado: false, aFavor: 9, total: 9, excluidas: 0, cumple: false });
    expect(r.ofrecerFase2).toBe(false);
  });

  it("A3: 10 ayunos, 9 <100 y uno de 100 → cumple (justo 90%)", () => {
    const r = avance([...ayunos([...repetir(90, 9), 100]), ...BUENAS_2H]);
    expect(r.ayuno).toEqual({ evaluado: true, aFavor: 9, total: 10, excluidas: 0, cumple: true });
    expect(r.ofrecerFase2).toBe(true);
  });

  it("A4: 10 ayunos, 8 <100 → no cumple (80%)", () => {
    const r = avance([...ayunos([...repetir(90, 8), 120, 120]), ...BUENAS_2H]);
    expect(r.ayuno.cumple).toBe(false);
    expect(r.ofrecerFase2).toBe(false);
  });

  it("A5: un ayuno de 99 cuenta a favor y uno de 100 en contra", () => {
    expect(avance(ayunos(repetir(99, 10))).ayuno.aFavor).toBe(10);
    expect(avance(ayunos(repetir(100, 10))).ayuno.aFavor).toBe(0);
  });

  it("A6: 13 de 14 ayunos cumple / 12 de 14 no cumple (con un ayuno por día caben 14 en la ventana)", () => {
    expect(avance(ayunos([...repetir(90, 13), 120])).ayuno).toMatchObject({ total: 14, aFavor: 13, cumple: true });
    expect(avance(ayunos([...repetir(90, 12), 120, 120])).ayuno).toMatchObject({ total: 14, aFavor: 12, cumple: false });
  });

  it("A6 (reglas con ventana de 20 días): 18 de 20 cumple (90%) / 17 de 20 no cumple (85%)", () => {
    const reglas = reglasConAvance((a) => {
      a.ventana_dias = 20;
    });
    expect(avance(ayunos([...repetir(90, 18), 120, 120]), paciente(), reglas).ayuno).toMatchObject({
      total: 20,
      aFavor: 18,
      cumple: true,
    });
    expect(avance(ayunos([...repetir(90, 17), 120, 120, 120]), paciente(), reglas).ayuno).toMatchObject({
      total: 20,
      aFavor: 17,
      cumple: false,
    });
  });

  it("A7: 10 ayunos con un 75 aislado → cumple", () => {
    expect(avance(ayunos([...repetir(90, 9), 75])).ayuno).toEqual({
      evaluado: true,
      aFavor: 10,
      total: 10,
      excluidas: 0,
      cumple: true,
    });
  });

  it("A8 (P2): 10 ayunos con un 65 → 9 válidos, no evaluado, no se ofrece la Fase 2", () => {
    const r = avance([...ayunos([...repetir(90, 9), 65]), ...BUENAS_2H]);
    expect(r.ayuno).toEqual({ evaluado: false, aFavor: 9, total: 9, excluidas: 1, cumple: false });
    expect(r.ofrecerFase2).toBe(false);
  });

  it("un ayuno por día: solo cuenta el primero del día", () => {
    const base = ayunos(repetir(90, 10));
    const segundo = lectura(130, "ayuno_al_despertar", en(0, "07:30"));
    expect(avance([...base, segundo]).ayuno).toMatchObject({ total: 10, aFavor: 10 });
    // Llega en otro orden: igual manda el más temprano.
    const primeroAlto = lectura(130, "ayuno_al_despertar", en(1, "06:00"));
    expect(avance([primeroAlto, ...base]).ayuno).toMatchObject({ total: 10, aFavor: 9 });
  });

  it("el primer ayuno del día manda aunque sea <70: el día se excluye y la lectura posterior no cuenta", () => {
    const base = ayunos(repetir(90, 10)).slice(1);
    const r = avance([
      lectura(65, "ayuno_al_despertar", en(0, "07:00")),
      lectura(90, "ayuno_al_despertar", en(0, "07:30")),
      ...base,
    ]);
    expect(r.ayuno).toEqual({ evaluado: false, aFavor: 9, total: 9, excluidas: 1, cumple: false });
  });
});

describe("avance: criterio de 2 h (A9–A12)", () => {
  it("A9 (P2): 70, 140 y 92 a favor; 141 en contra; 69 excluido", () => {
    const r = avance(dosHoras([70, 140, 92, 141, 69, ...repetir(100, 6)]));
    expect(r.dosHoras).toEqual({ evaluado: true, aFavor: 9, total: 10, excluidas: 1, cumple: true });
  });

  it("A10: 18 de 20 a favor cumple / 17 de 20 no cumple", () => {
    expect(avance(dosHoras([...repetir(120, 18), 150, 150])).dosHoras).toMatchObject({ total: 20, aFavor: 18, cumple: true });
    expect(avance(dosHoras([...repetir(120, 17), 150, 150, 150])).dosHoras).toMatchObject({
      total: 20,
      aFavor: 17,
      cumple: false,
    });
  });

  it("A11 (P3): 9 mediciones de 2 h → no evaluado y no se ofrece la Fase 2; 10 → evaluado", () => {
    const nueve = avance([...BUENOS_AYUNOS, ...dosHoras(repetir(120, 9))]);
    expect(nueve.ayuno.cumple).toBe(true);
    expect(nueve.dosHoras).toEqual({ evaluado: false, aFavor: 9, total: 9, excluidas: 0, cumple: false });
    expect(nueve.ofrecerFase2).toBe(false);
    expect(avance([...BUENOS_AYUNOS, ...BUENAS_2H]).dosHoras.evaluado).toBe(true);
  });

  it("A12: 2 h del desayuno y de la cena cuentan; antes de comer, de cenar y de dormir no cuentan", () => {
    const desayunoYCena = [
      ...repetir(120, 5).map((v, i) => lectura(v, "dos_horas_despues_desayuno", en(i, "10:00"))),
      ...repetir(120, 5).map((v, i) => lectura(v, "dos_horas_despues_cena", en(i + 1, "22:00"))),
    ];
    const otros = [0, 1, 2, 3, 4].flatMap((i) => [
      lectura(90, "antes_de_comer", en(i, "13:00")),
      lectura(90, "antes_de_cenar", en(i + 1, "19:00")),
      lectura(90, "antes_de_dormir", en(i + 1, "23:00")),
    ]);
    const r = avance([...ayunos(repetir(90, 5)), ...desayunoYCena, ...otros]);
    expect(r.dosHoras).toMatchObject({ total: 10, evaluado: true });
    expect(r.ayuno).toMatchObject({ total: 5, evaluado: false });
  });
});

describe("avance: ventana de 14 días (A13)", () => {
  it("A13 (P1): una lectura de hace 14 días queda fuera; una de hace 13 días cuenta", () => {
    const nueve = ayunos(repetir(90, 9));
    expect(avance([...nueve, lectura(90, "ayuno_al_despertar", en(13, "07:00"))]).ayuno.total).toBe(10);
    expect(avance([...nueve, lectura(90, "ayuno_al_despertar", en(14, "07:00"))]).ayuno.total).toBe(9);
  });

  it("las lecturas posteriores a \"ahora\" no cuentan", () => {
    const futura = lectura(90, "dos_horas_despues_cena", en(0, "22:00"));
    expect(avance([futura]).dosHoras.total).toBe(0);
  });
});

describe("avance: medicamentos (A14)", () => {
  const lecturas = [...BUENOS_AYUNOS, ...BUENAS_2H];

  it("A14: 49% confirmada no / 50% sí / sin confirmar no / sin medicamentos no aplica", () => {
    expect(avance(lecturas, paciente("FASE_1", true, 49)).medicamentos).toEqual({ aplica: true, reduccionPct: 49, cumple: false });
    expect(avance(lecturas, paciente("FASE_1", true, 50)).medicamentos).toEqual({ aplica: true, reduccionPct: 50, cumple: true });
    expect(avance(lecturas, paciente("FASE_1", true, null)).medicamentos).toEqual({
      aplica: true,
      reduccionPct: null,
      cumple: false,
    });
    expect(avance(lecturas, paciente("FASE_1", false)).medicamentos).toEqual({ aplica: false, reduccionPct: null, cumple: true });
  });

  it("A14: con medicamentos, solo se ofrece la Fase 2 con la reducción mínima confirmada", () => {
    expect(avance(lecturas, paciente("FASE_1", true, 49)).ofrecerFase2).toBe(false);
    expect(avance(lecturas, paciente("FASE_1", true, 50)).ofrecerFase2).toBe(true);
    expect(avance(lecturas, paciente("FASE_1", true, null)).ofrecerFase2).toBe(false);
  });
});

describe("avance: obedece a la configuración", () => {
  it("con el ayuno a favor por debajo de 95, un 99 cuenta en contra", () => {
    const reglas = reglasConAvance((a) => {
      a.ayuno.menor_que = 95;
    });
    expect(avance(ayunos(repetir(99, 10)), paciente(), reglas).ayuno).toMatchObject({ aFavor: 0, cumple: false });
    expect(avance(ayunos(repetir(99, 10)), paciente(), reglas).cifrasPermitidas).toEqual([95, 70, 140]);
  });

  it("rechaza una lectura mal formada", () => {
    expect(() => avance([lectura(0, "ayuno_al_despertar", en(0, "07:00"))])).toThrow();
  });
});

describe("avance: lecturas tomadas dentro de un evento de hipoglucemia (paso 6, punto 4 y D35)", () => {
  it("D35: 10 ayunos válidos más un 90 en ayuno dentro de un evento → cuenta 10, no 11", () => {
    // Hace 10 días: un 65 sin momento abre el evento y el 90 en ayuno es un control.
    const evento = [lectura(65, null, en(10, "06:50")), lectura(90, "ayuno_al_despertar", en(10, "07:10"), true)];
    const r = avance([...BUENOS_AYUNOS, ...evento, ...BUENAS_2H]);
    expect(r.ayuno).toEqual({ evaluado: true, aFavor: 10, total: 10, excluidas: 0, cumple: true });
  });

  it("si el primer ayuno del día está dentro de un evento, el día no cuenta (aunque después haya otro)", () => {
    const base = ayunos(repetir(90, 10)).slice(1);
    const r = avance([
      lectura(90, "ayuno_al_despertar", en(0, "06:00"), true),
      lectura(90, "ayuno_al_despertar", en(0, "07:30")),
      ...base,
    ]);
    expect(r.ayuno).toMatchObject({ total: 9, evaluado: false });
  });

  it("las mediciones de 2 h dentro de un evento no cuentan", () => {
    const nueve = dosHoras(repetir(120, 9));
    const enEvento = lectura(120, "dos_horas_despues_comida", en(5, "16:30"), true);
    expect(avance([...BUENOS_AYUNOS, ...nueve, enEvento]).dosHoras).toMatchObject({ total: 9, evaluado: false });
  });

  it("obedece a la configuración: si las lecturas del evento contaran para el avance, entrarían", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as {
      hipoglucemia: { control: { lecturas_dentro_del_evento: { cuentan_para_avance: boolean } } };
    };
    copia.hipoglucemia.control.lecturas_dentro_del_evento.cuentan_para_avance = true;
    const enEvento = lectura(120, "dos_horas_despues_comida", en(5, "16:30"), true);
    const r = avance([...BUENOS_AYUNOS, ...dosHoras(repetir(120, 9)), enEvento], paciente(), copia as unknown as Reglas);
    expect(r.dosHoras).toMatchObject({ total: 10, evaluado: true });
  });
});
