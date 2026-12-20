import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import type { IdFase, IdMomento } from "../config/esquemas";
import { caidaBrusca, lecturasBajasFrecuentes, tendencia, valorAltoSeMantiene } from "./patrones";
import type { Lectura, Paciente, Reglas } from "./tipos";

// Casos B1–B7, CB1–CB6, T1–T6 y GA1–GA2 de docs/revision/plan-etapa-2.md, con la nota de
// la sección 3 (paso 4). Las cifras son literales del documento a propósito.

// "Ahora": 19-dic-2026, 20:00 en hora de México (UTC−6).
const AHORA = new Date("2026-12-19T20:00:00-06:00");
const diaHace = (n: number) => new Date(Date.UTC(2026, 11, 19 - n)).toISOString().slice(0, 10);
const en = (n: number, hora: string) => new Date(`${diaHace(n)}T${hora}:00-06:00`);

const lectura = (valor: number, momento: IdMomento | null, fecha: Date, dentroDeEvento = false): Lectura => ({
  valor,
  momento,
  fecha,
  dentroDeEvento,
});
const ayuno = (valor: number, dias: number, hora = "07:00") => lectura(valor, "ayuno_al_despertar", en(dias, hora));
const dosH = (valor: number, dias: number) => lectura(valor, "dos_horas_despues_comida", en(dias, "16:00"));

const paciente = (fase: IdFase = "FASE_1", tomaMedicamentos = false): Paciente => ({
  fase,
  tomaMedicamentos,
  reduccionConfirmadaPct: null,
});

const FASES: IdFase[] = ["DIAGNOSTICO", "FASE_1", "FASE_2"];
const ACCIONES_MEDICO = ["recomendar_consultar_medico_valorar_dosis", "registrar", "alerta_panel_asesor"];

describe("patrones: lecturas bajas frecuentes (B1–B7)", () => {
  const lbf = (actual: Lectura, historial: Lectura[], p: Paciente = paciente()) =>
    lecturasBajasFrecuentes(actual, historial, p, AHORA);

  it("B1: 2 ayunos de 70–79 en 7 días no la activan", () => {
    expect(lbf(ayuno(75, 0), [ayuno(75, 1)])).toEqual({
      activa: false,
      acciones: [],
      cifrasPermitidas: [70, 79],
      conteo: 2,
    });
  });

  it("B2: 3 ayunos, Fase 1, sin medicamentos → ofrecer_fase_2 (aunque no cumpla el avance)", () => {
    expect(lbf(ayuno(75, 0), [ayuno(75, 2), ayuno(75, 1)])).toEqual({
      activa: true,
      acciones: ["ofrecer_fase_2"],
      cifrasPermitidas: [70, 79],
      conteo: 3,
    });
  });

  it("B3: sin medicamentos, Fase 2 → recordar porciones; Diagnóstico → respuesta de 70–79 (sin oferta)", () => {
    const historial = [ayuno(75, 2), ayuno(75, 1)];
    expect(lbf(ayuno(75, 0), historial, paciente("FASE_2")).acciones).toEqual(["recordar_porciones_carbohidratos"]);
    expect(lbf(ayuno(75, 0), historial, paciente("DIAGNOSTICO")).acciones).toEqual(["respuesta_70_79_fase_1"]);
  });

  it("B4: con medicamentos, en cualquier fase → consultar al médico, registrar y alerta", () => {
    for (const f of FASES) {
      const r = lbf(ayuno(75, 0), [ayuno(75, 2), ayuno(75, 1)], paciente(f, true));
      expect(r.activa, f).toBe(true);
      expect(r.acciones, f).toEqual(ACCIONES_MEDICO);
    }
  });

  it("B5: una de las 3 fue antes de comer → no se activa", () => {
    const r = lbf(ayuno(75, 0), [lectura(75, "antes_de_comer", en(2, "13:00")), ayuno(75, 1)]);
    expect(r).toMatchObject({ activa: false, conteo: 2 });
  });

  it("B6 (P1): una de hace 7 días queda fuera; una de hace 6 días cuenta", () => {
    expect(lbf(ayuno(75, 0), [ayuno(75, 7), ayuno(75, 1)])).toMatchObject({ activa: false, conteo: 2 });
    expect(lbf(ayuno(75, 0), [ayuno(75, 6), ayuno(75, 1)])).toMatchObject({ activa: true, conteo: 3 });
  });

  it("B7: 69 y 80 no cuentan; 70 y 79 sí", () => {
    expect(lbf(ayuno(75, 0), [ayuno(69, 2), ayuno(80, 1)])).toMatchObject({ activa: false, conteo: 1 });
    expect(lbf(ayuno(75, 0), [ayuno(70, 2), ayuno(79, 1)])).toMatchObject({ activa: true, conteo: 3 });
  });

  it("un ayuno por día: dos de 75 la misma mañana cuentan como uno", () => {
    expect(lbf(ayuno(75, 0), [ayuno(75, 0, "07:30"), ayuno(75, 1)])).toMatchObject({ activa: false, conteo: 2 });
  });

  it("solo se evalúa si la lectura actual es el primer ayuno del día y es de 70–79", () => {
    const historial = [ayuno(75, 2), ayuno(75, 1)];
    expect(lbf(ayuno(75, 0, "07:30"), [...historial, ayuno(90, 0)]).activa).toBe(false);
    expect(lbf(lectura(75, "dos_horas_despues_comida", en(0, "16:00")), historial).activa).toBe(false);
    expect(lbf(ayuno(85, 0), historial).activa).toBe(false);
  });

  it("la lectura actual puede venir también en el historial sin contarse dos veces", () => {
    const actual = ayuno(75, 0);
    expect(lbf(actual, [actual, ayuno(75, 1)])).toMatchObject({ activa: false, conteo: 2 });
  });
});

