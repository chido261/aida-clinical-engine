import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import type { IdMomento } from "../config/esquemas";
import {
  abrirEvento,
  hipoglucemiaConSenalesDeUrgencia,
  hipoglucemiaConSintomasDeAlarma,
  registrarControl,
  revisarSeguimiento,
  senalesDeUrgencia,
  sintomasConEventoAbierto,
  sintomasSinLectura,
  type DecisionHipo,
  type EventoHipo,
} from "./hipoglucemia";
import { ErrorEntradaMotor, type Lectura, type Reglas } from "./tipos";

// Casos H1–H16 de docs/revision/plan-etapa-2.md, con P7, P8 y la nota de la sección 3
// (paso 5). Las cifras son literales del documento a propósito.

// Minuto 0: 19-dic-2026, 8:00 en hora de México (UTC−6).
const BASE = new Date("2026-12-19T08:00:00-06:00").getTime();
const t = (min: number) => new Date(BASE + min * 60 * 1000);
const lectura = (
  valor: number,
  min: number,
  momento: IdMomento | null = "ayuno_al_despertar",
  dentroDeEvento = false,
): Lectura => ({ valor, momento, fecha: t(min), dentroDeEvento });
/** Lectura tomada con el evento abierto (los controles). */
const enEvento = (valor: number, min: number) => lectura(valor, min, "ayuno_al_despertar", true);

const COLACION_70_84 = ["colacion_proteina_carbohidrato_o_comida_proxima", "volver_a_medir_15_min"];
const RACHA_70_84 = ["medir_cada_15_min_hasta_85", "estar_acompanado_de_familiar"];
const ALERTA = "alerta_panel_asesor";
const AVISO = "pedir_nueva_medicion";

function evento(d: DecisionHipo): EventoHipo {
  if (d.evento === null) throw new Error("Se esperaba un evento");
  return d.evento;
}

/** Abre con la primera lectura y registra las demás como controles: [valor, minuto]. */
function secuencia(pasos: Array<[number, number]>, reglas: Reglas = REGLAS_V1): DecisionHipo[] {
  const [[v0, m0], ...resto] = pasos;
  const decisiones = [abrirEvento(lectura(v0, m0), reglas)];
  for (const [v, m] of resto) decisiones.push(registrarControl(evento(decisiones[decisiones.length - 1]), enEvento(v, m), reglas));
  return decisiones;
}
const ultima = (ds: DecisionHipo[]) => ds[ds.length - 1];

describe("hipoglucemia: abrir el evento (H1, H16)", () => {
  it("H1: 65 abre el evento con el 15-15 número 1 y el mensaje de nivel 1", () => {
    const d = abrirEvento(lectura(65, 0));
    expect(d.acciones).toEqual(["aplicar_15_15"]);
    expect(d.mensaje).toBe("seguridad_hipo_nivel_1");
    expect(d.cifrasPermitidas).toEqual([65, 70, 85]);
    expect(evento(d)).toMatchObject({
      estado: "abierto",
      abiertoEn: t(0),
      ultimaLecturaEn: t(0),
      quinceQuince: 1,
      controlesSeguidos70a84: 0,
      alertaCreada: false,
      avisosEnviados: 0,
    });
  });

  it("H1: pide la nueva medición a los 15 minutos", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    expect(revisarSeguimiento(e, t(14)).avisar).toBe(false);
    expect(revisarSeguimiento(e, t(15)).avisar).toBe(true);
  });

  it("53 abre el evento con el mensaje de nivel 2", () => {
    expect(abrirEvento(lectura(53, 0)).mensaje).toBe("seguridad_hipo_nivel_2");
  });

  it("una lectura de 70 o más no abre evento", () => {
    expect(() => abrirEvento(lectura(70, 0))).toThrow(ErrorEntradaMotor);
  });

  it("H16: con el evento cerrado, una lectura de 62 abre un evento nuevo con los contadores en cero", () => {
    const cerrado = evento(ultima(secuencia([[65, 0], [60, 15], [85, 30]])));
    expect(cerrado.estado).toBe("recuperado");
    expect(() => registrarControl(cerrado, lectura(62, 120))).toThrow(ErrorEntradaMotor);
    expect(evento(abrirEvento(lectura(62, 120)))).toMatchObject({
      estado: "abierto",
      abiertoEn: t(120),
      quinceQuince: 1,
      controlesSeguidos70a84: 0,
      alertaCreada: false,
    });
  });
});

