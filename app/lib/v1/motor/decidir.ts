import { REGLAS_V1 } from "../config/cargar";
import { evaluarAvance, type ResultadoAvance } from "./avance";
import { clasificarLectura, type CategoriaLectura } from "./clasificar";
import {
  ACCION_ALERTA,
  abrirEvento,
  hipoglucemiaConSenalesDeUrgencia,
  hipoglucemiaConSintomasDeAlarma,
  registrarControl,
  revisarSeguimiento,
  senalesDeUrgencia,
  sintomasConEventoAbierto,
  sintomasSinLectura,
  type DecisionHipo,
  type DecisionSeguimiento,
  type EventoHipo,
  type SenalUrgencia,
} from "./hipoglucemia";
import {
  caidaBrusca,
  lecturasBajasFrecuentes,
  tendencia,
  valorAltoSeMantiene,
  type ResultadoCaidaBrusca,
  type ResultadoLecturasBajas,
  type ResultadoTendencia,
  type ResultadoValorAlto,
} from "./patrones";
import { comprobarLectura, ErrorEntradaMotor, type Lectura, type Paciente, type Reglas } from "./tipos";

// Orquestador del motor de reglas (docs/revision/plan-etapa-2.md, paso 6, decisiones 1–13, a–e,
// D22, D47 y dentroDeEvento calculado aquí). Orden: cierra primero el evento vencido →
// seguridad → evento abierto → lectura actual → patrones. No modifica lo que recibe y
// devuelve un resultado congelado. Ninguna cifra clínica vive aquí: todo sale de `reglas`.

export type CasoDecision =
  | "urgencias_glucosa_alta"
  | "urgencias_hipo"
  | "evento_hipo"
  | "sintomas_baja"
  | "seguimiento"
  | "lectura"
  | "pedido_dosis"
  | "sin_decision";

/** Lo que el intérprete encontró en el mensaje. Todo es obligatorio para no olvidar nada. */
export interface SintomasEntrada {
  /** Síntomas de alarma de glucosa alta, con el texto de glucosa-alta.json → sintomas_alarma.sintomas. */
  readonly alarmaGlucosaAlta: readonly string[];
  /** Señales de urgencia de hipoglucemia (confusión, desmayo, convulsión, no puede tragar, inconsciente). */
  readonly senalesUrgencia: readonly SenalUrgencia[];
  /** Síntomas de baja sin lectura; null si no los hay. */
  readonly bajaSinLectura: { readonly puedeMedirse: boolean } | null;
}

export interface EntradaDecision {
  readonly paciente: Paciente;
  readonly ahora: Date;
  /** Lectura del mensaje, o null. Su `dentroDeEvento` se ignora: lo calcula decidir. */
  readonly lectura: Lectura | null;
  /** Lecturas anteriores del paciente (puede incluir o no la lectura actual). */
  readonly historial: readonly Lectura[];
  /** Último evento de hipoglucemia del paciente (abierto o cerrado), o null. */
  readonly evento: EventoHipo | null;
  readonly sintomas: SintomasEntrada;
  /** El paciente pide cambiar su dosis (medicamentos.json → pide_cambiar_dosis). */
  readonly pideCambiarDosis: boolean;
}

/** Resultado de cada patrón; solo se evalúan con una lectura con momento, fuera de un evento. */
export interface PatronesDecision {
  readonly lecturasBajas: ResultadoLecturasBajas;
  readonly caidaBrusca: ResultadoCaidaBrusca;
  readonly tendencia: ResultadoTendencia;
  readonly valorAlto: ResultadoValorAlto;
  /** Criterio de avance; null si la fase no lo tiene (Diagnóstico y Fase 2). */
  readonly avance: ResultadoAvance | null;
}

export interface Decision {
  readonly caso: CasoDecision;
  /** Categoría de clasificarLectura, o null si la lectura no se interpretó con la meta. */
  readonly categoria: CategoriaLectura | null;
  /** Mensajes de seguridad fijos (seguridad_*), en orden de prioridad. */
  readonly mensajes: readonly string[];
  /** Identificadores de acción, en orden de prioridad y sin repetir. */
  readonly acciones: readonly string[];
  /** Evento de hipoglucemia después de esta decisión (abierto, cerrado o nuevo), o null. */
  readonly evento: EventoHipo | null;
  /** Evento que estaba vencido y se cerró como "sin respuesta" antes de procesar el mensaje, o null. */
  readonly eventoVencido: EventoHipo | null;
  /** Para que la etapa 3 lo guarde: la lectura se tomó con un evento abierto; null si no hay lectura. */
  readonly lecturaDentroDeEvento: boolean | null;
  /** Detalle de los patrones (para registrar y crear alertas por causa en la etapa 3), o null. */
  readonly patrones: PatronesDecision | null;
  /** Cifras de glucosa que el validador dejará pasar. */
  readonly cifrasPermitidas: readonly number[];
}

