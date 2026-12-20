import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import type { IdFase, IdMomento } from "../config/esquemas";
import { decidir, type Decision, type EntradaDecision, type SintomasEntrada } from "./decidir";
import { abrirEvento, registrarControl, type DecisionHipo, type EventoHipo } from "./hipoglucemia";
import { ErrorEntradaMotor, type Lectura, type Paciente, type Reglas } from "./tipos";

// Casos D1–D49 de docs/revision/plan-etapa-2.md, sección 3 (paso 6). Las cifras son literales
// del documento a propósito.

// "Ahora": 19-dic-2026, 20:00 en hora de México (UTC−6).
const AHORA = new Date("2026-12-19T20:00:00-06:00");
const diaHace = (n: number) => new Date(Date.UTC(2026, 11, 19 - n)).toISOString().slice(0, 10);
const en = (n: number, hora: string) => new Date(`${diaHace(n)}T${hora}:00-06:00`);
const hoy = (hora: string) => en(0, hora);

const lectura = (valor: number, momento: IdMomento | null, fecha: Date, dentroDeEvento = false): Lectura => ({
  valor,
  momento,
  fecha,
  dentroDeEvento,
});
const ayuno = (valor: number, dias: number, hora = "07:00") => lectura(valor, "ayuno_al_despertar", en(dias, hora));
const dosH = (valor: number, dias: number, hora = "16:00") => lectura(valor, "dos_horas_despues_comida", en(dias, hora));

const paciente = (fase: IdFase = "FASE_1", tomaMedicamentos = false): Paciente => ({
  fase,
  tomaMedicamentos,
  reduccionConfirmadaPct: null,
});

const SIN_SINTOMAS: SintomasEntrada = { alarmaGlucosaAlta: [], senalesUrgencia: [], bajaSinLectura: null };

type Parcial = Partial<Omit<EntradaDecision, "sintomas">> & { sintomas?: Partial<SintomasEntrada> };
const entrada = (p: Parcial = {}): EntradaDecision => ({
  paciente: paciente(),
  ahora: AHORA,
  lectura: null,
  historial: [],
  evento: null,
  pideCambiarDosis: false,
  ...p,
  sintomas: { ...SIN_SINTOMAS, ...p.sintomas },
});
const dec = (p: Parcial = {}, reglas: Reglas = REGLAS_V1): Decision => decidir(entrada(p), reglas);

function eventoDe(d: DecisionHipo | Decision): EventoHipo {
  if (d.evento === null) throw new Error("Se esperaba un evento");
  return d.evento;
}
/** Evento abierto por una lectura sin momento (no entra en los patrones de ayuno ni de 2 h). */
const abierto = (valor: number, fecha: Date) => eventoDe(abrirEvento(lectura(valor, null, fecha)));

const ALERTA = "alerta_panel_asesor";
const URG_ALTA = "seguridad_urgencias_glucosa_alta";
const URG_HIPO = "seguridad_urgencias_hipo";
const NIVEL_1 = "seguridad_hipo_nivel_1";
const NIVEL_2 = "seguridad_hipo_nivel_2";
const PEDIDO_DOSIS = "seguridad_pedido_dosis";
const COLACION_70_84 = ["colacion_proteina_carbohidrato_o_comida_proxima", "volver_a_medir_15_min"];
const ARRIBA_2H = ["preguntar_que_comio_revisar_plato", "sugerir_caminar_si_es_seguro", "tomar_agua", "volver_a_medir_segun_protocolo"];
const MEDICO_PATRON = ["recomendar_consultar_medico_valorar_dosis", "registrar", ALERTA];

/** 10 mediciones de 2 h de 120 (dos por día, del día `desde` hacia atrás). */
const buenas2h = (desde = 1, n = 10) =>
  Array.from({ length: n }, (_, i) => dosH(120, desde + Math.floor(i / 2), i % 2 === 0 ? "10:00" : "16:00"));
/** Ayunos de 90, uno por día, desde el día `desde` hacia atrás. */
const ayunos90 = (desde: number, n: number) => Array.from({ length: n }, (_, i) => ayuno(90, desde + i));