describe("hipoglucemia: controles (H2–H10, H15)", () => {
  it("H2: 65 → 85 cierra como recuperado, con colación si no hay comida próxima", () => {
    const d = ultima(secuencia([[65, 0], [85, 15]]));
    expect(evento(d).estado).toBe("recuperado");
    expect(d.acciones).toEqual(["colacion_si_no_hay_comida_proxima"]);
    expect(d.mensaje).toBeNull();
  });

  it("H3: 65 → 84 y 65 → 70 siguen abiertos: colación o comida próxima y medir en 15 min", () => {
    for (const v of [84, 70]) {
      const d = ultima(secuencia([[65, 0], [v, 15]]));
      expect(evento(d).estado, String(v)).toBe("abierto");
      expect(d.acciones, String(v)).toEqual(COLACION_70_84);
    }
  });

  it("H4: 65 → 75 → 80, segundo control seguido de 70–84: medir cada 15 min, acompañado y alerta", () => {
    const d = ultima(secuencia([[65, 0], [75, 15], [80, 30]]));
    expect(d.acciones).toEqual([...RACHA_70_84, ALERTA]);
    expect(evento(d)).toMatchObject({ estado: "abierto", controlesSeguidos70a84: 2, alertaCreada: true });
  });

  it("H5: 65 → 75 → 80 → 82, sin una segunda alerta ni colación", () => {
    const d = ultima(secuencia([[65, 0], [75, 15], [80, 30], [82, 45]]));
    expect(d.acciones).toEqual(RACHA_70_84);
  });

  it("H6: 65 → 75 → 65 → 75, no son seguidos: sin alerta; el segundo 65 es el 15-15 número 2", () => {
    const ds = secuencia([[65, 0], [75, 15], [65, 30], [75, 45]]);
    expect(ds[2].acciones).toEqual(["repetir_15_15"]);
    expect(ds[2].mensaje).toBe("seguridad_hipo_nivel_1");
    expect(evento(ds[2]).quinceQuince).toBe(2);
    // El primer 70–84 después de un nuevo 15-15 vuelve a recibir la colación y los seguidos empiezan en 1.
    expect(ds[3].acciones).toEqual(COLACION_70_84);
    expect(evento(ds[3])).toMatchObject({ estado: "abierto", controlesSeguidos70a84: 1, alertaCreada: false });
  });

  it("colación una vez después de cada 15-15: 65 → 75 → 65 → 75 → 80, con alerta ya creada, no se repite", () => {
    const abierto = evento(ultima(secuencia([[65, 0], [75, 15]])));
    // Sin respuesta 30 min después del 75: se crea la alerta.
    const conAlerta = revisarSeguimiento(abierto, t(45));
    expect(conAlerta.acciones).toEqual([AVISO, ALERTA]);
    const d65 = registrarControl(evento(conAlerta), lectura(65, 50));
    const d75 = registrarControl(evento(d65), lectura(75, 65));
    const d80 = registrarControl(evento(d75), lectura(80, 80));
    expect(d75.acciones).toEqual(COLACION_70_84);
    expect(d80.acciones).toEqual(RACHA_70_84);
    expect(evento(d80).alertaCreada).toBe(true);
  });

  it("H7: 65 → 60 → 68, el control tras el segundo 15-15 sigue <70: urgencias", () => {
    const ds = secuencia([[65, 0], [60, 15], [68, 30]]);
    expect(ds[1].acciones).toEqual(["repetir_15_15"]);
    const d = ds[2];
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(d.acciones).toEqual([ALERTA]);
    expect(evento(d)).toMatchObject({ estado: "urgencias", alertaCreada: true });
  });

  it("H8: 65 → 75 → 65 → 69, sin ser seguidos: urgencias (se cuentan todos los 15-15 del evento)", () => {
    const d = ultima(secuencia([[65, 0], [75, 15], [65, 30], [69, 45]]));
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(evento(d).estado).toBe("urgencias");
  });

  it("urgencias no crea una segunda alerta si el evento ya tenía una", () => {
    const d = ultima(secuencia([[65, 0], [75, 15], [80, 30], [65, 45], [60, 60]]));
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(d.acciones).toEqual([]);
  });

  it("H9: 65 → 60 → 85 cierra como recuperado, sin urgencias", () => {
    const d = ultima(secuencia([[65, 0], [60, 15], [85, 30]]));
    expect(evento(d).estado).toBe("recuperado");
    expect(d.mensaje).toBeNull();
  });

  it("H10 (P8): 65 → 50 repite el 15-15 con el mensaje de nivel 2", () => {
    const d = ultima(secuencia([[65, 0], [50, 15]]));
    expect(d.acciones).toEqual(["repetir_15_15"]);
    expect(d.mensaje).toBe("seguridad_hipo_nivel_2");
    expect(evento(d).quinceQuince).toBe(2);
  });

  it("H15: una lectura <70 con el evento abierto es un control, no abre otro evento", () => {
    const d = ultima(secuencia([[65, 0], [62, 15]]));
    expect(evento(d)).toMatchObject({ estado: "abierto", abiertoEn: t(0), quinceQuince: 2 });
    expect(evento(d).lecturas).toHaveLength(2);
  });
});

