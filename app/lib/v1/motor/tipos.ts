import { idsMomento, type IdFase, type IdMomento } from "../config/esquemas";
import type { ReglasV1 } from "../config/cargar";

// Tipos de entrada del motor de reglas de AIDA v1.
// El motor es TypeScript puro: no lee la base de datos, no llama a la IA y no usa
// la hora del sistema. Todo lo que necesita llega como parámetro.

/** Reglas que usa el motor: REGLAS_V1 o, desde la etapa 3, REGLAS_V1 con los ajustes vigentes. */
export type Reglas = ReglasV1;

/** Una lectura de glucosa en mg/dL. `momento` es null si el paciente no dijo cuándo la tomó. */
export interface Lectura {
  readonly valor: number;
  readonly momento: IdMomento | null;
  /** Instante en que se tomó la lectura (los días se cuentan en hora de México). */
  readonly fecha: Date;
}

/** Lo que el motor necesita saber del paciente. */
export interface Paciente {
  readonly fase: IdFase;
  /** Toma medicamentos para la glucosa. */
  readonly tomaMedicamentos: boolean;
  /** Reducción de la dosis confirmada por su médico, en %; null si no hay ajuste confirmado. */
  readonly reduccionConfirmadaPct: number | null;
}

/** Error de entrada: el motor no interpreta datos mal formados. */
export class ErrorEntradaMotor extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorEntradaMotor";
  }
}

const momentosValidos: ReadonlySet<string> = new Set(idsMomento);

/** Comprueba que la lectura esté bien formada; si no, lanza ErrorEntradaMotor. */
export function comprobarLectura(lectura: Lectura): Lectura {
  const { valor, momento, fecha } = lectura;
  if (!Number.isInteger(valor) || valor <= 0) {
    throw new ErrorEntradaMotor(`Lectura inválida: el valor debe ser un entero positivo en mg/dL (llegó ${valor})`);
  }
  if (momento !== null && !momentosValidos.has(momento)) {
    throw new ErrorEntradaMotor(`Lectura inválida: momento desconocido "${momento}"`);
  }
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
    throw new ErrorEntradaMotor("Lectura inválida: la fecha no es válida");
  }
  return lectura;
}