/** Acumula mensajes, acciones y cifras sin repetir y en orden de llegada. */
class Acumulado {
  readonly mensajes: string[] = [];
  readonly acciones: string[] = [];
  readonly cifras: number[] = [];

  agregar(acciones: readonly string[], cifras: readonly number[] = [], mensaje: string | null = null): void {
    if (mensaje !== null && !this.mensajes.includes(mensaje)) this.mensajes.push(mensaje);
    for (const a of acciones) if (!this.acciones.includes(a)) this.acciones.push(a);
    for (const c of cifras) if (!this.cifras.includes(c)) this.cifras.push(c);
  }
}

function congelarEvento(evento: EventoHipo | null): EventoHipo | null {
  if (evento === null) return null;
  return Object.freeze({ ...evento, lecturas: Object.freeze([...evento.lecturas]) });
}

function comprobarEntrada(entrada: EntradaDecision, reglas: Reglas): Lectura | null {
  const { ahora, sintomas } = entrada;
  if (!(ahora instanceof Date) || Number.isNaN(ahora.getTime())) throw new ErrorEntradaMotor("Fecha inválida: ahora");
  const lectura = entrada.lectura === null ? null : comprobarLectura(entrada.lectura);
  if (lectura !== null && lectura.fecha.getTime() > ahora.getTime()) {
    throw new ErrorEntradaMotor("Lectura inválida: la fecha es posterior a ahora");
  }
  const conocidos = new Set<string>(reglas.glucosaAlta.sintomas_alarma.sintomas);
  const desconocido = sintomas.alarmaGlucosaAlta.find((s) => !conocidos.has(s));
  if (desconocido !== undefined) throw new ErrorEntradaMotor(`Síntoma de alarma desconocido: "${desconocido}"`);
  const u = reglas.hipoglucemia.urgencias;
  const senales = new Set<string>([...u.criterios, ...u.nada_por_la_boca_si]);
  const senal = sintomas.senalesUrgencia.find((s) => !senales.has(s));
  if (senal !== undefined) throw new ErrorEntradaMotor(`Señal de urgencia desconocida: "${senal}"`);
  return lectura;
}

/**
 * Decide qué hacer con un mensaje del paciente: el caso, los mensajes de seguridad, las acciones,
 * el evento de hipoglucemia, los patrones y las cifras que el redactor puede mencionar.
 */