describe("hipoglucemia: lecturas antes de los 15 minutos y sin momento", () => {
  it("65 → (5 min) 66 → (10 min) 68 no da urgencias: se registran sin contar como control", () => {
    const ds = secuencia([[65, 0], [66, 5], [68, 10]]);
    for (const d of ds.slice(1)) {
      expect(d.acciones).toEqual(["esperar_completar_15_min"]);
      expect(d.mensaje).toBeNull();
      expect(evento(d)).toMatchObject({ estado: "abierto", quinceQuince: 1 });
    }
    expect(evento(ds[2]).lecturas).toHaveLength(3);
    // A los 15 minutos de la apertura, el 68 sí es control: 15-15 número 2.
    const control = registrarControl(evento(ds[2]), lectura(68, 15));
    expect(control.acciones).toEqual(["repetir_15_15"]);
    expect(evento(control).quinceQuince).toBe(2);
  });

  it("antes de tiempo y menor de 54: solo esperar, con el mensaje de nivel 2; de 54 a 69, sin mensaje", () => {
    const d50 = ultima(secuencia([[65, 0], [50, 5]]));
    expect(d50.acciones).toEqual(["esperar_completar_15_min"]);
    expect(d50.mensaje).toBe("seguridad_hipo_nivel_2");
    expect(evento(d50)).toMatchObject({ estado: "abierto", quinceQuince: 1 });
    const d54 = ultima(secuencia([[65, 0], [54, 5]]));
    expect(d54.acciones).toEqual(["esperar_completar_15_min"]);
    expect(d54.mensaje).toBeNull();
  });

  it("la lectura antes de tiempo reinicia el reloj de \"sin respuesta\" (P7)", () => {
    const d = ultima(secuencia([[65, 0], [66, 5]]));
    expect(evento(d).ultimaLecturaEn).toEqual(t(5));
    expect(revisarSeguimiento(evento(d), t(15)).avisar).toBe(false);
    expect(revisarSeguimiento(evento(d), t(20)).avisar).toBe(true);
  });

  it("una lectura sin momento cuenta como control si ya pasaron 15 minutos", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    expect(registrarControl(e, lectura(90, 5, null)).acciones).toEqual(["esperar_completar_15_min"]);
    expect(evento(registrarControl(e, lectura(90, 15, null))).estado).toBe("recuperado");
  });
});