describe("patrones: caída brusca (CB1–CB6)", () => {
  const conMeds = paciente("FASE_1", true);
  const previos130 = [ayuno(130, 1), ayuno(130, 2), ayuno(130, 3)];

  it("CB1: promedio previo exacto de 130 y lectura de 75 → se activa", () => {
    expect(caidaBrusca(ayuno(75, 0), previos130, conMeds)).toEqual({
      activa: true,
      acciones: ACCIONES_MEDICO,
      cifrasPermitidas: [75, 130, 70, 79],
      promedioPrevio: 130,
      n: 3,
    });
  });

  it("CB2: 130, 130 y 129 (promedio 129.67) → no se activa", () => {
    const r = caidaBrusca(ayuno(75, 0), [ayuno(130, 1), ayuno(130, 2), ayuno(129, 3)], conMeds);
    expect(r.activa).toBe(false);
    expect(r.acciones).toEqual([]);
    expect(r.n).toBe(3);
    expect(r.promedioPrevio).toBeCloseTo(389 / 3);
  });

  it("CB3: solo 2 ayunos previos (promedio 200) → no se activa", () => {
    expect(caidaBrusca(ayuno(75, 0), [ayuno(200, 1), ayuno(200, 2)], conMeds)).toMatchObject({
      activa: false,
      promedioPrevio: 200,
      n: 2,
    });
  });

  it("CB4: igual que CB1 pero sin medicamentos → no se activa", () => {
    expect(caidaBrusca(ayuno(75, 0), previos130, paciente("FASE_1", false)).activa).toBe(false);
  });

  it("CB5: lectura de 70 / 79 / 80 → sí / sí / no", () => {
    expect(caidaBrusca(ayuno(70, 0), previos130, conMeds).activa).toBe(true);
    expect(caidaBrusca(ayuno(79, 0), previos130, conMeds).activa).toBe(true);
    expect(caidaBrusca(ayuno(80, 0), previos130, conMeds).activa).toBe(false);
  });

  it("CB6: antes de comer y ayunos de hace 8 días no entran en el promedio; el de hace 7 sí", () => {
    const r = caidaBrusca(
      ayuno(75, 0),
      [...previos130, lectura(100, "antes_de_comer", en(1, "13:00")), ayuno(100, 8)],
      conMeds,
    );
    expect(r).toMatchObject({ activa: true, promedioPrevio: 130, n: 3 });
    expect(caidaBrusca(ayuno(75, 0), [...previos130, ayuno(100, 7)], conMeds)).toMatchObject({ activa: false, n: 4 });
  });

  it("solo cuenta el primer ayuno de cada día y las hipoglucemias no entran en el promedio", () => {
    const r = caidaBrusca(ayuno(75, 0), [...previos130, ayuno(100, 1, "07:30"), ayuno(60, 4)], conMeds);
    expect(r).toMatchObject({ activa: true, promedioPrevio: 130, n: 3 });
  });

  it("la lectura actual debe ser el primer ayuno al despertar del día", () => {
    expect(caidaBrusca(lectura(75, "antes_de_comer", en(0, "13:00")), previos130, conMeds).activa).toBe(false);
    expect(caidaBrusca(ayuno(75, 0, "07:30"), [...previos130, ayuno(120, 0)], conMeds).activa).toBe(false);
  });

  it("obedece a la configuración: con promedio mínimo de 120, un promedio de 125 la activa", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as { patrones: { caida_brusca: { promedio_previo_minimo: number } } };
    copia.patrones.caida_brusca.promedio_previo_minimo = 120;
    const reglas = copia as unknown as Reglas;
    const previos125 = [ayuno(125, 1), ayuno(125, 2), ayuno(125, 3)];
    expect(caidaBrusca(ayuno(75, 0), previos125, conMeds).activa).toBe(false);
    expect(caidaBrusca(ayuno(75, 0), previos125, conMeds, reglas).activa).toBe(true);
  });
});