describe("decidir: urgencias por síntomas de alarma (D1–D7, D30–D33)", () => {
  it("D1: F1, ayuno 110 con vómito → urgencias de glucosa alta con alerta, sin clasificación ni patrones", () => {
    const d = dec({ lectura: ayuno(110, 0), sintomas: { alarmaGlucosaAlta: ["vómito"] } });
    expect(d).toMatchObject({
      caso: "urgencias_glucosa_alta",
      categoria: null,
      mensajes: [URG_ALTA],
      acciones: ["urgencias", ALERTA],
      patrones: null,
      evento: null,
      cifrasPermitidas: [110],
    });
  });

  it("D2: síntomas de alarma sin lectura → igual que D1, sin cifras", () => {
    const d = dec({ sintomas: { alarmaGlucosaAlta: ["sed extrema"] } });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", acciones: ["urgencias", ALERTA], cifrasPermitidas: [] });
    expect(d.lecturaDentroDeEvento).toBeNull();
  });

  it("D3: 2 h de 250 con dolor en el pecho → urgencias; no se evalúa el valor alto que se mantiene", () => {
    const d = dec({
      lectura: dosH(250, 0),
      historial: [dosH(245, 1, "14:00")],
      sintomas: { alarmaGlucosaAlta: ["dolor en el pecho"] },
    });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", acciones: ["urgencias", ALERTA], patrones: null });
  });

  it("D4: 2 h de 75 con falta de aire → urgencias de glucosa alta (lectura normal)", () => {
    const d = dec({ lectura: dosH(75, 0), sintomas: { alarmaGlucosaAlta: ["falta de aire"] } });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", mensajes: [URG_ALTA], acciones: ["urgencias", ALERTA] });
  });

  it("D5: 62 con vómito → urgencias de hipoglucemia, 15-15 si puede tragar, evento abierto y cerrado, alerta", () => {
    const d = dec({ lectura: ayuno(62, 0), sintomas: { alarmaGlucosaAlta: ["vómito"] } });
    expect(d).toMatchObject({
      caso: "urgencias_hipo",
      mensajes: [URG_HIPO],
      acciones: ["aplicar_15_15_si_puede_tragar", ALERTA],
      cifrasPermitidas: [62, 70, 85],
    });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", quinceQuince: 1, alertaCreada: true });
    expect(eventoDe(d).lecturas.map((l) => l.valor)).toEqual([62]);
  });

  it("D6: desmayo sin evento → urgencias de hipoglucemia con alerta", () => {
    const d = dec({ sintomas: { senalesUrgencia: ["desmayo"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: [ALERTA], evento: null });
  });

  it("D7: evento abierto + no puede tragar → urgencias, nada por la boca, el evento se cierra con una sola alerta", () => {
    const d = dec({ evento: abierto(65, hoy("19:50")), sintomas: { senalesUrgencia: ["no_puede_tragar"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: ["nada_por_la_boca", ALERTA] });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", alertaCreada: true });
  });

  it("D30: 62 con vómito y no puede tragar → nada por la boca, sin 15-15; evento cerrado como urgencias con alerta", () => {
    const d = dec({
      lectura: ayuno(62, 0),
      sintomas: { alarmaGlucosaAlta: ["vómito"], senalesUrgencia: ["no_puede_tragar"] },
    });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: ["nada_por_la_boca", ALERTA] });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", quinceQuince: 0, alertaCreada: true });
  });

  it("D31: evento abierto con alerta + control de 60 con dolor en el pecho → 15-15 si puede tragar, sin segunda alerta", () => {
    const e0 = abierto(65, hoy("19:30"));
    const c1 = registrarControl(e0, lectura(75, null, hoy("19:45"), true));
    const c2 = registrarControl(eventoDe(c1), lectura(80, null, hoy("20:00"), true));
    expect(eventoDe(c2).alertaCreada).toBe(true);
    const d = dec({
      ahora: hoy("20:15"),
      evento: eventoDe(c2),
      lectura: lectura(60, null, hoy("20:15")),
      sintomas: { alarmaGlucosaAlta: ["dolor en el pecho"] },
    });
    expect(d).toMatchObject({
      caso: "urgencias_hipo",
      mensajes: [URG_HIPO],
      acciones: ["aplicar_15_15_si_puede_tragar"],
      lecturaDentroDeEvento: true,
    });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", quinceQuince: 2, alertaCreada: true });
  });

  it("D32: confusión sin lectura → gana el mensaje de urgencias de hipoglucemia, con alerta", () => {
    const d = dec({ sintomas: { senalesUrgencia: ["confusion"], alarmaGlucosaAlta: ["somnolencia o confusión"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: [ALERTA] });
  });

  it("D33: sed extrema sin confusión, sin lectura → urgencias de glucosa alta con alerta", () => {
    const d = dec({ sintomas: { alarmaGlucosaAlta: ["sed extrema"] } });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", mensajes: [URG_ALTA], acciones: ["urgencias", ALERTA] });
  });
});

describe("decidir: hipoglucemia y evento abierto (D8–D15, D36–D38)", () => {
  it("D8: F1, ayuno 65 → abre evento, 15-15, nivel 1; sin patrones", () => {
    const d = dec({ lectura: ayuno(65, 0) });
    expect(d).toMatchObject({
      caso: "evento_hipo",
      mensajes: [NIVEL_1],
      acciones: ["aplicar_15_15"],
      cifrasPermitidas: [65, 70, 85],
      patrones: null,
      lecturaDentroDeEvento: false,
    });
    expect(eventoDe(d)).toMatchObject({ estado: "abierto", abiertoEn: en(0, "07:00"), quinceQuince: 1 });
  });

  it("D9: 50 sin momento → abre evento con el mensaje de nivel 2, sin preguntar el momento (P5)", () => {
    const d = dec({ lectura: lectura(50, null, AHORA) });
    expect(d).toMatchObject({ caso: "evento_hipo", mensajes: [NIVEL_2], acciones: ["aplicar_15_15"] });
    expect(eventoDe(d).estado).toBe("abierto");
  });

  it("D10: evento abierto (65 hace 16 min) + 60 → control: repetir el 15-15, no abre otro evento", () => {
    const d = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(60, null, AHORA) });
    expect(d).toMatchObject({ caso: "evento_hipo", acciones: ["repetir_15_15"], lecturaDentroDeEvento: true });
    expect(eventoDe(d)).toMatchObject({ estado: "abierto", abiertoEn: hoy("19:44"), quinceQuince: 2 });
    expect(eventoDe(d).lecturas[1].dentroDeEvento).toBe(true);
  });

  it("D11: evento abierto + 75 en ayuno → solo el control 70–84; sin la respuesta de 70–79 ni patrones", () => {
    const d = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(75, "ayuno_al_despertar", AHORA) });
    expect(d).toMatchObject({ caso: "evento_hipo", categoria: null, acciones: COLACION_70_84, patrones: null });
  });

  it("D12: evento abierto + 90 → cierra como recuperado", () => {
    const d = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(90, null, AHORA) });
    expect(d.acciones).toEqual(["colacion_si_no_hay_comida_proxima"]);
    expect(eventoDe(d).estado).toBe("recuperado");
  });

  it("D13: evento vencido (70 min) + 62 → primero se cierra sin respuesta con alerta, luego se abre uno nuevo", () => {
    const d = dec({ evento: abierto(65, hoy("18:50")), lectura: lectura(62, null, AHORA) });
    expect(d.eventoVencido).toMatchObject({ estado: "sin_respuesta", alertaCreada: true });
    expect(eventoDe(d)).toMatchObject({ estado: "abierto", abiertoEn: AHORA, quinceQuince: 1, alertaCreada: false });
    expect(eventoDe(d).lecturas).toHaveLength(1);
    expect(d).toMatchObject({ mensajes: [NIVEL_1], acciones: [ALERTA, "aplicar_15_15"], lecturaDentroDeEvento: false });
  });

  it("D14: evento abierto, sin lectura, a los +30 min → aviso y alerta", () => {
    const d = dec({ evento: abierto(65, hoy("19:30")) });
    expect(d).toMatchObject({ caso: "seguimiento", acciones: ["pedir_nueva_medicion", ALERTA] });
    expect(eventoDe(d)).toMatchObject({ estado: "abierto", alertaCreada: true });
  });

  it("D15: síntomas de baja sin lectura: puede medirse → pedir medición; no puede → 15-15 que abre evento", () => {
    const puede = dec({ sintomas: { bajaSinLectura: { puedeMedirse: true } } });
    expect(puede).toMatchObject({ caso: "sintomas_baja", acciones: ["pedir_medicion_inmediata"], evento: null });
    const noPuede = dec({ sintomas: { bajaSinLectura: { puedeMedirse: false } } });
    expect(noPuede).toMatchObject({ caso: "sintomas_baja", acciones: ["aplicar_15_15"], mensajes: [NIVEL_1] });
    expect(eventoDe(noPuede)).toMatchObject({ estado: "abierto", abiertoEn: AHORA, quinceQuince: 1 });
  });

  it("D36: evento abierto, sin lectura, a los +65 min → se cierra sin respuesta con alerta; sin avisos", () => {
    const d = dec({ evento: abierto(65, hoy("18:55")) });
    expect(d).toMatchObject({ caso: "seguimiento", acciones: [ALERTA], evento: null });
    expect(d.eventoVencido).toMatchObject({ estado: "sin_respuesta", alertaCreada: true });
  });

  it("D37: evento abierto + síntomas de baja, puede medirse → pedir la medición; el evento no cambia", () => {
    const e = abierto(65, hoy("19:50"));
    const d = dec({ evento: e, sintomas: { bajaSinLectura: { puedeMedirse: true } } });
    expect(d).toMatchObject({ caso: "sintomas_baja", acciones: ["pedir_medicion_inmediata"], mensajes: [] });
    expect(d.evento).toEqual(e);
  });

  it("D38: evento abierto + síntomas, no puede medirse → repetir 15-15 (n.º 2); después un control de 65 da urgencias", () => {
    const d1 = dec({ evento: abierto(65, hoy("19:50")), sintomas: { bajaSinLectura: { puedeMedirse: false } } });
    expect(d1).toMatchObject({ caso: "sintomas_baja", acciones: ["repetir_15_15"], mensajes: [NIVEL_1] });
    expect(eventoDe(d1)).toMatchObject({ estado: "abierto", quinceQuince: 2 });
    const d2 = dec({ ahora: hoy("20:15"), evento: eventoDe(d1), lectura: lectura(65, null, hoy("20:15")) });
    expect(d2).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO] });
    expect(eventoDe(d2).estado).toBe("urgencias");
  });
});

