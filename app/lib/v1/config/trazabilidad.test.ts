import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "./cargar";
import type { Fuente } from "./esquemas";

// Trazabilidad: todo valor de config/clinica/v1/*.json debe salir, literal,
// de docs/v1/reglas-clinicas-v1.md. Si alguien cambia el documento o el JSON sin
// cambiar el otro, esta prueba falla y dice qué no coincide.

const RUTA_DOC = "docs/v1/reglas-clinicas-v1.md";
const texto = readFileSync(RUTA_DOC, "utf8");
const SECCION_FASES = "Fases y protocolos";

/** Secciones del documento: título "## ..." → contenido hasta el siguiente "## ". */
function secciones(doc: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const bloque of doc.split(/^## /m).slice(1)) {
    const fin = bloque.indexOf("\n");
    mapa.set(bloque.slice(0, fin).trim(), bloque.slice(fin + 1));
  }
  return mapa;
}

/** Recorre la configuración y junta cada { seccion, cita } con su ruta en el JSON. */
function fuentes(valor: unknown, ruta = "fases.json"): Array<Fuente & { ruta: string }> {
  if (valor === null || typeof valor !== "object") return [];
  const obj = valor as Record<string, unknown>;
  const propias =
    typeof obj.seccion === "string" && typeof obj.cita === "string"
      ? [{ ruta, seccion: obj.seccion, cita: obj.cita }]
      : [];
  return propias.concat(Object.entries(obj).flatMap(([k, v]) => fuentes(v, `${ruta}.${k}`)));
}

/** Cada archivo de config/clinica/v1 con su parte de REGLAS_V1. */
const ARCHIVOS: Array<[string, unknown]> = [
  ["fases.json.fases", REGLAS_V1.fases],
  ["lecturas.json", REGLAS_V1.lecturas],
  ["patrones.json", REGLAS_V1.patrones],
  ["hipoglucemia.json", REGLAS_V1.hipoglucemia],
  ["glucosa-alta.json", REGLAS_V1.glucosaAlta],
  ["fruta.json", REGLAS_V1.fruta],
  ["plato.json", REGLAS_V1.plato],
  ["notificaciones.json", REGLAS_V1.notificaciones],
  ["principios.json", REGLAS_V1.principios],
  ["medicamentos.json", REGLAS_V1.medicamentos],
];
const todasLasFuentes = () => ARCHIVOS.flatMap(([nombre, datos]) => fuentes(datos, nombre));

function citasQueNoCoinciden(doc: string): string[] {
  const mapa = secciones(doc);
  return todasLasFuentes().flatMap(({ ruta, seccion, cita }) => {
    const contenido = mapa.get(seccion);
    if (contenido === undefined) return [`${ruta}: no existe la sección "## ${seccion}"`];
    if (!contenido.includes(cita)) return [`${ruta}: la cita no aparece literal en "## ${seccion}": "${cita}"`];
    return [];
  });
}

/** Filas de datos de la tabla de fases (sin encabezado ni separador), como celdas. */
function filasTablaFases(doc: string): Array<{ linea: string; celdas: string[] }> {
  const contenido = secciones(doc).get(SECCION_FASES) ?? "";
  return contenido
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|"))
    .slice(2)
    .map((linea) => ({ linea, celdas: linea.split("|").slice(1, -1).map((c) => c.trim()) }));
}

function leer(celda: string, patron: RegExp, campo: string): RegExpMatchArray {
  const m = celda.match(patron);
  if (!m) throw new Error(`Tabla de fases, columna "${campo}": formato no reconocido "${celda}"`);
  return m;
}

/** Interpreta una fila de la tabla con la misma forma que usa fases.json. */
function interpretarFila(celdas: string[]) {
  const [nombre, duracion, protocolo, ayuno, dosHoras, medicamentos] = celdas;
  const rango = leer(ayuno, /^(\d+)–(\d+)$/, "Meta en ayuno");
  const med =
    medicamentos === "Sin cambios. Solo se registran."
      ? { criterio: "solo_registro" }
      : /^Reducción de al menos (\d+)%$/.test(medicamentos)
        ? { criterio: "reduccion_minima", pct: Number(leer(medicamentos, /(\d+)%/, "Medicamentos")[1]) }
        : {
            criterio: "dosis_restante_maxima",
            pct: Number(leer(medicamentos, /^Quedar con (\d+)% o menos de la dosis inicial$/, "Medicamentos")[1]),
          };
  return {
    nombre,
    duracion_dias:
      duracion === "Variable, según el avance de cada paciente"
        ? null
        : Number(leer(duracion, /^(\d+) días$/, "Duración")[1]),
    protocolo: Number(leer(protocolo, /^Protocolo (\d+)$/, "Protocolo")[1]),
    meta_ayuno: { min: Number(rango[1]), max: Number(rango[2]) },
    meta_2h_max: Number(leer(dosHoras, /^(\d+) o menos$/, "Meta 2 h")[1]),
    medicamentos: med,
    textoMedicamentos: medicamentos,
  };
}

/** Frases armadas con las cifras del JSON que no aparecen en la sección indicada. */
function frasesQueFaltan(seccion: string, frases: string[]): string[] {
  const contenido = secciones(texto).get(seccion) ?? "";
  return frases.filter((f) => !contenido.includes(f));
}