describe("patrones: tendencia (T1–T6)", () => {
  it("T1: Fase 2, 2 h de 160 con promedio previo de 180 → mejora: reconocer avance y recordar meta", () => {
    expect(tendencia(dosH(160, 0), [dosH(180, 1), dosH(180, 2), dosH(180, 3)], paciente("FASE_2"))).toEqual({
      activa: true,
      evaluada: true,
      mejora: true,
      acciones: ["reconocer_avance", "recordar_meta"],
      cifrasPermitidas: [160, 180],
      promedioPrevio: 180,
      n: 3,
    });
  });

  it("T2: lectura igual al promedio → no cuenta como mejora", () => {
    const r = tendencia(dosH(160, 0), [dosH(160, 1), dosH(160, 2), dosH(160, 3)], paciente("FASE_2"));
    expect(r).toMatchObject({ evaluada: true, mejora: false, activa: false, acciones: [] });
  });

  it("T3: solo 2 lecturas previas → no se evalúa", () => {
    expect(tendencia(dosH(160, 0), [dosH(180, 1), dosH(180, 2)], paciente("FASE_2"))).toMatchObject({
      evaluada: false,
      n: 2,
    });
  });

  it("T4: lectura dentro de la meta → no se evalúa", () => {
    expect(tendencia(dosH(150, 0), [dosH(180, 1), dosH(180, 2), dosH(180, 3)], paciente("FASE_1")).evaluada).toBe(false);
  });

  it("T5: ayuno se compara solo con ayuno y 2 h solo con 2 h", () => {
    const mezcla = [ayuno(150, 1), ayuno(150, 2), ayuno(150, 3), dosH(180, 1), dosH(180, 2), dosH(180, 3)];
    expect(tendencia(ayuno(140, 0), mezcla, paciente("FASE_1"))).toMatchObject({ evaluada: true, promedioPrevio: 150, n: 3 });
    expect(tendencia(dosH(170, 0), mezcla, paciente("FASE_1"))).toMatchObject({ evaluada: true, promedioPrevio: 180, n: 3 });
  });

  it("T6: antes de comer arriba de la meta y antes de dormir no tienen tendencia", () => {
    const previos = [ayuno(150, 1), ayuno(150, 2), ayuno(150, 3)];
    expect(tendencia(lectura(140, "antes_de_comer", en(0, "13:00")), previos, paciente()).evaluada).toBe(false);
    expect(tendencia(lectura(200, "antes_de_dormir", en(0, "19:00")), previos, paciente()).evaluada).toBe(false);
  });

  it("las hipoglucemias no entran en el promedio, en ayuno ni en 2 h", () => {
    const r2h = tendencia(dosH(170, 0), [dosH(180, 1), dosH(180, 2), dosH(180, 3), dosH(60, 4)], paciente());
    expect(r2h).toMatchObject({ promedioPrevio: 180, n: 3 });
    const rAyuno = tendencia(ayuno(140, 0), [ayuno(150, 1), ayuno(150, 2), ayuno(150, 3), ayuno(65, 4)], paciente());
    expect(rAyuno).toMatchObject({ promedioPrevio: 150, n: 3 });
  });

  it("en ayuno solo cuenta el primero de cada día, y la lectura actual debe ser el primer ayuno del día", () => {
    const previos = [ayuno(150, 1), ayuno(100, 1, "07:30"), ayuno(150, 2), ayuno(150, 3)];
    expect(tendencia(ayuno(140, 0), previos, paciente())).toMatchObject({ promedioPrevio: 150, n: 3 });
    expect(tendencia(ayuno(140, 0, "07:30"), [...previos, ayuno(135, 0)], paciente()).evaluada).toBe(false);
  });

  it("el promedio se compara sin redondear y se redondea al entero más cercano solo para mencionarlo", () => {
    // Promedio 180.67: 181 en el mensaje.
    const r = tendencia(dosH(180, 0), [dosH(180, 1), dosH(181, 2), dosH(181, 3)], paciente("FASE_2"));
    expect(r.mejora).toBe(true);
    expect(r.cifrasPermitidas).toEqual([180, 181]);
    // Promedio 180.33: 180 en el mensaje, y una lectura de 180 sí mejora (180 < 180.33).
    const r2 = tendencia(dosH(180, 0), [dosH(180, 1), dosH(180, 2), dosH(181, 3)], paciente("FASE_2"));
    expect(r2.mejora).toBe(true);
    expect(r2.cifrasPermitidas).toEqual([180]);
  });
});

