import { z } from "zod";
import fasesJson from "@/config/clinica/v1/fases.json";
import { esquemaArchivoFases, type ArchivoFases, type Fase, type IdFase } from "./esquemas";

// Carga y congela la configuración clínica inicial de AIDA v1.
// Si config/clinica/v1/fases.json no cumple el esquema, la app falla al arrancar
// con un mensaje claro, en lugar de usar valores clínicos incorrectos.

type SoloLectura<T> = T extends (infer U)[]
  ? ReadonlyArray<SoloLectura<U>>
  : T extends object
    ? { readonly [K in keyof T]: SoloLectura<T[K]> }
    : T;

function congelar<T>(valor: T): SoloLectura<T> {
  if (valor !== null && typeof valor === "object") {
    for (const hijo of Object.values(valor)) congelar(hijo);
    Object.freeze(valor);
  }
  return valor as SoloLectura<T>;
}

/** Valida datos con el esquema de fases; lanza un error legible si algo no cumple. */
export function validarFases(datos: unknown, origen = "config/clinica/v1/fases.json"): ArchivoFases {
  const resultado = esquemaArchivoFases.safeParse(datos);
  if (!resultado.success) {
    throw new Error(`Configuración clínica inválida en ${origen}:\n${z.prettifyError(resultado.error)}`);
  }
  return resultado.data;
}

// structuredClone: se congela una copia validada, no el módulo JSON importado.
const archivoFases = validarFases(structuredClone(fasesJson));

/** Reglas clínicas iniciales de la v1, validadas y congeladas (no se pueden modificar). */
export const REGLAS_V1 = congelar({ unidad: archivoFases.unidad, fases: archivoFases.fases });

export type ReglasV1 = typeof REGLAS_V1;
export type FaseV1 = SoloLectura<Fase>;

export function obtenerFase(id: IdFase): FaseV1 {
  const fase = REGLAS_V1.fases.find((f) => f.id === id);
  if (!fase) throw new Error(`Fase no encontrada en REGLAS_V1: ${id}`);
  return fase;
}