describe("trazabilidad: citas de config/clinica/v1 contra reglas-clinicas-v1.md", () => {
  it("cada cita aparece literal en su sección del documento", () => {
    const errores = citasQueNoCoinciden(texto);
    expect(errores, `Citas que no coinciden con ${RUTA_DOC}:\n${errores.join("\n")}`).toEqual([]);
  });

  it("la tabla de fases tiene las mismas fases, en el mismo orden, que fases.json", () => {
    const nombresDoc = filasTablaFases(texto).map((f) => f.celdas[0]);
    expect(nombresDoc, "Fases en la tabla de 'Fases y protocolos'").toEqual(REGLAS_V1.fases.map((f) => f.nombre));
  });

  describe.each(REGLAS_V1.fases.map((f) => [f.id, f] as const))("ficha %s", (id, fase) => {
    it("coincide con su fila de la tabla de fases", () => {
      const fila = filasTablaFases(texto).find((f) => f.celdas[0] === fase.nombre);
      expect(fila, `No hay fila "${fase.nombre}" en la tabla de fases`).toBeDefined();
      const doc = interpretarFila(fila!.celdas);

      const m = fase.medicamentos;
      const config = {
        nombre: fase.nombre,
        duracion_dias: fase.duracion_dias,
        protocolo: fase.protocolo,
        meta_ayuno: { min: fase.meta_ayuno.min, max: fase.meta_ayuno.max },
        meta_2h_max: fase.meta_2h.max,
        medicamentos:
          m.criterio === "solo_registro"
            ? { criterio: m.criterio }
            : m.criterio === "reduccion_minima"
              ? { criterio: m.criterio, pct: m.reduccion_minima_pct }
              : { criterio: m.criterio, pct: m.dosis_restante_maxima_pct },
        textoMedicamentos: m.fuente.cita,
      };
      expect(config, `${id}: fases.json ("+ Received") no coincide con la tabla del documento ("- Expected")`).toEqual(doc);
      expect(fase.fuente.cita, `${id}: la cita de la ficha debe ser la fila completa`).toBe(fila!.linea);
    });

    it("la meta 2 h incluye su máximo, como dice \"o menos\"", () => {
      expect(fase.meta_2h.incluye_max).toBe(true);
    });
  });

  it("los extremos de la meta en ayuno coinciden con la frase del documento", () => {
    const [diag, f1, f2] = REGLAS_V1.fases;
    expect(diag.meta_ayuno).toEqual(f1.meta_ayuno);
    const frase =
      `Las metas en ayuno incluyen ambos extremos: ${f1.meta_ayuno.min} y ${f1.meta_ayuno.max} en Diagnóstico y Fase 1; ` +
      `${f2.meta_ayuno.min} y ${f2.meta_ayuno.max} en Fase 2.`;
    expect(secciones(texto).get(SECCION_FASES), "Frase de extremos de la meta en ayuno").toContain(frase);
    for (const f of REGLAS_V1.fases) expect(f.meta_ayuno.incluye_extremos, f.id).toBe(true);
  });

  it("las cifras del avance de FASE_1 coinciden con el texto del documento", () => {
    const a = REGLAS_V1.fases.find((f) => f.id === "FASE_1")!.avance!;
    const seccion = secciones(texto).get(SECCION_FASES) ?? "";
    const frases = [
      `evaluados en los últimos ${a.ventana_dias} días`,
      `por debajo de ${a.ayuno.menor_que} mg/dL en al menos ${a.ayuno.pct_minimo}% de los ayunos, con un mínimo de ${a.ayuno.minimo_lecturas} ayunos registrados.`,
      `en al menos ${a.dos_horas.pct_minimo}% de las mediciones.`,
      `cuentan a favor las lecturas de ${a.dos_horas.a_favor.min} a ${a.dos_horas.a_favor.max} y en contra las mayores de ${a.dos_horas.a_favor.max}.`,
      `Las hipoglucemias (lecturas menores de ${REGLAS_V1.hipoglucemia.inicio.menor_que} mg/dL) se excluyen del criterio de avance, en ayuno y en 2 horas: no cuentan a favor ni en contra, ni para el mínimo de ${a.ayuno.minimo_lecturas} lecturas.`,
      `Se necesitan al menos ${a.dos_horas.minimo_lecturas} mediciones de 2 horas en los últimos ${a.ventana_dias} días; con menos, este criterio no se evalúa.`,
      `reducción de al menos ${a.medicamentos.reduccion_minima_pct}% confirmada por su médico.`,
    ];
    const faltan = frases.filter((f) => !seccion.includes(f));
    expect(faltan, `Cifras del avance que no aparecen en "## ${SECCION_FASES}":\n${faltan.join("\n")}`).toEqual([]);
    expect(a.dos_horas.a_favor.incluye_extremos).toBe(true);
  });

  it("las hipoglucemias se excluyen del avance, en ayuno y en 2 h, sin dejar lecturas sin clasificar", () => {
    const a = REGLAS_V1.fases.find((f) => f.id === "FASE_1")!.avance!;
    expect(a.ayuno.excluye_hipoglucemias).toBe(true);
    expect(a.ayuno.con_menos_no_se_evalua).toBe(true);
    expect(a.ayuno.solo_primero_del_dia).toBe(true);
    const faltan = frasesQueFaltan(SECCION_FASES, [
      `Con menos de ${a.ayuno.minimo_lecturas} ayunos válidos, el criterio de ayuno no se evalúa y AIDA todavía no ofrece la Fase 2 por el criterio de avance.`,
      "Si hay más de una lectura de ayuno al despertar en el mismo día, solo cuenta la primera.",
    ]);
    expect(faltan).toEqual([]);
    expect(a.dos_horas.excluye_hipoglucemias).toBe(true);
    expect(a.ayuno.minimo_lecturas, "la frase usa un solo mínimo para ayuno y 2 h").toBe(a.dos_horas.minimo_lecturas);
    expect(a.dos_horas.a_favor.min, "a partir del umbral de hipoglucemia, 2 h cuenta a favor").toBe(
      REGLAS_V1.hipoglucemia.inicio.menor_que,
    );
  });
});

const SECCION_MEDICIONES = "Mediciones y listas de alimentos";
const SECCION_RANGOS = "Rangos meta y respuesta a lecturas";

