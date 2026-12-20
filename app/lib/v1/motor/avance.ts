import { REGLAS_V1 } from "../config/cargar";
import { enUltimosDias, primeraDeCadaDia } from "./fechas";
import { comprobarLectura, sinLecturasDeEvento, type Lectura, type Paciente, type Reglas } from "./tipos";

// Criterio de avance de Fase 1 a Fase 2 (docs/v1/reglas-clinicas-v1.md, "Fases y protocolos").
// Es distinto de la meta diaria. Ninguna cifra clínica vive aquí: todo sale de `reglas`.

export interface CriterioLecturas {
  /** Hay lecturas válidas suficientes para evaluar el criterio. */
  readonly evaluado: boolean;
  readonly aFavor: number;
  /** Lecturas válidas (sin las hipoglucemias excluidas). */
  readonly total: number;
  /** Hipoglucemias excluidas: no cuentan a favor ni en contra, ni para el mínimo. */
  readonly excluidas: number;
  /** Evaluado y con el porcentaje mínimo a favor. */
  readonly cumple: boolean;
}

export interface CriterioMedicamentos {
  /** El paciente toma medicamentos; sin medicamentos el criterio no aplica. */
  readonly aplica: boolean;
  /** Reducción confirmada por su médico, en %; null si no hay ajuste confirmado. */
  readonly reduccionPct: number | null;
  /** Cumple la reducción mínima; si no aplica, no exige nada (true). */
  readonly cumple: boolean;
}

export interface ResultadoAvance {
  readonly ayuno: CriterioLecturas;
  readonly dosHoras: CriterioLecturas;
  readonly medicamentos: CriterioMedicamentos;
  readonly ofrecerFase2: boolean;
  /** Umbrales que el redactor puede mencionar: ayuno a favor y rango a favor de 2 h. */
  readonly cifrasPermitidas: readonly number[];
}

/** Porcentaje sin redondear: aFavor / total ≥ pct  ⇔  aFavor × 100 ≥ pct × total. */
const alcanzaPorcentaje = (aFavor: number, total: number, pct: number) => aFavor * 100 >= pct * total;

const enRango = (valor: number, min: number, max: number, incluyeExtremos: boolean) =>
  incluyeExtremos ? valor >= min && valor <= max : valor > min && valor < max;

function evaluarCriterio(
  lecturas: readonly Lectura[],
  opciones: {
    excluyeHipoglucemias: boolean;
    umbralHipoglucemia: number;
    minimo: number;
    conMenosNoSeEvalua: boolean;
    pctMinimo: number;
    aFavor: (valor: number) => boolean;
  },
): CriterioLecturas {
  const esHipo = (l: Lectura) => opciones.excluyeHipoglucemias && l.valor < opciones.umbralHipoglucemia;
  const validas = lecturas.filter((l) => !esHipo(l));
  const excluidas = lecturas.length - validas.length;
  const total = validas.length;
  const aFavor = validas.filter((l) => opciones.aFavor(l.valor)).length;
  const suficientes = total >= opciones.minimo;
  const evaluado = suficientes || !opciones.conMenosNoSeEvalua;
  const cumple = suficientes && total > 0 && alcanzaPorcentaje(aFavor, total, opciones.pctMinimo);
  return Object.freeze({ evaluado, aFavor, total, excluidas, cumple });
}

/**
 * Evalúa el criterio de avance con las lecturas de los últimos días de la ventana (incluido hoy).
 * Devuelve null si la fase del paciente no tiene criterio de avance (Diagnóstico y Fase 2).
 */
export function evaluarAvance(
  lecturas: readonly Lectura[],
  paciente: Paciente,
  ahora: Date,
  reglas: Reglas = REGLAS_V1,
): ResultadoAvance | null {
  const fase = reglas.fases.find((f) => f.id === paciente.fase);
  if (!fase) throw new Error(`Fase no encontrada en las reglas: ${paciente.fase}`);
  const avance = fase.avance;
  if (avance === null) return null;

  for (const l of lecturas) comprobarLectura(l);
  const enVentana = enUltimosDias(lecturas, ahora, avance.ventana_dias);

  const momentosQueCuentan = reglas.lecturas.momentos.filter((m) => m.cuenta_para_avance);
  const idsDe = (meta: "meta_ayuno" | "meta_2h") =>
    new Set(momentosQueCuentan.filter((m) => m.interpreta_con === meta).map((m) => m.id));
  const idsAyuno = idsDe("meta_ayuno");
  const idsDosHoras = idsDe("meta_2h");

  const umbralHipoglucemia = reglas.hipoglucemia.inicio.menor_que;
  const a = avance.ayuno;
  const d = avance.dos_horas;
  // Las lecturas tomadas dentro de un evento de hipoglucemia abierto no cuentan para el avance.
  const cuentanEnEvento = reglas.hipoglucemia.control.lecturas_dentro_del_evento.cuentan_para_avance;

  // El primer ayuno del día manda aunque sea hipoglucemia o esté dentro de un evento:
  // en ese caso el día se excluye (se elige el primero antes de quitar las del evento).
  const ayunosDelPeriodo = enVentana.filter((l) => l.momento !== null && idsAyuno.has(l.momento));
  const ayunos = sinLecturasDeEvento(
    a.solo_primero_del_dia ? primeraDeCadaDia(ayunosDelPeriodo) : ayunosDelPeriodo,
    cuentanEnEvento,
  );
  const ayuno = evaluarCriterio(ayunos, {
    excluyeHipoglucemias: a.excluye_hipoglucemias,
    umbralHipoglucemia,
    minimo: a.minimo_lecturas,
    conMenosNoSeEvalua: a.con_menos_no_se_evalua,
    pctMinimo: a.pct_minimo,
    aFavor: (v) => v < a.menor_que,
  });

  const dosHoras = evaluarCriterio(
    sinLecturasDeEvento(
      enVentana.filter((l) => l.momento !== null && idsDosHoras.has(l.momento)),
      cuentanEnEvento,
    ),
    {
      excluyeHipoglucemias: d.excluye_hipoglucemias,
      umbralHipoglucemia,
      minimo: d.minimo_lecturas,
      conMenosNoSeEvalua: d.con_menos_no_se_evalua,
      pctMinimo: d.pct_minimo,
      aFavor: (v) => enRango(v, d.a_favor.min, d.a_favor.max, d.a_favor.incluye_extremos),
    },
  );

  const m = avance.medicamentos;
  const aplica = paciente.tomaMedicamentos || !m.no_aplica_sin_medicamentos;
  const reduccionPct = paciente.reduccionConfirmadaPct;
  const medicamentos: CriterioMedicamentos = Object.freeze({
    aplica,
    reduccionPct,
    cumple: !aplica || (reduccionPct !== null && reduccionPct >= m.reduccion_minima_pct),
  });

  return Object.freeze({
    ayuno,
    dosHoras,
    medicamentos,
    ofrecerFase2: ayuno.evaluado && ayuno.cumple && dosHoras.evaluado && dosHoras.cumple && medicamentos.cumple,
    cifrasPermitidas: Object.freeze([...new Set([a.menor_que, d.a_favor.min, d.a_favor.max])]),
  });
}