describe("patrones: valor alto que se mantiene (GA1–GA2)", () => {
  const ga = (actual: Lectura, historial: Lectura[]) => valorAltoSeMantiene(actual, historial, AHORA);
  const alta = (valor: number, dias: number, hora: string) => lectura(valor, null, en(dias, hora));

  it("GA1: 241 y 241 separadas por 24 h y 1 min → sí; por 24 h exactas → no", () => {
    const antes = alta(241, 1, "10:00");
    expect(ga(alta(241, 0, "10:01"), [antes])).toEqual({
      activa: true,
      acciones: ["recomendar_comentar_con_medico"],
      cifrasPermitidas: [241, 240],
      desde: antes.fecha,
      hasta: en(0, "10:01"),
    });
    expect(ga(alta(241, 0, "10:00"), [antes]).activa).toBe(false);
  });

  it("GA2: 250, luego 240, luego 250 tres días después → no (el 240 está en medio)", () => {
    expect(ga(alta(250, 0, "10:00"), [alta(250, 3, "10:00"), alta(240, 2, "10:00")]).activa).toBe(false);
  });

  it("la racha debe estar dentro de los últimos 7 días (hace 7 días queda fuera; hace 6 cuenta)", () => {
    expect(ga(alta(250, 0, "10:00"), [alta(250, 7, "10:00")]).activa).toBe(false);
    expect(ga(alta(250, 0, "10:00"), [alta(250, 6, "10:00")]).activa).toBe(true);
  });

  it("una racha de 3 lecturas mayores de 240, de cualquier momento, permite todas sus cifras", () => {
    const r = ga(lectura(245, "ayuno_al_despertar", en(0, "07:00")), [
      lectura(300, "dos_horas_despues_cena", en(2, "22:00")),
      lectura(260, null, en(1, "12:00")),
    ]);
    expect(r).toMatchObject({ activa: true, cifrasPermitidas: [300, 260, 245, 240] });
  });

  it("una lectura actual de 240 o menos no la activa", () => {
    expect(ga(alta(240, 0, "10:00"), [alta(250, 2, "10:00")]).activa).toBe(false);
  });
});