// Nombre de cada momento tal como aparece en la lista de los 6 momentos del documento.
const NOMBRE_MOMENTO_EN_DOC: Record<string, string> = {
  ayuno_al_despertar: "ayuno",
  dos_horas_despues_desayuno: "2 horas después del desayuno",
  antes_de_comer: "antes de comer",
  dos_horas_despues_comida: "2 horas después de comer",
  antes_de_cenar: "antes de cenar",
  dos_horas_despues_cena: "2 horas después de cenar",
};

describe("trazabilidad: lecturas.json", () => {
  const l = REGLAS_V1.lecturas;
  const respuesta = <I extends (typeof l.respuestas)[number]["id"]>(id: I) =>
    l.respuestas.find((r) => r.id === id) as Extract<(typeof l.respuestas)[number], { id: I }>;

  it("el plan diario sigue la lista de momentos del documento, en orden", () => {
    const nombres = l.plan_diario.momentos.map((m) => NOMBRE_MOMENTO_EN_DOC[m] ?? `¿${m}?`);
    const lista = `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}.`;
    const n = l.plan_diario.momentos.length;
    const faltan = frasesQueFaltan(SECCION_MEDICIONES, [
      `Los ${n} momentos de Fase 1:** ${lista}`,
      `La Fase 1 empieza con ${n} mediciones al día`,
      `sigue el mismo plan de ${n} mediciones al día que la Fase 1`,
    ]);
    expect(faltan, `Plan diario que no coincide con "## ${SECCION_MEDICIONES}":\n${faltan.join("\n")}`).toEqual([]);
    expect([...l.plan_diario.fases]).toEqual(["DIAGNOSTICO", "FASE_1"]);
  });

  it("solo el ayuno al despertar cuenta para avance entre los momentos con meta en ayuno", () => {
    const conAvance = l.momentos.filter((m) => m.interpreta_con === "meta_ayuno" && m.cuenta_para_avance);
    expect(conAvance.map((m) => m.id)).toEqual(["ayuno_al_despertar"]);
    const sinGrupo = l.momentos.filter((m) => m.interpreta_con === "meta_ayuno" && m.grupo_patrones === null);
    expect(sinGrupo.map((m) => m.id)).toEqual(["antes_de_comer", "antes_de_cenar"]);
  });

  it("las cifras de antes de dormir, 70–79 y caminata coinciden con el documento", () => {
    const baja = respuesta("en_rango_baja");
    const caminata = respuesta("dos_horas_arriba_de_meta").caminata_minutos;
    const d = l.antes_de_dormir;
    const faltan = frasesQueFaltan(SECCION_RANGOS, [
      `irse a dormir por debajo de ${d.dormir_menor_que} mg/dL y, si está arriba, sugiere un paseo de ${d.caminata_minutos} minutos.`,
      `Una lectura de ${d.dormir_menor_que} mg/dL o más antes de dormir se considera arriba.`,
      `| ${baja.min}–${baja.max} mg/dL | En rango, pero baja:`,
      `En Diagnóstico, la respuesta a una lectura de ${baja.min}–${baja.max} mg/dL es la misma que en Fase 1.`,
      `Sugerir caminar ${caminata.min}–${caminata.max} minutos si es seguro`,
    ]);
    expect(faltan, `Cifras que no coinciden con "## ${SECCION_RANGOS}":\n${faltan.join("\n")}`).toEqual([]);
    expect(baja.acciones_por_fase.DIAGNOSTICO, "Diagnóstico responde igual que Fase 1 a 70–79").toEqual(
      baja.acciones_por_fase.FASE_1,
    );
  });

  it("70–79 queda pegado a la meta en ayuno de cada fase, sin huecos", () => {
    const baja = respuesta("en_rango_baja");
    for (const f of REGLAS_V1.fases) {
      expect(baja.max + 1, `${f.id}: el máximo de 70–79 más 1 debe ser el mínimo de la meta en ayuno`).toBe(
        f.meta_ayuno.min,
      );
    }
  });
});

describe("trazabilidad: patrones.json", () => {
  const p = REGLAS_V1.patrones;
  const baja = REGLAS_V1.lecturas.respuestas.find((r) => r.id === "en_rango_baja") as { min: number; max: number };

  it("las cifras de los patrones coinciden con el documento", () => {
    const lb = p.lecturas_bajas_frecuentes;
    const cb = p.caida_brusca;
    const t = p.tendencia;
    const faltanFases = frasesQueFaltan(SECCION_FASES, [
      `${lb.minimo_lecturas} o más lecturas en ayuno de ${lb.min}–${lb.max} mg/dL en ${lb.ventana_dias} días.`,
      `si el promedio en ayuno de los ${cb.promedio_ventana_dias} días anteriores era de ${cb.promedio_previo_minimo} mg/dL o más y aparece una lectura de ${cb.lectura.min}–${cb.lectura.max},`,
      `el promedio requiere al menos ${cb.promedio_minimo_lecturas} ayunos en esos ${cb.promedio_ventana_dias} días.`,
      `compara con la semana anterior (${p.comparacion_semanal.dias} días)`,
    ]);
    const faltanRangos = frasesQueFaltan(SECCION_RANGOS, [
      `el promedio de los ${t.ventana_dias} días anteriores del mismo tipo (ayuno con ayuno, 2 horas con 2 horas), si hay al menos ${t.minimo_lecturas} lecturas.`,
    ]);
    const faltan = [...faltanFases, ...faltanRangos];
    expect(faltan, `Cifras de patrones que no aparecen en el documento:\n${faltan.join("\n")}`).toEqual([]);
  });

  it("las lecturas bajas frecuentes y la caída brusca usan el mismo rango 70–79 que lecturas.json", () => {
    const lb = p.lecturas_bajas_frecuentes;
    expect({ min: lb.min, max: lb.max }).toEqual({ min: baja.min, max: baja.max });
    expect({ min: p.caida_brusca.lectura.min, max: p.caida_brusca.lectura.max }).toEqual({
      min: baja.min,
      max: baja.max,
    });
  });

  it("los grupos de patrones existen en los momentos de lecturas.json", () => {
    const grupos = new Set(REGLAS_V1.lecturas.momentos.map((m) => m.grupo_patrones));
    for (const g of [...p.tendencia.grupos, p.lecturas_bajas_frecuentes.grupo, p.caida_brusca.grupo]) {
      expect(grupos.has(g), `grupo ${g}`).toBe(true);
    }
  });

  it("un ayuno por día, hipoglucemias fuera y promedio redondeado: campos y frases del documento", () => {
    const lb = p.lecturas_bajas_frecuentes;
    const cb = p.caida_brusca;
    const t = p.tendencia;
    expect([lb.solo_primero_del_dia, cb.solo_primero_del_dia, t.ayuno_solo_primero_del_dia]).toEqual([true, true, true]);
    expect([lb.excluye_hipoglucemias, cb.excluye_hipoglucemias, t.excluye_hipoglucemias]).toEqual([true, true, true]);
    expect(t.promedio_en_mensaje).toBe("redondeado_al_entero");
    const hipo = REGLAS_V1.hipoglucemia.inicio.menor_que;
    const faltan = [
      ...frasesQueFaltan(SECCION_FASES, [
        `En las lecturas bajas frecuentes, la caída brusca y la tendencia en ayuno también cuenta solo la primera lectura de ayuno al despertar de cada día, y las hipoglucemias (lecturas menores de ${hipo} mg/dL) no entran en los conteos ni en los promedios.`,
      ]),
      ...frasesQueFaltan(SECCION_RANGOS, [
        "Cuando AIDA menciona el promedio, lo redondea al entero más cercano.",
        `Las hipoglucemias (lecturas menores de ${hipo} mg/dL) no entran en el promedio.`,
      ]),
    ];
    expect(faltan).toEqual([]);
  });
});