describe("hipoglucemia: síntomas y señales de urgencia (H11, H12)", () => {
  it("H11: síntomas sin lectura y puede medirse → pedir medición, sin evento", () => {
    expect(sintomasSinLectura({ puedeMedirse: true, senales: [] }, t(0))).toEqual({
      evento: null,
      acciones: ["pedir_medicion_inmediata"],
      mensaje: null,
      cifrasPermitidas: [70, 85],
    });
  });

  it("H11: no puede medirse → 15-15 que abre evento (número 1) con el mensaje de nivel 1", () => {
    const d = sintomasSinLectura({ puedeMedirse: false, senales: [] }, t(0));
    expect(d.acciones).toEqual(["aplicar_15_15"]);
    expect(d.mensaje).toBe("seguridad_hipo_nivel_1");
    expect(evento(d)).toMatchObject({ estado: "abierto", abiertoEn: t(0), ultimaLecturaEn: null, quinceQuince: 1 });
  });

  it("H11: con confusión, desmayo o convulsión → urgencias, con alerta aunque no haya evento", () => {
    for (const s of ["confusion", "desmayo", "convulsion"] as const) {
      const d = sintomasSinLectura({ puedeMedirse: true, senales: [s] }, t(0));
      expect(d.mensaje, s).toBe("seguridad_urgencias_hipo");
      expect(d.evento, s).toBeNull();
      expect(d.acciones, s).toEqual([ALERTA]);
    }
  });

  it("urgencias sin evento abierto también crea la alerta; nada por la boca si no puede tragar", () => {
    expect(senalesDeUrgencia(null, ["no_puede_tragar"]).acciones).toEqual(["nada_por_la_boca", ALERTA]);
    const cerrado = evento(ultima(secuencia([[65, 0], [85, 15]])));
    expect(senalesDeUrgencia(cerrado, ["desmayo"])).toMatchObject({
      evento: null,
      acciones: [ALERTA],
      mensaje: "seguridad_urgencias_hipo",
    });
  });

  it("H12: evento abierto y no puede tragar o inconsciente → urgencias y nada por la boca; se cierra con alerta", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    for (const s of ["no_puede_tragar", "inconsciente"] as const) {
      const d = senalesDeUrgencia(e, [s]);
      expect(d.mensaje, s).toBe("seguridad_urgencias_hipo");
      expect(d.acciones, s).toEqual(["nada_por_la_boca", ALERTA]);
      expect(evento(d), s).toMatchObject({ estado: "urgencias", alertaCreada: true });
    }
    expect(senalesDeUrgencia(e, ["desmayo"]).acciones).toEqual([ALERTA]);
  });

  it("después de urgencias no se envían más avisos", () => {
    const cerrado = evento(senalesDeUrgencia(evento(abrirEvento(lectura(65, 0))), ["desmayo"]));
    expect(revisarSeguimiento(cerrado, t(30))).toMatchObject({ avisar: false, acciones: [] });
  });
});

describe("hipoglucemia: seguimiento sin respuesta (H13, H14)", () => {
  /** Llama a revisarSeguimiento en cada minuto indicado, pasando el evento de una llamada a la siguiente. */
  function revisar(e: EventoHipo, minutos: number[]) {
    const salida: Array<ReturnType<typeof revisarSeguimiento>> = [];
    let actual = e;
    for (const m of minutos) {
      const r = revisarSeguimiento(actual, t(m));
      salida.push(r);
      actual = evento(r);
    }
    return salida;
  }

  it("H13: +15 aviso, +30 aviso y alerta, +45 aviso, +60 se cierra \"sin respuesta\" con la alerta abierta", () => {
    const [r15, r16, r30, r45, r60] = revisar(evento(abrirEvento(lectura(65, 0))), [15, 16, 30, 45, 60]);
    expect(r15).toMatchObject({ avisar: true, acciones: [AVISO] });
    expect(r16).toMatchObject({ avisar: false, acciones: [] });
    expect(r30).toMatchObject({ avisar: true, acciones: [AVISO, ALERTA] });
    expect(r45).toMatchObject({ avisar: true, acciones: [AVISO] });
    expect(r60).toMatchObject({ avisar: false, acciones: [] });
    expect(evento(r60)).toMatchObject({ estado: "sin_respuesta", alertaCreada: true });
  });

  it("H14 (P7): responde con 75 a los 25 min y el reloj vuelve a empezar", () => {
    const [r15] = revisar(evento(abrirEvento(lectura(65, 0))), [15]);
    const tras75 = evento(registrarControl(evento(r15), lectura(75, 25)));
    expect(tras75.avisosEnviados).toBe(0);
    const [r39, r40, r55, r84, r85] = revisar(tras75, [39, 40, 55, 84, 85]);
    expect(r39.avisar).toBe(false);
    expect(r40).toMatchObject({ avisar: true, acciones: [AVISO] });
    expect(r55).toMatchObject({ avisar: true, acciones: [AVISO, ALERTA] });
    expect(evento(r84).estado).toBe("abierto");
    expect(evento(r85).estado).toBe("sin_respuesta");
  });

  it("H14b (P7): evento abierto sin lectura, el reloj corre desde la apertura", () => {
    const e = evento(sintomasSinLectura({ puedeMedirse: false, senales: [] }, t(0)));
    expect(revisarSeguimiento(e, t(15)).avisar).toBe(true);
    expect(evento(revisarSeguimiento(e, t(60))).estado).toBe("sin_respuesta");
  });
});