describe("decidir: lectura actual y patrones (D16–D25, D39)", () => {
  it("D16: F1, ayuno 75, sin patrón → en rango, pero baja + aumentar carbohidratos", () => {
    const d = dec({ lectura: ayuno(75, 0) });
    expect(d).toMatchObject({ caso: "lectura", categoria: "en_rango_baja", acciones: ["aumentar_carbohidratos_plato"] });
  });

  it("D17: F1, ayuno 78 + 2 ayunos de 70–79 en 7 días → aumentar carbohidratos + ofrecer la Fase 2", () => {
    const d = dec({ lectura: ayuno(78, 0), historial: [ayuno(75, 1), ayuno(72, 2)] });
    expect(d.acciones).toEqual(["aumentar_carbohidratos_plato", "ofrecer_fase_2"]);
    expect(d.cifrasPermitidas).toEqual([78, 70, 79]);
  });

  it("D18: F1, ayuno 92 con el criterio de avance cumplido → reconocer el logro + oferta por avance", () => {
    const d = dec({ lectura: ayuno(92, 0), historial: [...ayunos90(1, 9), ...buenas2h()] });
    expect(d.acciones).toEqual(["reconocer_logro_mantener_patron", "ofrecer_fase_2_por_avance"]);
    expect(d.cifrasPermitidas).toEqual([92, 80, 130, 100, 70, 140]);
    expect(d.patrones?.avance?.ofrecerFase2).toBe(true);
  });

  it("D19: F1, ayuno 120, sin patrones → solo reconocer el logro; tendencia no evaluada", () => {
    const d = dec({ lectura: ayuno(120, 0) });
    expect(d.acciones).toEqual(["reconocer_logro_mantener_patron"]);
    expect(d.cifrasPermitidas).toEqual([120, 80, 130]);
    expect(d.patrones?.tendencia.evaluada).toBe(false);
  });

  it("D20: F2, 2 h de 160 con promedio previo de 180 → arriba de la meta + reconocer avance y recordar meta", () => {
    const d = dec({
      paciente: paciente("FASE_2"),
      lectura: dosH(160, 0),
      historial: [dosH(180, 1), dosH(180, 2), dosH(180, 3)],
    });
    expect(d.acciones).toEqual([...ARRIBA_2H, "reconocer_avance", "recordar_meta"]);
    expect(d.cifrasPermitidas).toEqual([160, 140, 180]);
  });

  const historialD21 = [ayuno(75, 1), ayuno(75, 2), ayuno(180, 3), ayuno(180, 4), ayuno(190, 5)];
  const ACCIONES_D21 = [
    "consultar_medico_pronto_valorar_dosis",
    "aumentar_carbohidratos_plato",
    "recomendar_consultar_medico_valorar_dosis",
    "registrar",
    ALERTA,
  ];

  it("D21: F1 con medicamentos, ayuno 75 con lecturas bajas frecuentes y caída brusca → registrar y alerta una vez", () => {
    const d = dec({ paciente: paciente("FASE_1", true), lectura: ayuno(75, 0), historial: historialD21 });
    expect(d.patrones?.lecturasBajas.activa).toBe(true);
    expect(d.patrones?.caidaBrusca).toMatchObject({ activa: true, promedioPrevio: 140, n: 5 });
    expect(d.acciones).toEqual(ACCIONES_D21);
    expect(d.cifrasPermitidas).toEqual([75, 70, 79, 130]);
  });

  it("D22: igual que D21 después de cerrar un evento vencido → una sola alerta (la etapa 3 crea las alertas por causa)", () => {
    const d = dec({
      paciente: paciente("FASE_1", true),
      evento: abierto(65, hoy("18:30")),
      lectura: ayuno(75, 0, "20:00"),
      historial: historialD21,
    });
    expect(d.acciones.filter((a) => a === ALERTA)).toHaveLength(1);
    expect(d.eventoVencido?.estado).toBe("sin_respuesta");
    expect(d.patrones?.lecturasBajas.activa).toBe(true);
    expect(d.patrones?.caidaBrusca.activa).toBe(true);
    expect(d.lecturaDentroDeEvento).toBe(false);
  });

  it("D39: los identificadores distintos del médico salen los dos (sin repetir = mismo identificador)", () => {
    const d = dec({ paciente: paciente("FASE_1", true), lectura: ayuno(75, 0), historial: historialD21 });
    expect(d.acciones).toContain("consultar_medico_pronto_valorar_dosis");
    expect(d.acciones).toContain("recomendar_consultar_medico_valorar_dosis");
    for (const a of MEDICO_PATRON) expect(d.acciones.filter((x) => x === a), a).toHaveLength(1);
  });

  it("D23: 2 h de 250 con otra de 245 hace 26 h → arriba de la meta + comentar con el médico", () => {
    const d = dec({ lectura: dosH(250, 0), historial: [dosH(245, 1, "14:00")] });
    expect(d.acciones).toEqual([...ARRIBA_2H, "recomendar_comentar_con_medico"]);
    expect(d.cifrasPermitidas).toEqual([250, 160, 245, 240]);
  });

  it("D24: antes de dormir 75, F1 con medicamentos → consultar, aumentar carbohidratos e irse a dormir; sin patrones", () => {
    const d = dec({ paciente: paciente("FASE_1", true), lectura: lectura(75, "antes_de_dormir", hoy("19:30")) });
    expect(d.acciones).toEqual([
      "consultar_medico_pronto_valorar_dosis",
      "aumentar_carbohidratos_plato",
      "recomendar_irse_a_dormir",
    ]);
    const p = d.patrones;
    expect([p?.lecturasBajas.activa, p?.caidaBrusca.activa, p?.tendencia.activa, p?.valorAlto.activa]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("D25: 150 sin momento → preguntar el momento; no se evalúan patrones", () => {
    const d = dec({ lectura: lectura(150, null, AHORA) });
    expect(d).toMatchObject({
      caso: "lectura",
      categoria: "momento_no_indicado",
      acciones: ["preguntar_momento_antes_de_interpretar"],
      patrones: null,
      cifrasPermitidas: [150],
    });
  });
});

describe("decidir: sin lectura, configuración y entrada (D26–D29, D49)", () => {
  it("D26: sin lectura, sin síntomas y sin evento → sin decisión", () => {
    expect(dec()).toEqual({
      caso: "sin_decision",
      categoria: null,
      mensajes: [],
      acciones: [],
      evento: null,
      eventoVencido: null,
      lecturaDentroDeEvento: null,
      patrones: null,
      cifrasPermitidas: [],
    });
  });

  it("D27: con el mínimo de lecturas bajas en 2, dos lecturas de 70–79 ya ofrecen la Fase 2", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as {
      patrones: { lecturas_bajas_frecuentes: { minimo_lecturas: number } };
    };
    copia.patrones.lecturas_bajas_frecuentes.minimo_lecturas = 2;
    const reglas = copia as unknown as Reglas;
    expect(dec({ lectura: ayuno(75, 0), historial: [ayuno(75, 1)] }).acciones).not.toContain("ofrecer_fase_2");
    expect(dec({ lectura: ayuno(75, 0), historial: [ayuno(75, 1)] }, reglas).acciones).toContain("ofrecer_fase_2");
  });

  it("D28: una lectura de 0 → ErrorEntradaMotor", () => {
    expect(() => dec({ lectura: ayuno(0, 0) })).toThrow(ErrorEntradaMotor);
  });

  it("D29: mismo resultado con o sin la lectura actual en el historial; no modifica la entrada; resultado congelado", () => {
    const actual = ayuno(75, 0);
    const base = { paciente: paciente("FASE_1", true), lectura: actual };
    const historial = [ayuno(75, 1), ayuno(75, 2), ayuno(180, 3), ayuno(180, 4), ayuno(190, 5)];
    const sin = dec({ ...base, historial });
    const con = dec({ ...base, historial: [...historial, actual] });
    expect(con).toEqual(sin);

    const e = entrada({ evento: abierto(65, hoy("19:44")), lectura: lectura(75, null, AHORA), historial });
    const copia = structuredClone(e);
    const d = decidir(e);
    expect(e).toEqual(copia);
    expect(Object.isFrozen(d)).toBe(true);
    expect(Object.isFrozen(d.acciones)).toBe(true);
    expect(Object.isFrozen(d.mensajes)).toBe(true);
    expect(Object.isFrozen(d.cifrasPermitidas)).toBe(true);
    expect(Object.isFrozen(d.evento)).toBe(true);
    expect(Object.isFrozen(sin.patrones)).toBe(true);
  });

  it("D49: una lectura con fecha posterior a ahora → ErrorEntradaMotor", () => {
    const futura = lectura(110, "ayuno_al_despertar", new Date(AHORA.getTime() + 60 * 1000));
    expect(() => dec({ lectura: futura })).toThrow(ErrorEntradaMotor);
  });

  it("rechaza síntomas de alarma y señales que no están en la configuración", () => {
    expect(() => dec({ sintomas: { alarmaGlucosaAlta: ["dolor de cabeza"] } })).toThrow(ErrorEntradaMotor);
    expect(() =>
      dec({ sintomas: { senalesUrgencia: ["mareo" as unknown as SintomasEntrada["senalesUrgencia"][number]] } }),
    ).toThrow(ErrorEntradaMotor);
  });
});

describe("decidir: lecturas dentro de un evento (D34, D35)", () => {
  it("decidir calcula dentroDeEvento e ignora el que trae la lectura", () => {
    const conEvento = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(90, null, AHORA, false) });
    expect(conEvento.lecturaDentroDeEvento).toBe(true);
    const sinEvento = dec({ lectura: lectura(90, "ayuno_al_despertar", hoy("07:00"), true) });
    expect(sinEvento.lecturaDentroDeEvento).toBe(false);
    expect(sinEvento.categoria).toBe("dentro_de_meta");
  });

  it("D34: el 75 tomado dentro de un evento no cuenta al día siguiente para las lecturas bajas frecuentes", () => {
    const apertura = lectura(65, null, en(1, "06:50"));
    const e = eventoDe(abrirEvento(apertura));
    const d1 = dec({ ahora: en(1, "07:10"), evento: e, lectura: ayuno(75, 1, "07:10") });
    expect(d1).toMatchObject({ lecturaDentroDeEvento: true, categoria: null, patrones: null, acciones: COLACION_70_84 });
    const guardada = eventoDe(d1).lecturas[eventoDe(d1).lecturas.length - 1];
    expect(guardada.dentroDeEvento).toBe(true);

    const d2 = dec({ lectura: ayuno(75, 0), historial: [apertura, guardada, ayuno(75, 2)] });
    expect(d2.patrones?.lecturasBajas).toMatchObject({ activa: false, conteo: 2 });
    expect(d2.acciones).toEqual(["aumentar_carbohidratos_plato"]);
  });

  it("D35: 10 ayunos válidos más un 90 en ayuno dentro de un evento → el avance cuenta 10, no 11", () => {
    const evento = [lectura(65, null, en(10, "06:50")), lectura(90, "ayuno_al_despertar", en(10, "07:10"), true)];
    const d = dec({ lectura: ayuno(92, 0), historial: [...ayunos90(1, 9), ...evento, ...buenas2h()] });
    expect(d.patrones?.avance?.ayuno).toMatchObject({ total: 10, aFavor: 10 });
  });
});

