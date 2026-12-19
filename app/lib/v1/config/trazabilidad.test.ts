import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "./cargar";
import type { Fuente } from "./esquemas";

// Trazabilidad: todo valor de config/clinica/v1/fases.json debe salir, literal,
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
  return fuentes(REGLAS_V1).flatMap(({ ruta, seccion, cita }) => {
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

describe("trazabilidad: fases.json contra reglas-clinicas-v1.md", () => {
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