const SECCION_HIPO = "Hipoglucemia";
const SECCION_ALTA = "Glucosa alta";
const SECCION_NOTIF = "Notificaciones clínicas";

/** "a, b, c y d" o "a, b, c o d", como se escriben las listas en el documento. */
const listaEnDoc = (items: readonly string[], conector: "y" | "o") =>
  `${items.slice(0, -1).join(", ")} ${conector} ${items[items.length - 1]}`;

describe("trazabilidad: hipoglucemia.json", () => {
  const h = REGLAS_V1.hipoglucemia;
  const [n1, n2] = h.niveles;
  const [, medio] = h.control.tramos;
  const ini = h.inicio.menor_que;
  const rec = h.control.recuperado_desde;

  it("las cifras de umbrales, 15-15 y control coinciden con la sección Hipoglucemia", () => {
    const r = h.regla_15_15;
    const o = r.opciones;
    const faltan = frasesQueFaltan(SECCION_HIPO, [
      `Toda lectura menor de ${ini} mg/dL activa el protocolo 15-15 de inmediato, con o sin síntomas leves (${h.inicio.sintomas_leves.join(", ")}).`,
      `Tomar ${r.carbohidrato_g} g de carbohidrato de absorción rápida.`,
      `Opciones: ${o.slice(0, -1).join(", ")}, o ${o[o.length - 1]}`,
      `Esperar ${r.esperar_minutos} minutos y volver a medir.`,
      `Si sigue por debajo de ${ini}, repetir`,
      `Ya recuperado (${rec} o más)`,
      `**Menos de ${ini}:** repetir el 15-15.`,
      `**${medio.min} a ${medio.max}:** todavía no está recuperado.`,
      `volver a medir en ${h.control.a_los_minutos} minutos. El evento sigue abierto.`,
      `**${medio.min} a ${medio.max} en 2 controles seguidos:** AIDA recomienda seguir midiendo cada ${h.control.a_los_minutos} minutos hasta llegar a ${rec},`,
      `**${rec} o más:** recuperado; se cierra el evento.`,
      `Si vuelve a bajar de ${ini} en cualquier control, se aplica de nuevo el 15-15.`,
      `El umbral de recuperado (${rec} mg/dL) es distinto del umbral de inicio (${ini} mg/dL)`,
      `El rango seguro para cerrar el evento es ${rec} mg/dL o más.`,
      `si la glucosa no sube de ${ini} después de repetir.`,
      `después del segundo 15-15 sigue por debajo de ${ini}.`,
      `**Menos de ${n2.menor_que} mg/dL:** hipoglucemia nivel 2, con un mensaje más firme`,
      `pide la nueva medición a los ${h.seguimiento.primer_aviso_minutos} minutos`,
      `pacientes con ${listaEnDoc(h.riesgo_mayor.medicamentos, "o")}.`,
    ]);
    expect(faltan, `Cifras de hipoglucemia que no aparecen en "## ${SECCION_HIPO}":\n${faltan.join("\n")}`).toEqual([]);
  });

  it("los niveles coinciden con la tabla de respuesta a lecturas", () => {
    const faltan = frasesQueFaltan(SECCION_RANGOS, [
      `| Menos de ${n2.menor_que} mg/dL | Hipoglucemia nivel 2:`,
      `| ${n1.min}–${n1.max} mg/dL | Hipoglucemia nivel 1:`,
    ]);
    expect(faltan, `Niveles que no aparecen en "## ${SECCION_RANGOS}":\n${faltan.join("\n")}`).toEqual([]);
  });

  it("el seguimiento coincide con Notificaciones clínicas", () => {
    const s = h.seguimiento;
    const faltan = frasesQueFaltan(SECCION_NOTIF, [
      `a los ${s.primer_aviso_minutos} minutos de reportar una lectura menor de ${ini}, AIDA pide la nueva medición.`,
      `El aviso se repite cada ${s.repetir_cada_minutos} minutos. Si el paciente no responde a ${s.sin_respuesta.avisos_para_alerta} avisos (${s.sin_respuesta.minutos_para_alerta} minutos)`,
      `A la hora sin respuesta, el evento se cierra como "sin respuesta" y la alerta queda abierta.`,
    ]);
    expect(faltan, `Seguimiento que no aparece en "## ${SECCION_NOTIF}":\n${faltan.join("\n")}`).toEqual([]);
    // "2 avisos (30 minutos)" y "a la hora": las cuentas deben cuadrar con los minutos del aviso.
    expect(s.sin_respuesta.avisos_para_alerta * s.repetir_cada_minutos).toBe(s.sin_respuesta.minutos_para_alerta);
    expect(s.sin_respuesta.cerrar_evento_a_los_minutos, "\"a la hora\" = 60 minutos").toBe(60);
  });

  it("el umbral de inicio coincide con el límite inferior de 70–79 en lecturas.json", () => {
    const baja = REGLAS_V1.lecturas.respuestas.find((r) => r.id === "en_rango_baja") as { min: number };
    expect(ini).toBe(baja.min);
  });

  it("control antes de tiempo, colación, una alerta por evento y cierre por urgencias coinciden con el documento", () => {
    const c = h.control;
    const u = h.urgencias;
    expect(c.antes_de_tiempo.cuenta_como_control).toBe(false);
    expect(c.colacion_70_84_una_vez_por_15_15).toBe(true);
    expect(c.max_alertas_por_evento).toBe(1);
    expect([u.crea_alerta_si_no_existe, u.detiene_avisos]).toEqual([true, true]);
    expect(u.acciones_nada_por_la_boca).toEqual(["nada_por_la_boca"]);
    expect(c.antes_de_tiempo.mensaje_nivel_2_si_corresponde).toBe(true);
    expect(u.crea_alerta_sin_evento).toBe(true);
    expect(u.quince_quince_para_urgencias, "\"después del segundo 15-15\"").toBe(2);
    expect(h.seguimiento.accion_aviso).toBe("pedir_nueva_medicion");
    const m = c.a_los_minutos;
    const faltan = frasesQueFaltan(SECCION_HIPO, [
      `${medio.min} a ${medio.max} en ${c.dos_controles_seguidos_70_84.controles} controles seguidos`,
      `Si esa lectura antes de tiempo es menor de ${n2.menor_que} mg/dL, AIDA usa el mensaje de nivel 2 y sigue pidiendo esperar a completar los ${m} minutos.`,
      "Si AIDA indica urgencias sin un evento abierto, también se crea la alerta para el asesor.",
      "después del segundo 15-15 sigue por debajo de",
      "pide la nueva medición",
      `Una lectura tomada antes de que pasen ${m} minutos se registra, pero no cuenta como control; AIDA pide esperar a completar los ${m} minutos.`,
      `La colación de ${medio.min} a ${medio.max} se indica una sola vez después de cada 15-15; en los controles siguientes de ${medio.min} a ${medio.max}, AIDA pide seguir midiendo cada ${m} minutos y estar acompañado de un familiar.`,
      "Se crea como máximo una alerta para el asesor por evento.",
      "Si AIDA indica urgencias, el evento se cierra como urgencias, se crea la alerta para el asesor si todavía no existe y no se envían más avisos de seguimiento.",
      "Si no puede tragar o está inconsciente, no se le da nada por la boca.",
    ]);
    expect(faltan).toEqual([]);
  });
});