describe("decidir: criterio de avance (D40–D43)", () => {
  it("D40: F1, 2 h de 120 con el criterio cumplido → reconocer el logro + oferta por avance", () => {
    const d = dec({ lectura: dosH(120, 0), historial: [...ayunos90(0, 10), ...buenas2h(1, 9)] });
    expect(d.acciones).toEqual(["reconocer_logro_mantener_patron", "ofrecer_fase_2_por_avance"]);
    expect(d.cifrasPermitidas).toEqual([120, 160, 100, 70, 140]);
  });

  it("D41: F1 sin medicamentos, ayuno 75 con lecturas bajas frecuentes y criterio cumplido → las dos ofertas", () => {
    const historial = [ayuno(75, 1), ayuno(75, 2), ...ayunos90(3, 7), ...buenas2h()];
    const d = dec({ lectura: ayuno(75, 0), historial });
    expect(d.acciones).toEqual(["aumentar_carbohidratos_plato", "ofrecer_fase_2", "ofrecer_fase_2_por_avance"]);
  });

  it("D42: con el criterio cumplido, una lectura sin momento o dentro de un evento no revisa el avance", () => {
    const historial = [...ayunos90(1, 10), ...buenas2h()];
    const sinMomento = dec({ lectura: lectura(150, null, AHORA), historial });
    expect(sinMomento.patrones).toBeNull();
    expect(sinMomento.acciones).not.toContain("ofrecer_fase_2_por_avance");
    const enEvento = dec({ evento: abierto(65, hoy("19:44")), lectura: ayuno(90, 0, "20:00"), historial });
    expect(enEvento.patrones).toBeNull();
    expect(enEvento.acciones).not.toContain("ofrecer_fase_2_por_avance");
  });

  it("D43: en Fase 2 y en Diagnóstico no se revisa el avance", () => {
    const historial = [...ayunos90(1, 9), ...buenas2h()];
    for (const f of ["FASE_2", "DIAGNOSTICO"] as const) {
      const d = dec({ paciente: paciente(f), lectura: ayuno(92, 0), historial });
      expect(d.patrones?.avance, f).toBeNull();
      expect(d.acciones, f).not.toContain("ofrecer_fase_2_por_avance");
    }
  });
});

