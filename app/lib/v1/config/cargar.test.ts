import { describe, expect, it } from "vitest";
import fasesJson from "@/config/clinica/v1/fases.json";
import { REGLAS_V1, obtenerFase, validarFases } from "./cargar";
import { idsFase } from "./esquemas";

// Carga de la configuración: REGLAS_V1 congelado y esquema que rechaza datos mal formados.
// Las cifras se toman del propio JSON; aquí no se escribe ningún valor clínico.

type Editable = Record<string, unknown>;
const copia = () => structuredClone(fasesJson) as unknown as { fases: Editable[] } & Editable;
const fase = (datos: { fases: Editable[] }, i: number) => datos.fases[i];
const meta = (f: Editable) => f.meta_ayuno as Editable & { min: number; max: number };

describe("cargar fases.json", () => {
  it("REGLAS_V1 trae las 3 fases en orden", () => {
    expect(REGLAS_V1.fases.map((f) => f.id)).toEqual([...idsFase]);
    expect(obtenerFase("FASE_2")).toBe(REGLAS_V1.fases[2]);
  });

  it("REGLAS_V1 está congelado a cualquier profundidad", () => {
    const f1 = obtenerFase("FASE_1");
    expect(Object.isFrozen(REGLAS_V1)).toBe(true);
    expect(Object.isFrozen(f1.meta_ayuno)).toBe(true);
    expect(Object.isFrozen(f1.avance!.ayuno.fuentes[0])).toBe(true);
    expect(() => {
      (f1.meta_ayuno as { max: number }).max = 0;
    }).toThrow(TypeError);
  });

  it("acepta el fases.json actual", () => {
    expect(() => validarFases(copia())).not.toThrow();
  });

  const casosInvalidos: Array<[string, (d: ReturnType<typeof copia>) => void]> = [
    ["meta en ayuno con min mayor que max", (d) => {
      const m = meta(fase(d, 0));
      m.min = m.max + 1;
    }],
    ["campo desconocido", (d) => {
      fase(d, 0).campo_extra = true;
    }],
    ["protocolo inexistente", (d) => {
      fase(d, 0).protocolo = 3;
    }],
    ["Diagnóstico con bloque avance", (d) => {
      fase(d, 0).avance = fase(d, 1).avance;
    }],
    ["FASE_1 sin bloque avance", (d) => {
      fase(d, 1).avance = null;
    }],
    ["duración null sin cita", (d) => {
      delete fase(d, 1).duracion_fuente;
    }],
    ["fases en otro orden", (d) => {
      d.fases.reverse();
    }],
    ["porcentaje mayor que 100", (d) => {
      (fase(d, 1).medicamentos as Editable).reduccion_minima_pct = 101;
    }],
    ["cita vacía", (d) => {
      (fase(d, 0).fuente as Editable).cita = "";
    }],
  ];

  it.each(casosInvalidos)("rechaza: %s", (_nombre, romper) => {
    const datos = copia();
    romper(datos);
    expect(() => validarFases(datos)).toThrow(/Configuración clínica inválida/);
  });
});