export function decidir(entrada: EntradaDecision, reglas: Reglas = REGLAS_V1): Decision {
  const lecturaRecibida = comprobarEntrada(entrada, reglas);
  const { paciente, ahora, sintomas } = entrada;
  const historial = entrada.historial.filter((l) => l !== entrada.lectura);
  const h = reglas.hipoglucemia;
  const salida = new Acumulado();

  // 0. Cierra primero el evento vencido (decisión 5); si sigue abierto, se guarda su seguimiento.
  let eventoAbierto: EventoHipo | null = null;
  let eventoVencido: EventoHipo | null = null;
  let seguimiento: DecisionSeguimiento | null = null;
  if (entrada.evento !== null && entrada.evento.estado === "abierto") {
    const r = revisarSeguimiento(entrada.evento, ahora, reglas);
    if (r.evento !== null && r.evento.estado !== "abierto") {
      eventoVencido = r.evento;
      salida.agregar(r.acciones);
    } else {
      eventoAbierto = entrada.evento;
      seguimiento = r;
    }
  }

  // decidir calcula dentroDeEvento de la lectura actual (ignora el que trae).
  const actual: Lectura | null =
    lecturaRecibida === null ? null : Object.freeze({ ...lecturaRecibida, dentroDeEvento: eventoAbierto !== null });

  const terminar = (
    caso: CasoDecision,
    evento: EventoHipo | null,
    categoria: CategoriaLectura | null = null,
    patrones: PatronesDecision | null = null,
  ): Decision => {
    const urgencias = caso === "urgencias_glucosa_alta" || caso === "urgencias_hipo";
    let casoFinal = caso;
    // Pedido de dosis (decisión 10 y D47): después del mensaje de la lectura o del evento; con urgencias, nada.
    if (entrada.pideCambiarDosis && !urgencias) {
      const pd = reglas.medicamentos.pide_cambiar_dosis;
      salida.agregar(pd.acciones, [], pd.mensaje);
      if (caso === "sin_decision") casoFinal = "pedido_dosis";
    }
    return Object.freeze({
      caso: casoFinal,
      categoria,
      mensajes: Object.freeze([...salida.mensajes]),
      acciones: Object.freeze([...salida.acciones]),
      evento: congelarEvento(evento),
      eventoVencido: congelarEvento(eventoVencido),
      lecturaDentroDeEvento: actual === null ? null : actual.dentroDeEvento,
      patrones,
      cifrasPermitidas: Object.freeze([...salida.cifras]),
    });
  };

  const usarHipo = (d: DecisionHipo, caso: CasoDecision): Decision => {
    salida.agregar(d.acciones, d.cifrasPermitidas, d.mensaje);
    const casoFinal = d.evento !== null && d.evento.estado === h.urgencias.cierra_evento_como ? "urgencias_hipo" : caso;
    return terminar(casoFinal, d.evento);
  };

  /** El evento abierto con la lectura actual registrada (P7: reinicia el reloj de "sin respuesta"). */
  const conLecturaActual = (e: EventoHipo): EventoHipo =>
    actual === null
      ? e
      : { ...e, ultimaLecturaEn: actual.fecha, avisosEnviados: 0, lecturas: [...e.lecturas, actual] };

  const alarma = sintomas.alarmaGlucosaAlta;
  const senales = sintomas.senalesUrgencia;
  const esHipo = actual !== null && actual.valor < h.inicio.menor_que;

  // 1. Seguridad.
  // 1a. Lectura menor de 70 con síntomas de alarma de glucosa alta (decisión 1).
  if (actual !== null && esHipo && alarma.length > 0) {
    return usarHipo(hipoglucemiaConSintomasDeAlarma(eventoAbierto, actual, senales, reglas), "urgencias_hipo");
  }

  // 1b. Lectura menor de 70 con una señal de urgencia y sin evento abierto (punto 2): la misma
  // regla que la decisión 1 (abre y cierra el evento, 15-15 si puede tragar, alerta).
  if (actual !== null && esHipo && senales.length > 0 && eventoAbierto === null) {
    return usarHipo(hipoglucemiaConSenalesDeUrgencia(actual, senales, reglas), "urgencias_hipo");
  }

  /** Urgencias por glucosa alta; con no puede tragar o inconsciente, además nada por la boca (1a). */
  const urgenciasGlucosaAlta = (): Decision => {
    const g = reglas.glucosaAlta.sintomas_alarma;
    const u = h.urgencias;
    const cifras = actual === null ? [] : [actual.valor];
    const nadaPorLaBoca =
      g.con_senales_de_hipoglucemia.nada_por_la_boca_como_hipoglucemia &&
      senales.some((s) => u.nada_por_la_boca_si.includes(s))
        ? u.acciones_nada_por_la_boca
        : [];
    if (eventoAbierto === null) {
      salida.agregar([g.accion, ...nadaPorLaBoca, ...(g.crea_alerta ? [ACCION_ALERTA] : [])], cifras, g.mensaje);
      return terminar("urgencias_glucosa_alta", null);
    }
    // "Si AIDA indica urgencias, el evento se cierra como urgencias, se crea la alerta para el asesor
    // si todavía no existe y no se envían más avisos de seguimiento."
    const conLectura = conLecturaActual(eventoAbierto);
    const nuevaAlerta = !conLectura.alertaCreada && (g.crea_alerta || u.crea_alerta_si_no_existe);
    const cerrado: EventoHipo = {
      ...conLectura,
      estado: u.cierra_evento_como,
      alertaCreada: conLectura.alertaCreada || nuevaAlerta,
    };
    salida.agregar([g.accion, ...nadaPorLaBoca, ...(nuevaAlerta ? [ACCION_ALERTA] : [])], cifras, g.mensaje);
    return terminar("urgencias_glucosa_alta", cerrado);
  };

  // 1c. Señales de urgencia de hipoglucemia.
  if (senales.length > 0) {
    // Con una lectura de 70 o más y sin evento abierto: urgencias por glucosa alta, nunca el
    // mensaje de hipoglucemia; la confusión cuenta como "somnolencia o confusión" (1a).
    if (actual !== null && eventoAbierto === null) return urgenciasGlucosaAlta();
    // Sin lectura y con síntomas de glucosa alta: gana el mensaje de hipoglucemia, según la
    // configuración (decisión 2 con solo confusión; 1b con las demás señales).
    if (actual === null && alarma.length > 0) {
      const soloConfusion = senales.every((s) => s === "confusion");
      const gana = soloConfusion
        ? h.urgencias.confusion_sin_lectura.gana_sobre_glucosa_alta
        : h.urgencias.senales_sin_lectura_con_glucosa_alta.gana_sobre_glucosa_alta;
      if (!gana) return urgenciasGlucosaAlta();
    }
    const conEvento = eventoAbierto === null ? null : conLecturaActual(eventoAbierto);
    return usarHipo(senalesDeUrgencia(conEvento, senales, reglas), "urgencias_hipo");
  }

  // 1d. Síntomas de alarma de glucosa alta, sin lectura o con lectura de 70 o más (C21, decisión 3).
  if (alarma.length > 0) return urgenciasGlucosaAlta();

  // 1e. Lectura menor de 70: con un evento abierto es un control (H15); si no, abre uno.
  if (actual !== null && esHipo) {
    return eventoAbierto === null
      ? usarHipo(abrirEvento(actual, reglas), "evento_hipo")
      : usarHipo(registrarControl(eventoAbierto, actual, reglas), "evento_hipo");
  }

  // 1f. Síntomas de baja sin lectura (decisión 6 con un evento abierto).
  if (actual === null && sintomas.bajaSinLectura !== null) {
    const s = { puedeMedirse: sintomas.bajaSinLectura.puedeMedirse, senales: [] };
    return eventoAbierto === null
      ? usarHipo(sintomasSinLectura(s, ahora, reglas), "sintomas_baja")
      : usarHipo(sintomasConEventoAbierto(eventoAbierto, s, ahora, reglas), "sintomas_baja");
  }

  // 2. Evento abierto: una lectura de 70 o más solo recibe la respuesta del control (decisión 4);
  // sin lectura, el seguimiento (avisos y alerta).
  if (eventoAbierto !== null) {
    if (actual !== null) return usarHipo(registrarControl(eventoAbierto, actual, reglas), "evento_hipo");
    if (seguimiento !== null) {
      salida.agregar(seguimiento.acciones);
      return terminar("seguimiento", seguimiento.evento);
    }
  }

  if (actual === null) return terminar(eventoVencido !== null ? "seguimiento" : "sin_decision", null);

  // 3. Lectura actual (fuera de un evento): la meta de la fase. Sin momento, se pregunta y no
  // se evalúan patrones (decisión 11).
  const c = clasificarLectura(actual, paciente, reglas);
  salida.agregar(c.acciones, c.cifrasPermitidas, c.mensaje);
  if (c.categoria === "momento_no_indicado") return terminar("lectura", null, c.categoria);

  // 4. Patrones y criterio de avance (decisión 8). Solo se suman las cifras de los que se activan.
  const todas = [...historial, actual];
  const patrones: PatronesDecision = Object.freeze({
    lecturasBajas: lecturasBajasFrecuentes(actual, todas, paciente, ahora, reglas),
    caidaBrusca: caidaBrusca(actual, todas, paciente, reglas),
    tendencia: tendencia(actual, todas, paciente, reglas),
    valorAlto: valorAltoSeMantiene(actual, todas, ahora, reglas),
    avance: evaluarAvance(todas, paciente, ahora, reglas),
  });
  for (const p of [patrones.lecturasBajas, patrones.caidaBrusca, patrones.tendencia, patrones.valorAlto]) {
    if (p.activa) salida.agregar(p.acciones, p.cifrasPermitidas);
  }
  if (patrones.avance !== null && patrones.avance.ofrecerFase2) {
    const oferta = reglas.fases.find((f) => f.id === paciente.fase)?.avance?.oferta;
    if (!oferta) throw new Error(`Falta la oferta del avance en la fase ${paciente.fase}`);
    salida.agregar([oferta.accion], patrones.avance.cifrasPermitidas);
  }
  return terminar("lectura", null, c.categoria, patrones);
}