describe("hipoglucemia: resultado y configuración", () => {
  it("no modifica el evento recibido y el resultado no se puede modificar", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    const copia = structuredClone(e);
    const d = registrarControl(e, lectura(75, 15));
    expect(e).toEqual(copia);
    expect(Object.isFrozen(d)).toBe(true);
    expect(Object.isFrozen(d.evento)).toBe(true);
    expect(Object.isFrozen(d.acciones)).toBe(true);
    expect(d.cifrasPermitidas).toEqual([75, 70, 85]);
  });

  it("la alerta que usa el motor existe en hipoglucemia.json", () => {
    expect(REGLAS_V1.hipoglucemia.control.dos_controles_seguidos_70_84.acciones).toContain(ALERTA);
  });

  it("el aviso devuelve la acción pedir_nueva_medicion solo cuando toca avisar", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    expect(revisarSeguimiento(e, t(10))).toMatchObject({ avisar: false, acciones: [] });
    expect(revisarSeguimiento(e, t(15))).toMatchObject({ avisar: true, acciones: [AVISO] });
  });

  it("obedece a la configuración: con 3 15-15 para urgencias, 65 → 60 → 68 todavía repite el 15-15", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as { hipoglucemia: { urgencias: { quince_quince_para_urgencias: number } } };
    copia.hipoglucemia.urgencias.quince_quince_para_urgencias = 3;
    const d = ultima(secuencia([[65, 0], [60, 15], [68, 30]], copia as unknown as Reglas));
    expect(d.acciones).toEqual(["repetir_15_15"]);
    expect(evento(d)).toMatchObject({ estado: "abierto", quinceQuince: 3 });
  });

  it("obedece a la configuración: con 3 controles seguidos, la alerta llega en el tercero", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as {
      hipoglucemia: { control: { dos_controles_seguidos_70_84: { controles: number } } };
    };
    copia.hipoglucemia.control.dos_controles_seguidos_70_84.controles = 3;
    const ds = secuencia([[65, 0], [75, 15], [80, 30], [82, 45]], copia as unknown as Reglas);
    expect(ds[2].acciones).toEqual([]);
    expect(ds[3].acciones).toEqual([...RACHA_70_84, ALERTA]);
  });

  it("obedece a la configuración: con el control a los 10 minutos, una lectura a los 10 sí cuenta", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as { hipoglucemia: { control: { a_los_minutos: number } } };
    copia.hipoglucemia.control.a_los_minutos = 10;
    const reglas = copia as unknown as Reglas;
    expect(ultima(secuencia([[65, 0], [90, 10]])).acciones).toEqual(["esperar_completar_15_min"]);
    expect(evento(ultima(secuencia([[65, 0], [90, 10]], reglas))).estado).toBe("recuperado");
  });
});