describe("trazabilidad: glucosa-alta.json", () => {
  const g = REGLAS_V1.glucosaAlta;

  it("las cifras y los síntomas coinciden con la sección Glucosa alta", () => {
    const c = g.sin_sintomas.caminata_minutos;
    const m = g.se_mantiene;
    const faltan = frasesQueFaltan(SECCION_ALTA, [
      `antes de dormir, ${g.valor_alto.antes_de_dormir_desde} mg/dL o más.`,
      `caminar ${c.min}–${c.max} minutos si es seguro, revisar la última comida`,
      `Señales: ${listaEnDoc(g.sintomas_alarma.sintomas, "o")}`,
      `si la glucosa supera ${m.mayor_que} mg/dL por más de un día`,
      `al menos ${m.minimo_lecturas} lecturas mayores de ${m.mayor_que} mg/dL separadas por más de ${m.separadas_mas_de_horas} horas, sin ninguna lectura de ${m.mayor_que} mg/dL o menos entre ellas. Esas lecturas deben estar dentro de los últimos ${m.ventana_dias} días.`,
    ]);
    expect(faltan, `Cifras de glucosa alta que no aparecen en "## ${SECCION_ALTA}":\n${faltan.join("\n")}`).toEqual([]);
    expect(m.separadas_mas_de_horas, "\"más de un día\" = más de 24 horas").toBe(24);
  });

  it("sin síntomas: manda la tabla por momento y solo se agrega una acción de 'sin síntomas'", () => {
    const s = g.sin_sintomas;
    expect(s.manda_tabla_por_momento).toBe(true);
    expect([...s.solo_agrega_a_tabla]).toEqual(["volver_a_medir_segun_protocolo"]);
    for (const a of s.solo_agrega_a_tabla) {
      expect(s.acciones, `${a} debe ser una de las acciones de "sin síntomas"`).toContain(a);
    }
    const faltan = frasesQueFaltan(SECCION_ALTA, [
      "AIDA usa la respuesta de la tabla para ese momento (ver Rangos meta y respuesta a lecturas) y solo agrega volver a medir según el protocolo.",
    ]);
    expect(faltan).toEqual([]);
    expect(secciones(texto).has("Rangos meta y respuesta a lecturas"), "la sección a la que remite existe").toBe(true);
  });

  it("antes de dormir usa el mismo límite que lecturas.json", () => {
    expect(g.valor_alto.antes_de_dormir_desde).toBe(REGLAS_V1.lecturas.antes_de_dormir.dormir_menor_que);
  });

  it("antes de comer o de cenar arriba de la meta usa las acciones de glucosa alta sin síntomas", () => {
    const r = REGLAS_V1.lecturas.respuestas.find((x) => x.id === "antes_de_comida_arriba_de_meta");
    expect(r, "falta la respuesta antes_de_comida_arriba_de_meta").toBeDefined();
    expect([...(r?.acciones ?? [])]).toEqual([...g.sin_sintomas.acciones]);
    const c = g.sin_sintomas.caminata_minutos;
    const faltan = frasesQueFaltan("Rangos meta y respuesta a lecturas", [
      `sino la de valor alto sin síntomas: agua natural, caminar ${c.min}–${c.max} minutos si es seguro, revisar la última comida y volver a medir según el protocolo.`,
    ]);
    expect(faltan).toEqual([]);
  });

  it("antes de dormir arriba agrega volver a medir, como glucosa alta sin síntomas", () => {
    const d = REGLAS_V1.lecturas.antes_de_dormir;
    for (const a of g.sin_sintomas.solo_agrega_a_tabla) {
      expect(d.acciones_arriba, `${a} debe estar en antes_de_dormir.acciones_arriba`).toContain(a);
      expect(d.acciones_debajo, `${a} no va con una lectura por debajo de ${d.dormir_menor_que}`).not.toContain(a);
    }
    const faltan = frasesQueFaltan("Rangos meta y respuesta a lecturas", [
      `Antes de dormir, una lectura de ${d.dormir_menor_que} mg/dL o más también lleva volver a medir según el protocolo, porque es valor alto.`,
    ]);
    expect(faltan).toEqual([]);
  });
});

