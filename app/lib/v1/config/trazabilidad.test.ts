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

function citasQueNoCoinciden(doc: string): string[] {
  const mapa = secciones(doc);
  const todas = [
    ...fuentes(REGLAS_V1.fases, "fases.json.fases"),
    ...fuentes(REGLAS_V1.lecturas, "lecturas.json"),
    ...fuentes(REGLAS_V1.patrones, "patrones.json"),
    ...fuentes(REGLAS_V1.hipoglucemia, "hipoglucemia.json"),
    ...fuentes(REGLAS_V1.glucosaAlta, "glucosa-alta.json"),
  ];
  return todas.flatMap(({ ruta, seccion, cita }) => {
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
      `cuentan a favor las lecturas de ${a.dos_horas.a_favor.min} a ${a.dos_horas.a_favor.max} y en contra las menores de ${a.dos_horas.a_favor.min} y las mayores de ${a.dos_horas.a_favor.max}.`,
      `Se necesitan al menos ${a.dos_horas.minimo_lecturas} mediciones de 2 horas en los últimos ${a.ventana_dias} días; con menos, este criterio no se evalúa.`,
      `reducción de al menos ${a.medicamentos.reduccion_minima_pct}% confirmada por su médico.`,
    ];
    const faltan = frases.filter((f) => !seccion.includes(f));
    expect(faltan, `Cifras del avance que no aparecen en "## ${SECCION_FASES}":\n${faltan.join("\n")}`).toEqual([]);
    expect(a.dos_horas.a_favor.incluye_extremos).toBe(true);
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
      `al menos ${m.minimo_lecturas} lecturas mayores de ${m.mayor_que} mg/dL separadas por más de ${m.separadas_mas_de_horas} horas, sin ninguna lectura de ${m.mayor_que} mg/dL o menos entre ellas.`,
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
});

describe("trazabilidad: referencias de las reglas de seguridad", () => {
  it("cada URL de referencia aparece en el documento", () => {
    const urls = [...REGLAS_V1.hipoglucemia.referencias, ...REGLAS_V1.glucosaAlta.referencias];
    const faltan = urls.filter((u) => !texto.includes(`(${u})`));
    expect(faltan, `Referencias que no aparecen en ${RUTA_DOC}:\n${faltan.join("\n")}`).toEqual([]);
  });
});