describe("hipoglucemia con síntomas de alarma de glucosa alta (paso 6, punto 1: D5, D30, D31)", () => {
  it("D5: 62 con vómito, sin evento → urgencias de hipoglucemia, 15-15 si puede tragar, evento abierto y cerrado, alerta", () => {
    const d = hipoglucemiaConSintomasDeAlarma(null, lectura(62, 0), []);
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(d.acciones).toEqual(["aplicar_15_15_si_puede_tragar", ALERTA]);
    expect(d.cifrasPermitidas).toEqual([62, 70, 85]);
    expect(evento(d)).toMatchObject({ estado: "urgencias", abiertoEn: t(0), quinceQuince: 1, alertaCreada: true });
    expect(evento(d).lecturas.map((l) => l.valor)).toEqual([62]);
  });

  it("D30: 62 con vómito y no puede tragar → nada por la boca, sin 15-15; evento cerrado como urgencias con alerta", () => {
    const d = hipoglucemiaConSintomasDeAlarma(null, lectura(62, 0), ["no_puede_tragar"]);
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(d.acciones).toEqual(["nada_por_la_boca", ALERTA]);
    expect(evento(d)).toMatchObject({ estado: "urgencias", quinceQuince: 0, alertaCreada: true });
  });

  it("D31: evento abierto con alerta + control de 60 con dolor en el pecho → urgencias, 15-15 si puede tragar, sin segunda alerta", () => {
    const conAlerta = evento(ultima(secuencia([[65, 0], [75, 15], [80, 30]])));
    expect(conAlerta.alertaCreada).toBe(true);
    const d = hipoglucemiaConSintomasDeAlarma(conAlerta, enEvento(60, 45), []);
    expect(d.mensaje).toBe("seguridad_urgencias_hipo");
    expect(d.acciones).toEqual(["aplicar_15_15_si_puede_tragar"]);
    expect(evento(d)).toMatchObject({ estado: "urgencias", abiertoEn: t(0), quinceQuince: 2, alertaCreada: true });
    expect(evento(d).lecturas).toHaveLength(4);
  });

  it("después de estas urgencias no se envían más avisos", () => {
    const e = evento(hipoglucemiaConSintomasDeAlarma(null, lectura(62, 0), []));
    expect(revisarSeguimiento(e, t(15))).toMatchObject({ avisar: false, acciones: [] });
  });

  it("una lectura de 70 o más no es hipoglucemia: lanza ErrorEntradaMotor", () => {
    expect(() => hipoglucemiaConSintomasDeAlarma(null, lectura(70, 0), [])).toThrow(ErrorEntradaMotor);
  });

  it("no modifica el evento recibido", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    const copia = structuredClone(e);
    hipoglucemiaConSintomasDeAlarma(e, enEvento(60, 15), []);
    expect(e).toEqual(copia);
  });
});

