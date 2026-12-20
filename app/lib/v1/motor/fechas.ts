import { REGLAS_V1 } from "../config/cargar";
import { ErrorEntradaMotor } from "./tipos";

// Días de calendario en hora de México (reglas-clinicas-v1.md, "Fases y protocolos"):
// "En 7 días" y "los últimos 14 días" incluyen el día de hoy; "los 7 días anteriores"
// (tendencia y caída brusca) no incluyen el día de la lectura.

/** Zona horaria de las reglas (notificaciones.json). */
export const ZONA_MEXICO = REGLAS_V1.notificaciones.zona_horaria;

const formatoDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_MEXICO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function comprobarFecha(fecha: Date, nombre: string): void {
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
    throw new ErrorEntradaMotor(`Fecha inválida: ${nombre}`);
  }
}

function comprobarDias(dias: number): void {
  if (!Number.isInteger(dias) || dias <= 0) {
    throw new ErrorEntradaMotor(`Número de días inválido: ${dias}`);
  }
}

/** Día de calendario en hora de México, como "AAAA-MM-DD". */
export function diaMexico(fecha: Date): string {
  comprobarFecha(fecha, "diaMexico");
  const partes = Object.fromEntries(formatoDia.formatToParts(fecha).map((p) => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

/** Número de día de calendario en hora de México (días consecutivos difieren en 1). */
export function numeroDiaMexico(fecha: Date): number {
  const [a, m, d] = diaMexico(fecha).split("-").map(Number);
  return Date.UTC(a, m - 1, d) / MS_POR_DIA;
}

/**
 * Elementos de "los últimos N días" o "en N días": desde N − 1 días antes de hoy hasta hoy,
 * incluido el día de hoy, y nunca posteriores a `ahora`.
 */
export function enUltimosDias<T extends { readonly fecha: Date }>(
  elementos: readonly T[],
  ahora: Date,
  dias: number,
): T[] {
  comprobarFecha(ahora, "ahora");
  comprobarDias(dias);
  const hoy = numeroDiaMexico(ahora);
  return elementos.filter((e) => {
    const n = numeroDiaMexico(e.fecha);
    return n > hoy - dias && n <= hoy && e.fecha.getTime() <= ahora.getTime();
  });
}

/** El primer elemento (el más temprano) de cada día de calendario en hora de México. */
export function primeraDeCadaDia<T extends { readonly fecha: Date }>(elementos: readonly T[]): T[] {
  const porDia = new Map<string, T>();
  for (const e of [...elementos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime())) {
    const dia = diaMexico(e.fecha);
    if (!porDia.has(dia)) porDia.set(dia, e);
  }
  return [...porDia.values()];
}

/** Elementos de "los N días anteriores" a `referencia`, sin incluir el día de `referencia`. */
export function enDiasAnteriores<T extends { readonly fecha: Date }>(
  elementos: readonly T[],
  referencia: Date,
  dias: number,
): T[] {
  comprobarFecha(referencia, "referencia");
  comprobarDias(dias);
  const dia = numeroDiaMexico(referencia);
  return elementos.filter((e) => {
    const n = numeroDiaMexico(e.fecha);
    return n >= dia - dias && n < dia;
  });
}