describe("decidir: mensajes y pedido de dosis (D44–D48)", () => {
  it("D44: F1, ayuno 75 → sin mensajes de seguridad (el de 70–79 sigue pendiente)", () => {
    expect(dec({ lectura: ayuno(75, 0) }).mensajes).toEqual([]);
  });

  it("D45: con medicamentos, ayuno 75 + pide bajar la dosis → mensaje de pedido de dosis después de las acciones de la lectura", () => {
    const d = dec({ paciente: paciente("FASE_1", true), lectura: ayuno(75, 0), pideCambiarDosis: true });
    expect(d.mensajes).toEqual([PEDIDO_DOSIS]);
    expect(d.acciones).toEqual([
      "consultar_medico_pronto_valorar_dosis",
      "aumentar_carbohidratos_plato",
      "no_ajustar",
      "recomendar_consultar_medico",
    ]);
  });

  it("D46: 62 + pedido de dosis → primero el mensaje de hipoglucemia y después el del pedido", () => {
    const d = dec({ lectura: lectura(62, null, AHORA), pideCambiarDosis: true });
    expect(d.mensajes).toEqual([NIVEL_1, PEDIDO_DOSIS]);
    expect(d.acciones).toEqual(["aplicar_15_15", "no_ajustar", "recomendar_consultar_medico"]);
  });

  it("D47: urgencias + pedido de dosis → solo el mensaje de urgencias, sin las acciones del pedido", () => {
    const d = dec({ lectura: ayuno(110, 0), sintomas: { alarmaGlucosaAlta: ["vómito"] }, pideCambiarDosis: true });
    expect(d.mensajes).toEqual([URG_ALTA]);
    expect(d.acciones).toEqual(["urgencias", ALERTA]);
  });

  it("pedido de dosis sin lectura ni síntomas → caso pedido_dosis", () => {
    const d = dec({ pideCambiarDosis: true });
    expect(d).toMatchObject({ caso: "pedido_dosis", mensajes: [PEDIDO_DOSIS], acciones: ["no_ajustar", "recomendar_consultar_medico"] });
  });

  it("D48: 250 sin momento con otra de 245 hace 26 h → preguntar el momento; no se revisa el valor alto", () => {
    const d = dec({ lectura: lectura(250, null, AHORA), historial: [dosH(245, 1, "14:00")] });
    expect(d).toMatchObject({ categoria: "momento_no_indicado", patrones: null });
    expect(d.acciones).toEqual(["preguntar_momento_antes_de_interpretar"]);
  });
});