const SECCION_FRUTA = "Fruta";
const SECCION_PLATO = "Porciones y plato";

/** "14:00" → "2:00 PM", como escribe las horas el documento. */
function aAmPm(h24: string): string {
  const h = Number(h24.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${h24.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}
const aMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const aHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

describe("trazabilidad: fruta.json", () => {
  const f = REGLAS_V1.fruta;
  const p1 = f.max_porciones_dia_por_protocolo["1"];
  const p2 = f.max_porciones_dia_por_protocolo["2"];

  it("las horas, porciones y máximos coinciden con la sección Fruta", () => {
    const v = f.ventana;
    const t = f.tropical;
    const faltan = frasesQueFaltan(SECCION_FRUTA, [
      `La fruta va entre las ${aAmPm(v.desde)} y las ${aAmPm(v.hasta)}, y nunca antes de ${v.horas_minimas_despues_desayuno} horas después del desayuno.`,
      ...(v.incluye_hasta ? [`La ventana incluye las ${aAmPm(v.hasta)}.`] : []),
      `desayunar antes de las ${aAmPm(f.desayunar_antes_de)}.`,
      `**Desayuno a partir de las ${aAmPm(f.desayuno_tardio.desde)}**`,
      `${f.porcion.opciones.join(" o ")}, máximo ${p1} a ${p2} porciones al día, según el protocolo.`,
      `Protocolo 1 (Diagnóstico y Fase 1), máximo ${p1} porciones al día; Protocolo 2 (Fase 2), máximo ${p2}.`,
      `(${t.frutas.join(", ")}): no recomendada en Diagnóstico y Fase 1; en Fase 2, máximo ${t.por_fase.FASE_2.max_porciones_dia} porción al día.`,
      `En Fase 2, la fruta tropical cuenta dentro del máximo de ${p2} porciones.`,
    ]);
    expect(faltan, `Fruta que no coincide con "## ${SECCION_FRUTA}":\n${faltan.join("\n")}`).toEqual([]);
  });

  it("cada fila de la tabla de horarios sigue la regla de la ventana y está en el documento", () => {
    const v = f.ventana;
    for (const e of f.ejemplos) {
      const desdeRegla = Math.max(aMinutos(v.desde), aMinutos(e.desayuno) + v.horas_minimas_despues_desayuno * 60);
      expect({ desde: e.desde, hasta: e.hasta }, `desayuno ${e.desayuno}`).toEqual({
        desde: aHora(desdeRegla),
        hasta: v.hasta,
      });
    }
    const filas = f.ejemplos.map((e) => `| ${aAmPm(e.desayuno)} | ${aAmPm(e.desde)} | ${aAmPm(e.hasta)} |`);
    const faltan = frasesQueFaltan(SECCION_FRUTA, filas);
    expect(faltan, `Filas de la tabla de fruta que no están en el documento:\n${faltan.join("\n")}`).toEqual([]);
  });

  it("el máximo por protocolo cubre el protocolo de cada fase de fases.json", () => {
    for (const fase of REGLAS_V1.fases) {
      expect(String(fase.protocolo) in f.max_porciones_dia_por_protocolo, `${fase.id}: protocolo ${fase.protocolo}`).toBe(
        true,
      );
    }
  });
});

describe("trazabilidad: plato.json", () => {
  const p = REGLAS_V1.plato;
  const texto_plato = (c: ReadonlyArray<{ componente: string; pct: number }>) =>
    c.map((x) => `${x.pct}% ${x.componente}`).join(", ");

  it("los porcentajes y la validación coinciden con Porciones y plato", () => {
    const v = p.validacion_carbohidratos;
    const faltan = frasesQueFaltan(SECCION_PLATO, [
      `**Plato en Diagnóstico y Fase 1:** ${texto_plato(p.por_fase.FASE_1)}.`,
      `**Plato en Fase 2:** ${texto_plato(p.por_fase.FASE_2)}.`,
      `comer una porción de prueba (por ejemplo, ${v.ejemplo_porcion}) y medir ${v.medir_a_las_horas} horas después.`,
      `Si queda en ${v.tolerada_hasta} mg/dL o menos, esa cantidad se considera tolerada.`,
      `Si queda arriba de ${v.tolerada_hasta} mg/dL, se marca como no tolerada en esa cantidad`,
      `(por ejemplo, ${v.si_no_tolerada.ejemplo}).`,
    ]);
    expect(faltan, `Plato que no coincide con "## ${SECCION_PLATO}":\n${faltan.join("\n")}`).toEqual([]);
    expect(p.por_fase.DIAGNOSTICO, "Diagnóstico usa el mismo plato que Fase 1").toEqual(p.por_fase.FASE_1);
  });

  it("la validación de carbohidratos usa la meta de 2 h de Fase 2", () => {
    const f2 = REGLAS_V1.fases.find((f) => f.id === "FASE_2")!;
    expect(p.validacion_carbohidratos.tolerada_hasta).toBe(f2.meta_2h.max);
    expect([...p.validacion_carbohidratos.fases]).toEqual(["FASE_2"]);
  });
});

describe("trazabilidad: notificaciones.json", () => {
  const n = REGLAS_V1.notificaciones;
  const [dosHoras, , noche, comer, tresHoras] = n.tipos;

  it("las cifras y horarios coinciden con Notificaciones clínicas", () => {
    const faltan = frasesQueFaltan(SECCION_NOTIF, [
      `máximo ${n.limite_diario.base} notificaciones al día`,
      `AIDA le avisa a las ${dosHoras.horas_desde_inicio_comida} horas, contadas desde el inicio de la comida`,
      `**Aviso de la noche:** hora de despertar + ${noche.horas_despues_de_despertar} horas.`,
      `AIDA recomienda dormir por debajo de ${noche.recomienda_dormir_menor_que} mg/dL.`,
      `**Hora de comer:** ${aAmPm(comer.hora)}, si el paciente no ha abierto la app desde las ${comer.si_no_abrio_desde}.`,
      `cuando el paciente pasa ${tresHoras.horas_sin_abrir} horas sin abrir la app`,
      `**Prioridad al llegar al límite diario:** ${listaEnDoc(n.tipos.map((t) => t.nombre_en_prioridad), "y")}.`,
    ]);
    expect(faltan, `Notificaciones que no coinciden con "## ${SECCION_NOTIF}":\n${faltan.join("\n")}`).toEqual([]);
  });

  it("es coherente con lecturas.json e hipoglucemia.json", () => {
    expect(noche.recomienda_dormir_menor_que).toBe(REGLAS_V1.lecturas.antes_de_dormir.dormir_menor_que);
    expect(REGLAS_V1.hipoglucemia.seguimiento.cuenta_en_limite_diario).toBe(false);
    expect([...n.limite_diario.no_cuentan]).toContain("seguimiento_hipoglucemia");
    expect(n.tipos.map((t) => t.id)).toContain(n.obligatorias[0]);
  });
});

describe("trazabilidad: principios.json y medicamentos.json", () => {
  const NOMBRE_PRIORIDAD: Record<string, string> = {
    seguridad: "seguridad",
    evento_clinico_abierto: "evento clínico abierto",
    lectura_actual: "lectura actual",
    habitos: "hábitos",
    educacion: "educación",
  };

  it("la prioridad de respuesta y los límites coinciden con el documento", () => {
    const pr = REGLAS_V1.principios;
    const nunca = pr.nunca_cambia_medicamentos;
    const faltan = [
      ...frasesQueFaltan("Propósito y principios", [
        `Orden de prioridad al responder: ${pr.prioridad_respuesta.map((p) => NOMBRE_PRIORIDAD[p] ?? `¿${p}?`).join(", ")}.`,
        `AIDA nunca sugiere ${nunca.slice(0, -1).join(", ")} ni ${nunca[nunca.length - 1]} medicamentos.`,
      ]),
      ...frasesQueFaltan("Medicamentos", [
        `el registro pide ${listaEnDoc(REGLAS_V1.medicamentos.registro_inicial.campos, "y")} de cada medicamento`,
      ]),
    ];
    expect(faltan, `Principios o medicamentos que no coinciden:\n${faltan.join("\n")}`).toEqual([]);
  });
});

describe("trazabilidad: reglas agregadas para decidir.ts (paso 6, 19-dic-2026)", () => {
  const h = REGLAS_V1.hipoglucemia;
  const g = REGLAS_V1.glucosaAlta;
  const ini = h.inicio.menor_que;

  it("lecturas dentro de un evento: solo respuesta de control, sin patrones ni avance", () => {
    const l = h.control.lecturas_dentro_del_evento;
    expect([l.solo_respuesta_de_control, l.cuentan_para_patrones, l.cuentan_para_avance]).toEqual([true, false, false]);
    const faltan = [
      ...frasesQueFaltan(SECCION_HIPO, [
        `Una lectura de ${ini} mg/dL o más tomada mientras hay un evento de hipoglucemia abierto recibe solo la respuesta de la medición de control`,
        "no cuenta, ni en ese momento ni después, para las lecturas bajas frecuentes, la caída brusca, la tendencia ni el criterio de avance.",
      ]),
      ...frasesQueFaltan(SECCION_FASES, [
        "Las lecturas tomadas dentro de un evento de hipoglucemia abierto tampoco cuentan (ver Hipoglucemia).",
      ]),
    ];
    expect(faltan).toEqual([]);
  });

  it("hipoglucemia con síntomas de glucosa alta: urgencias de hipoglucemia, 15-15 si puede tragar, evento y alerta", () => {
    const c = h.urgencias.con_sintomas_de_glucosa_alta;
    expect(c.mensaje).toBe(h.urgencias.mensaje);
    expect([...c.acciones]).toEqual(["aplicar_15_15_si_puede_tragar"]);
    expect(c.abre_y_cierra_evento_como).toBe(h.urgencias.cierra_evento_como);
    expect(c.crea_alerta).toBe(true);
    const faltan = frasesQueFaltan(SECCION_HIPO, [
      `Si una lectura menor de ${ini} mg/dL llega con síntomas de alarma de glucosa alta (ver Glucosa alta), AIDA indica urgencias con el mensaje de urgencias de hipoglucemia`,
    ]);
    expect(faltan).toEqual([]);
  });

  it("confusión sin lectura: gana el mensaje de urgencias de hipoglucemia", () => {
    const c = h.urgencias.confusion_sin_lectura;
    expect(c.mensaje).toBe(h.urgencias.mensaje);
    expect(c.gana_sobre_glucosa_alta).toBe(true);
    expect([...h.urgencias.criterios]).toContain("confusion");
  });

  it("síntomas de baja con evento abierto: pedir la medición o repetir el 15-15", () => {
    const s = h.sintomas_sin_lectura;
    expect([...s.con_evento_abierto.acciones]).toEqual([...s.acciones]);
    expect([...h.control.tramos[0].acciones]).toContain(s.con_evento_abierto.si_no_puede_medirse);
    expect(s.con_evento_abierto.cuenta_como_15_15).toBe(true);
  });

  it("las urgencias por glucosa alta crean alerta", () => {
    expect(g.sintomas_alarma.crea_alerta).toBe(true);
    expect(frasesQueFaltan(SECCION_ALTA, ["Toda urgencia por glucosa alta crea también una alerta para el asesor en el panel."])).toEqual([]);
  });

  it("1a: señales de hipoglucemia con lectura de 70 o más, sin evento → urgencias de glucosa alta", () => {
    const s = g.sintomas_alarma.con_senales_de_hipoglucemia;
    expect([...g.sintomas_alarma.sintomas]).toContain(s.confusion_cuenta_como);
    expect(s.nunca_mensaje_de_hipoglucemia).toBe(true);
    expect(
      frasesQueFaltan(SECCION_ALTA, [
        `Con una lectura de ${ini} mg/dL o más y sin un evento de hipoglucemia abierto, la confusión, el desmayo, la convulsión, no poder tragar o estar inconsciente también son urgencias por glucosa alta`,
        `la confusión cuenta como "${s.confusion_cuenta_como}".`,
      ]),
    ).toEqual([]);
  });

  it("1b: señales sin lectura junto con síntomas de glucosa alta → urgencias de hipoglucemia con alerta", () => {
    const s = h.urgencias.senales_sin_lectura_con_glucosa_alta;
    expect(s.mensaje).toBe(h.urgencias.mensaje);
    expect([s.gana_sobre_glucosa_alta, s.crea_alerta]).toEqual([true, true]);
  });

  it("2: lectura menor de 70 con una señal de urgencia, sin evento → abre y cierra el evento como urgencias", () => {
    const s = h.urgencias.lectura_menor_70_con_senales_sin_evento;
    expect(s.mensaje).toBe(h.urgencias.mensaje);
    expect([...s.acciones]).toEqual([...h.urgencias.con_sintomas_de_glucosa_alta.acciones]);
    expect(s.abre_y_cierra_evento_como).toBe(h.urgencias.cierra_evento_como);
    expect(s.crea_alerta).toBe(true);
    // Las cinco señales: las de urgencias y las de "nada por la boca".
    const conocidas = new Set([...h.urgencias.criterios, ...h.urgencias.nada_por_la_boca_si]);
    for (const x of s.senales) expect(conocidas.has(x), x).toBe(true);
    expect([...s.senales].sort()).toEqual(["confusion", "convulsion", "desmayo", "inconsciente", "no_puede_tragar"]);
    expect(
      frasesQueFaltan(SECCION_HIPO, [
        `Si una lectura menor de ${ini} mg/dL llega con una señal de urgencia (confusión, desmayo, convulsión, no poder tragar o estar inconsciente) y no hay un evento abierto`,
      ]),
    ).toEqual([]);
  });

  it("la oferta de Fase 2 por el criterio de avance tiene su propia acción", () => {
    const o = REGLAS_V1.fases.find((f) => f.id === "FASE_1")!.avance!.oferta;
    expect(o.accion).toBe("ofrecer_fase_2_por_avance");
    expect(o.accion).not.toBe(REGLAS_V1.patrones.lecturas_bajas_frecuentes.sin_medicamentos.FASE_1.accion);
    expect(
      frasesQueFaltan(SECCION_FASES, [
        "En la Fase 1, AIDA revisa el criterio de avance cada vez que responde a una lectura con su momento indicado y fuera de un evento de hipoglucemia.",
      ]),
    ).toEqual([]);
  });
});

// Secciones sin reglas para configurar. Si cambian, se actualiza esta lista a propósito.
const SECCIONES_SIN_CONFIG = ["Pendientes por validar", "Referencias"];

describe("cobertura: cada sección del documento tiene configuración", () => {
  it("toda sección (salvo las excluidas) tiene al menos una cita en config/clinica/v1", () => {
    const citadas = new Set(todasLasFuentes().map((f) => f.seccion));
    const sinCubrir = [...secciones(texto).keys()].filter((s) => !SECCIONES_SIN_CONFIG.includes(s) && !citadas.has(s));
    expect(sinCubrir, `Secciones de ${RUTA_DOC} sin ninguna cita en config/clinica/v1:\n${sinCubrir.join("\n")}`).toEqual(
      [],
    );
  });

  it("las secciones excluidas existen en el documento", () => {
    const titulos = [...secciones(texto).keys()];
    for (const s of SECCIONES_SIN_CONFIG) expect(titulos, `sección excluida "${s}"`).toContain(s);
  });
});

describe("trazabilidad: referencias de las reglas de seguridad", () => {
  it("cada URL de referencia aparece en el documento", () => {
    const urls = [...REGLAS_V1.hipoglucemia.referencias, ...REGLAS_V1.glucosaAlta.referencias];
    const faltan = urls.filter((u) => !texto.includes(`(${u})`));
    expect(faltan, `Referencias que no aparecen en ${RUTA_DOC}:\n${faltan.join("\n")}`).toEqual([]);
  });
});