describe("síntomas de baja sin lectura con un evento abierto (paso 6, punto 6: D37, D38)", () => {
  it("D37: puede medirse → pedir la medición; el evento no cambia", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    const d = sintomasConEventoAbierto(e, { puedeMedirse: true, senales: [] }, t(10));
    expect(d.acciones).toEqual(["pedir_medicion_inmediata"]);
    expect(d.mensaje).toBeNull();
    expect(d.evento).toEqual(e);
  });

  it("D38: no puede medirse → repetir el 15-15, que cuenta como uno más; después, un control de 65 da urgencias", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    const d = sintomasConEventoAbierto(e, { puedeMedirse: false, senales: [] }, t(10));
    expect(d.acciones).toEqual(["repetir_15_15"]);
    expect(d.mensaje).toBe("seguridad_hipo_nivel_1");
    expect(evento(d)).toMatchObject({ estado: "abierto", quinceQuince: 2 });
    const control = registrarControl(evento(d), enEvento(65, 25));
    expect(control.mensaje).toBe("seguridad_urgencias_hipo");
    expect(evento(control).estado).toBe("urgencias");
  });

  it("respuesta c: reinicia los 15 minutos del control y los seguidos de 70–84; el reloj de \"sin respuesta\" no cambia", () => {
    const e = evento(ultima(secuencia([[65, 0], [75, 15]])));
    expect(e.controlesSeguidos70a84).toBe(1);
    const d = sintomasConEventoAbierto(e, { puedeMedirse: false, senales: [] }, t(20));
    expect(evento(d)).toMatchObject({
      referenciaControlEn: t(20),
      controlesSeguidos70a84: 0,
      ultimaLecturaEn: t(15),
      avisosEnviados: e.avisosEnviados,
    });
    // Una lectura a los 30 (10 min después del 15-15) todavía no cuenta como control.
    expect(registrarControl(evento(d), enEvento(90, 30)).acciones).toEqual(["esperar_completar_15_min"]);
    // A los 35 sí: el 90 cierra el evento.
    expect(evento(registrarControl(evento(d), enEvento(90, 35))).estado).toBe("recuperado");
    // P7: el aviso sigue contando desde la última lectura (minuto 15), no desde el 15-15.
    expect(revisarSeguimiento(evento(d), t(30)).avisar).toBe(true);
  });

  it("con señales de urgencia (desmayo, no puede tragar) → urgencias y el evento se cierra", () => {
    const e = evento(abrirEvento(lectura(65, 0)));
    const desmayo = sintomasConEventoAbierto(e, { puedeMedirse: false, senales: ["desmayo"] }, t(10));
    expect(desmayo.mensaje).toBe("seguridad_urgencias_hipo");
    expect(evento(desmayo).estado).toBe("urgencias");
    const tragar = sintomasConEventoAbierto(e, { puedeMedirse: false, senales: ["no_puede_tragar"] }, t(10));
    expect(tragar.acciones).toEqual(["nada_por_la_boca", ALERTA]);
  });

  it("con el evento cerrado lanza ErrorEntradaMotor (sin evento abierto se usa sintomasSinLectura)", () => {
    const cerrado = evento(ultima(secuencia([[65, 0], [85, 15]])));
    expect(() => sintomasConEventoAbierto(cerrado, { puedeMedirse: true, senales: [] }, t(30))).toThrow(ErrorEntradaMotor);
  });

  it("obedece a la configuración: sin alerta en las urgencias con síntomas de glucosa alta", () => {
    const copia = structuredClone(REGLAS_V1) as unknown as {
      hipoglucemia: { urgencias: { con_sintomas_de_glucosa_alta: { crea_alerta: boolean } } };
    };
    copia.hipoglucemia.urgencias.con_sintomas_de_glucosa_alta.crea_alerta = false;
    const d = hipoglucemiaConSintomasDeAlarma(null, lectura(62, 0), [], copia as unknown as Reglas);
    expect(d.acciones).toEqual(["aplicar_15_15_si_puede_tragar"]);
    expect(evento(d).alertaCreada).toBe(false);
  });
});

describe("lectura menor de 70 con una señal de urgencia, sin evento (paso 6, punto 2)", () => {
  it("confusión, desmayo o convulsión → 15-15 si puede tragar; evento abierto y cerrado como urgencias, con alerta", () => {
    for (const s of ["confusion", "desmayo", "convulsion"] as const) {
      const d = hipoglucemiaConSenalesDeUrgencia(lectura(60, 0), [s]);
      expect(d.mensaje, s).toBe("seguridad_urgencias_hipo");
      expect(d.acciones, s).toEqual(["aplicar_15_15_si_puede_tragar", ALERTA]);
      expect(evento(d), s).toMatchObject({ estado: "urgencias", quinceQuince: 1, alertaCreada: true });
    }
  });

  it("no puede tragar o inconsciente → nada por la boca, sin 15-15", () => {
    for (const s of ["no_puede_tragar", "inconsciente"] as const) {
      const d = hipoglucemiaConSenalesDeUrgencia(lectura(60, 0), [s]);
      expect(d.acciones, s).toEqual(["nada_por_la_boca", ALERTA]);
      expect(evento(d).quinceQuince, s).toBe(0);
    }
  });

  it("sin señales o con una lectura de 70 o más → ErrorEntradaMotor", () => {
    expect(() => hipoglucemiaConSenalesDeUrgencia(lectura(60, 0), [])).toThrow(ErrorEntradaMotor);
    expect(() => hipoglucemiaConSenalesDeUrgencia(lectura(70, 0), ["desmayo"])).toThrow(ErrorEntradaMotor);
  });
});