describe("decidir: casos fuera de la tabla", () => {
  it("urgencias de glucosa alta con un evento abierto: el evento se cierra como urgencias, con la alerta si no existe", () => {
    const d = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(75, null, AHORA), sintomas: { alarmaGlucosaAlta: ["vómito"] } });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", mensajes: [URG_ALTA], acciones: ["urgencias", ALERTA] });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", alertaCreada: true });
    expect(eventoDe(d).lecturas).toHaveLength(2);
  });

});

describe("decidir: señales de urgencia de hipoglucemia fuera del evento (D50–D57)", () => {
  it("D50 (1a): 2 h de 250 + desmayo, sin evento → urgencias de glucosa alta con alerta, sin evento", () => {
    const d = dec({ lectura: dosH(250, 0), sintomas: { senalesUrgencia: ["desmayo"] } });
    expect(d).toMatchObject({
      caso: "urgencias_glucosa_alta",
      mensajes: [URG_ALTA],
      acciones: ["urgencias", ALERTA],
      cifrasPermitidas: [250],
      evento: null,
      patrones: null,
    });
  });

  it("D51 (1a): ayuno 110 + confusión → urgencias de glucosa alta, nunca el mensaje de hipoglucemia", () => {
    const d = dec({ lectura: ayuno(110, 0), sintomas: { senalesUrgencia: ["confusion"] } });
    expect(d).toMatchObject({ caso: "urgencias_glucosa_alta", mensajes: [URG_ALTA], acciones: ["urgencias", ALERTA] });
    expect(d.mensajes).not.toContain(URG_HIPO);
  });

  it("D52 (1a): 2 h de 180 + no puede tragar → urgencias de glucosa alta y nada por la boca", () => {
    const d = dec({ lectura: dosH(180, 0), sintomas: { senalesUrgencia: ["no_puede_tragar"] } });
    expect(d).toMatchObject({
      caso: "urgencias_glucosa_alta",
      mensajes: [URG_ALTA],
      acciones: ["urgencias", "nada_por_la_boca", ALERTA],
    });
  });

  it("D53 (1b): sin lectura, desmayo + sed extrema → urgencias de hipoglucemia con alerta, sin evento", () => {
    const d = dec({ sintomas: { senalesUrgencia: ["desmayo"], alarmaGlucosaAlta: ["sed extrema"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: [ALERTA], evento: null });
  });

  it("D54 (1b): sin lectura, inconsciente + vómito → urgencias de hipoglucemia, nada por la boca y alerta", () => {
    const d = dec({ sintomas: { senalesUrgencia: ["inconsciente"], alarmaGlucosaAlta: ["vómito"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: ["nada_por_la_boca", ALERTA] });
  });

  it("D55 (2): ayuno 60 + desmayo, sin evento → 15-15 si puede tragar, evento abierto y cerrado como urgencias", () => {
    const d = dec({ lectura: ayuno(60, 0), sintomas: { senalesUrgencia: ["desmayo"] } });
    expect(d).toMatchObject({
      caso: "urgencias_hipo",
      mensajes: [URG_HIPO],
      acciones: ["aplicar_15_15_si_puede_tragar", ALERTA],
      cifrasPermitidas: [60, 70, 85],
    });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", quinceQuince: 1, alertaCreada: true });
    expect(eventoDe(d).lecturas.map((l) => l.valor)).toEqual([60]);
  });

  it("D55 (2): con no puede tragar o inconsciente, nada por la boca y sin 15-15", () => {
    for (const s of ["no_puede_tragar", "inconsciente"] as const) {
      const d = dec({ lectura: ayuno(60, 0), sintomas: { senalesUrgencia: [s] } });
      expect(d.acciones, s).toEqual(["nada_por_la_boca", ALERTA]);
      expect(eventoDe(d), s).toMatchObject({ estado: "urgencias", quinceQuince: 0 });
    }
  });

  it("D56 (2): evento abierto + control de 60 con desmayo → se cierra ese evento como urgencias, sin abrir otro", () => {
    const e = abierto(65, hoy("19:44"));
    const d = dec({ evento: e, lectura: lectura(60, null, AHORA), sintomas: { senalesUrgencia: ["desmayo"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: [ALERTA] });
    expect(eventoDe(d)).toMatchObject({ estado: "urgencias", abiertoEn: hoy("19:44"), alertaCreada: true });
    expect(eventoDe(d).lecturas).toHaveLength(2);
  });

  it("D57 (1a): evento abierto + control de 90 con desmayo → con evento abierto manda la hipoglucemia", () => {
    const d = dec({ evento: abierto(65, hoy("19:44")), lectura: lectura(90, null, AHORA), sintomas: { senalesUrgencia: ["desmayo"] } });
    expect(d).toMatchObject({ caso: "urgencias_hipo", mensajes: [URG_HIPO], acciones: [ALERTA] });
    expect(eventoDe(d).estado).toBe("urgencias");
  });
});