describe("patrones: lecturas tomadas dentro de un evento de hipoglucemia (paso 6, punto 4 y D34)", () => {
  const ayunoEnEvento = (valor: number, dias: number, hora = "07:30") =>
    lectura(valor, "ayuno_al_despertar", en(dias, hora), true);

  it("D34: un 75 tomado dentro de un evento no cuenta para las lecturas bajas frecuentes", () => {
    // Ayer: un 65 sin momento abre el evento y el 75 en ayuno es un control (dentro del evento).
    // Sin la marca, ese 75 sería el primer ayuno del día y contaría.
    const ayer = [lectura(65, null, en(1, "06:50")), ayunoEnEvento(75, 1, "07:10")];
    const r = lecturasBajasFrecuentes(ayuno(75, 0), [...ayer, ayuno(75, 2)], paciente(), AHORA);
    expect(r).toMatchObject({ activa: false, conteo: 2 });
  });

  it("D34: si el día empieza con un ayuno dentro de un evento, ese día no cuenta", () => {
    // Un ayuno de 75 dentro de un evento abierto desde la madrugada, y después otro de 75: manda el primero.
    const dia1 = [ayunoEnEvento(75, 1, "06:00"), ayuno(75, 1, "07:00")];
    const r = lecturasBajasFrecuentes(ayuno(75, 0), [...dia1, ayuno(75, 2)], paciente(), AHORA);
    expect(r).toMatchObject({ activa: false, conteo: 2 });
  });

  it("una lectura actual dentro de un evento no activa lecturas bajas frecuentes ni caída brusca", () => {
    const actual = ayunoEnEvento(75, 0, "07:00");
    const historial = [ayuno(75, 2), ayuno(75, 1)];
    expect(lecturasBajasFrecuentes(actual, historial, paciente(), AHORA)).toMatchObject({ activa: false, conteo: 0 });
    const altos = [ayuno(130, 3), ayuno(130, 2), ayuno(130, 1)];
    expect(caidaBrusca(actual, altos, paciente("FASE_1", true))).toMatchObject({ activa: false, n: 0 });
    // Fuera del evento, el mismo 75 sí activa la caída brusca (CB1).
    expect(caidaBrusca(ayuno(75, 0), altos, paciente("FASE_1", true)).activa).toBe(true);
  });

  it("los ayunos previos dentro de un evento no entran en el promedio de la caída brusca", () => {
    const previos = [ayuno(130, 3), ayuno(130, 2), lectura(200, "ayuno_al_despertar", en(1, "07:00"), true)];
    expect(caidaBrusca(ayuno(75, 0), previos, paciente("FASE_1", true))).toMatchObject({ activa: false, n: 2 });
  });

  it("tendencia: no se evalúa una lectura dentro de un evento, y las del evento no entran en el promedio", () => {
    const previas = [dosH(180, 3), dosH(180, 2), dosH(180, 1)];
    const actualEnEvento = lectura(160, "dos_horas_despues_comida", en(0, "16:00"), true);
    expect(tendencia(actualEnEvento, previas, paciente("FASE_2"))).toMatchObject({ evaluada: false, n: 0 });
    const conEvento = [dosH(180, 3), dosH(180, 2), lectura(180, "dos_horas_despues_comida", en(1, "17:00"), true)];
    expect(tendencia(dosH(160, 0), conEvento, paciente("FASE_2"))).toMatchObject({ evaluada: false, n: 2 });
  });

  it("valor alto que se mantiene: una lectura dentro de un evento sí corta la racha (respuesta a)", () => {
    const inicio = lectura(250, "dos_horas_despues_comida", en(2, "16:00"));
    const enEvento = lectura(90, "dos_horas_despues_comida", en(1, "16:00"), true);
    const actual = lectura(250, "dos_horas_despues_comida", en(0, "16:00"));
    expect(valorAltoSeMantiene(actual, [inicio, enEvento], AHORA).activa).toBe(false);
    expect(valorAltoSeMantiene(actual, [inicio], AHORA).activa).toBe(true);
  });

  it("obedece a la configuración: si las lecturas del evento contaran, el 75 del evento sí entraría", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as {
      hipoglucemia: { control: { lecturas_dentro_del_evento: { cuentan_para_patrones: boolean } } };
    };
    copia.hipoglucemia.control.lecturas_dentro_del_evento.cuentan_para_patrones = true;
    const historial = [ayunoEnEvento(75, 1, "07:00"), ayuno(75, 2)];
    const r = lecturasBajasFrecuentes(ayuno(75, 0), historial, paciente(), AHORA, copia as unknown as Reglas);
    expect(r).toMatchObject({ activa: true, conteo: 3 });
  });
});
