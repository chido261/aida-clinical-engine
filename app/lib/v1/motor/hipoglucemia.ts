import { REGLAS_V1 } from "../config/cargar";
import { comprobarLectura, ErrorEntradaMotor, type Lectura, type Reglas } from "./tipos";

// Evento de hipoglucemia y protocolo 15-15 (docs/v1/reglas-clinicas-v1.md, "Hipoglucemia" y
// "Notificaciones clínicas"). Funciones puras: reciben el evento y devuelven uno nuevo, sin
// modificar el recibido. Ninguna cifra clínica vive aquí: todo sale de `reglas`.

export type EstadoEvento = "abierto" | "recuperado" | "sin_respuesta" | "urgencias";

export interface EventoHipo {
  readonly estado: EstadoEvento;
  readonly abiertoEn: Date;
  /** Última lectura reportada dentro del evento (P7); null si se abrió sin lectura. */
  readonly ultimaLecturaEn: Date | null;
  /** Desde cuándo se cuentan los minutos del siguiente control: apertura o último control válido. */
  readonly referenciaControlEn: Date;
  /** 15-15 aplicados en el evento (todos cuentan, seguidos o no). */
  readonly quinceQuince: number;
  readonly controlesSeguidos70a84: number;
  readonly alertaCreada: boolean;
  /** Avisos de seguimiento ya enviados desde la última lectura (o la apertura). */
  readonly avisosEnviados: number;
  readonly lecturas: readonly Lectura[];
}

export interface DecisionHipo {
  /** Evento después de la decisión; null si no hay evento (por ejemplo, pedir que se mida). */
  readonly evento: EventoHipo | null;
  readonly acciones: readonly string[];
  /** Mensaje de seguridad fijo (seguridad_*), o null. */
  readonly mensaje: string | null;
  readonly cifrasPermitidas: readonly number[];
}

export interface DecisionSeguimiento extends DecisionHipo {
  /** Toca enviar un aviso de seguimiento ahora (pedir la nueva medición). */
  readonly avisar: boolean;
}

/** Señales que el intérprete puede reportar (hipoglucemia.json → urgencias). */
export type SenalUrgencia = "confusion" | "desmayo" | "convulsion" | "no_puede_tragar" | "inconsciente";

/** Identificador de la alerta al asesor (hipoglucemia.json → control.dos_controles_seguidos_70_84). */
const ALERTA = "alerta_panel_asesor";
/** Identificador de la alerta al asesor, para el resto del motor. */
export const ACCION_ALERTA = ALERTA;
const MS_POR_MINUTO = 60 * 1000;

const minutosEntre = (desde: Date, hasta: Date) => (hasta.getTime() - desde.getTime()) / MS_POR_MINUTO;
const congelar = <T>(xs: readonly T[]): readonly T[] => Object.freeze([...new Set(xs)]);

function cifras(reglas: Reglas, valor?: number): readonly number[] {
  const h = reglas.hipoglucemia;
  return congelar([...(valor === undefined ? [] : [valor]), h.inicio.menor_que, h.control.recuperado_desde]);
}

function decision(
  evento: EventoHipo | null,
  acciones: readonly string[],
  mensaje: string | null,
  cifrasPermitidas: readonly number[],
): DecisionHipo {
  return Object.freeze({
    evento: evento === null ? null : Object.freeze({ ...evento, lecturas: Object.freeze([...evento.lecturas]) }),
    acciones: congelar(acciones),
    mensaje,
    cifrasPermitidas,
  });
}

/** Mensaje del 15-15 según el valor: nivel 2 si es menor que su umbral (P8); si no, nivel 1. */
function mensajeQuinceQuince(reglas: Reglas, valor: number | null): string {
  const [nivel1, nivel2] = reglas.hipoglucemia.niveles;
  return valor !== null && valor < nivel2.menor_que ? nivel2.mensaje : nivel1.mensaje;
}

/** Acción del 15-15 (hipoglucemia.json → sintomas_sin_lectura.si_no_puede_medirse). */
const aplicar1515 = (reglas: Reglas) => reglas.hipoglucemia.sintomas_sin_lectura.si_no_puede_medirse;

/** Agrega la alerta si el evento todavía no tiene una (como máximo una por evento). */
function conAlerta(evento: EventoHipo, acciones: readonly string[]): { evento: EventoHipo; acciones: string[] } {
  if (evento.alertaCreada) return { evento, acciones: acciones.filter((a) => a !== ALERTA) };
  return { evento: { ...evento, alertaCreada: true }, acciones: [...acciones.filter((a) => a !== ALERTA), ALERTA] };
}

/** Si las acciones piden la alerta, respeta el máximo de una por evento. */
function conAlertaSiSePide(evento: EventoHipo, acciones: readonly string[]) {
  return acciones.includes(ALERTA) ? conAlerta(evento, acciones) : { evento, acciones: [...acciones] };
}

function cerrarPorUrgencias(evento: EventoHipo, acciones: readonly string[], reglas: Reglas, valor?: number) {
  const u = reglas.hipoglucemia.urgencias;
  const cerrado: EventoHipo = { ...evento, estado: u.cierra_evento_como };
  const r = u.crea_alerta_si_no_existe ? conAlerta(cerrado, acciones) : { evento: cerrado, acciones: [...acciones] };
  return decision(r.evento, r.acciones, u.mensaje, cifras(reglas, valor));
}

function comprobarAbierto(evento: EventoHipo): void {
  if (evento.estado !== "abierto") {
    throw new ErrorEntradaMotor(`El evento ya está cerrado (${evento.estado}); una lectura baja abre un evento nuevo`);
  }
}

/** Abre un evento con una lectura menor que el umbral de inicio: 15-15 número 1. */
export function abrirEvento(lectura: Lectura, reglas: Reglas = REGLAS_V1): DecisionHipo {
  comprobarLectura(lectura);
  const h = reglas.hipoglucemia;
  if (lectura.valor >= h.inicio.menor_que) {
    throw new ErrorEntradaMotor(`Una lectura de ${lectura.valor} no abre un evento de hipoglucemia`);
  }
  const evento: EventoHipo = {
    estado: "abierto",
    abiertoEn: lectura.fecha,
    ultimaLecturaEn: lectura.fecha,
    referenciaControlEn: lectura.fecha,
    quinceQuince: 1,
    controlesSeguidos70a84: 0,
    alertaCreada: false,
    avisosEnviados: 0,
    lecturas: [lectura],
  };
  return decision(evento, [aplicar1515(reglas)], mensajeQuinceQuince(reglas, lectura.valor), cifras(reglas, lectura.valor));
}

/**
 * Registra una lectura dentro de un evento abierto. Antes de los minutos del control se registra
 * sin contar como control; después, aplica los tramos de control (<70, 70–84, recuperado).
 */
export function registrarControl(evento: EventoHipo, lectura: Lectura, reglas: Reglas = REGLAS_V1): DecisionHipo {
  comprobarLectura(lectura);
  comprobarAbierto(evento);
  const h = reglas.hipoglucemia;
  const c = h.control;
  const [, tramo70a84, tramoRecuperado] = c.tramos;
  const valor = lectura.valor;
  // P7: cualquier lectura reportada reinicia el reloj de "sin respuesta".
  const conLectura: EventoHipo = {
    ...evento,
    ultimaLecturaEn: lectura.fecha,
    avisosEnviados: 0,
    lecturas: [...evento.lecturas, lectura],
  };

  if (!c.antes_de_tiempo.cuenta_como_control && minutosEntre(evento.referenciaControlEn, lectura.fecha) < c.a_los_minutos) {
    // Antes de tiempo: solo esperar; si es menor que el umbral de nivel 2, con el mensaje de nivel 2.
    const nivel2 = h.niveles[1];
    const mensaje = c.antes_de_tiempo.mensaje_nivel_2_si_corresponde && valor < nivel2.menor_que ? nivel2.mensaje : null;
    return decision(conLectura, c.antes_de_tiempo.acciones, mensaje, cifras(reglas, valor));
  }
  const controlado: EventoHipo = { ...conLectura, referenciaControlEn: lectura.fecha };

  if (valor < h.inicio.menor_que) {
    // "Después de repetir": el control tras el segundo 15-15 (o más) sigue por debajo de 70.
    if (evento.quinceQuince >= h.urgencias.quince_quince_para_urgencias) {
      return cerrarPorUrgencias(controlado, [], reglas, valor);
    }
    const repetido: EventoHipo = {
      ...controlado,
      quinceQuince: evento.quinceQuince + 1,
      controlesSeguidos70a84: 0,
    };
    return decision(repetido, c.tramos[0].acciones, mensajeQuinceQuince(reglas, valor), cifras(reglas, valor));
  }

  if (valor >= tramoRecuperado.desde) {
    return decision({ ...controlado, estado: "recuperado" }, tramoRecuperado.acciones, null, cifras(reglas, valor));
  }

  // 70–84: la colación va una sola vez después de cada 15-15 (el primer control de la racha);
  // desde el segundo control seguido, medir cada 15 min y estar acompañado (alerta una vez).
  const seguidos = evento.controlesSeguidos70a84 + 1;
  const enRacha: EventoHipo = { ...controlado, controlesSeguidos70a84: seguidos };
  const colacion = seguidos === 1 || !c.colacion_70_84_una_vez_por_15_15 ? tramo70a84.acciones : [];
  const racha = seguidos >= c.dos_controles_seguidos_70_84.controles ? c.dos_controles_seguidos_70_84.acciones : [];
  const r = conAlertaSiSePide(enRacha, [...colacion, ...racha]);
  return decision(r.evento, r.acciones, null, cifras(reglas, valor));
}

/**
 * Síntomas de baja sin lectura: con señales de urgencia, urgencias; si puede medirse, pedir
 * la medición; si no, 15-15 que abre un evento (el reloj corre desde la apertura, P7).
 */
export function sintomasSinLectura(
  sintomas: { readonly puedeMedirse: boolean; readonly senales: readonly SenalUrgencia[] },
  ahora: Date,
  reglas: Reglas = REGLAS_V1,
): DecisionHipo {
  const s = reglas.hipoglucemia.sintomas_sin_lectura;
  if (sintomas.senales.some((x) => s.urgencias_si.includes(x))) {
    return senalesDeUrgencia(null, sintomas.senales, reglas);
  }
  if (sintomas.puedeMedirse) return decision(null, s.acciones, null, cifras(reglas));
  const evento: EventoHipo = {
    estado: "abierto",
    abiertoEn: ahora,
    ultimaLecturaEn: null,
    referenciaControlEn: ahora,
    quinceQuince: 1,
    controlesSeguidos70a84: 0,
    alertaCreada: false,
    avisosEnviados: 0,
    lecturas: [],
  };
  return decision(evento, [aplicar1515(reglas)], mensajeQuinceQuince(reglas, null), cifras(reglas));
}

/**
 * Señales de urgencia (confusión, desmayo, convulsión, no puede tragar, inconsciente), con o sin
 * evento abierto: urgencias; si no puede tragar o está inconsciente, nada por la boca. Con evento,
 * se cierra como urgencias y se crea la alerta si todavía no existe.
 */
export function senalesDeUrgencia(
  evento: EventoHipo | null,
  senales: readonly SenalUrgencia[],
  reglas: Reglas = REGLAS_V1,
): DecisionHipo {
  const u = reglas.hipoglucemia.urgencias;
  const conocidas = new Set<string>([...u.criterios, ...u.nada_por_la_boca_si]);
  const validas = senales.filter((x) => conocidas.has(x));
  if (validas.length === 0) throw new ErrorEntradaMotor("No hay señales de urgencia reconocidas");
  const nadaPorLaBoca = validas.some((x) => u.nada_por_la_boca_si.includes(x)) ? u.acciones_nada_por_la_boca : [];
  if (evento === null || evento.estado !== "abierto") {
    // Sin evento abierto también se crea la alerta (evitar duplicados le toca a la etapa 3).
    const acciones = u.crea_alerta_sin_evento ? [...nadaPorLaBoca, ALERTA] : nadaPorLaBoca;
    return decision(null, acciones, u.mensaje, cifras(reglas));
  }
  return cerrarPorUrgencias(evento, nadaPorLaBoca, reglas);
}

/** Señales que exigen urgencias con un evento abierto (hipoglucemia.json → urgencias). */
function esSenalDeUrgencia(reglas: Reglas, senal: string): boolean {
  const u = reglas.hipoglucemia.urgencias;
  return u.criterios.includes(senal) || u.nada_por_la_boca_si.includes(senal);
}

/**
 * Lectura menor de 70 con síntomas de alarma de glucosa alta (punto 1 del paso 6): urgencias con el
 * mensaje de urgencias de hipoglucemia; si puede tragar, el 15-15 mientras llega a urgencias (si no
 * puede tragar o está inconsciente, nada por la boca). El evento se abre (o se usa el abierto) y se
 * cierra como urgencias, con la alerta si todavía no existe.
 */
export function hipoglucemiaConSintomasDeAlarma(
  evento: EventoHipo | null,
  lectura: Lectura,
  senales: readonly SenalUrgencia[],
  reglas: Reglas = REGLAS_V1,
): DecisionHipo {
  return urgenciasConLecturaBaja(evento, lectura, senales, reglas.hipoglucemia.urgencias.con_sintomas_de_glucosa_alta, reglas);
}

/**
 * Lectura menor de 70 con una señal de urgencia (confusión, desmayo, convulsión, no puede tragar o
 * inconsciente) y sin evento abierto (punto 2 del paso 6): la misma regla que con síntomas de
 * alarma de glucosa alta. El evento se abre y se cierra como urgencias, con la alerta; si puede
 * tragar, el 15-15 mientras llega a urgencias; si no puede tragar o está inconsciente, nada por la boca.
 */
export function hipoglucemiaConSenalesDeUrgencia(
  lectura: Lectura,
  senales: readonly SenalUrgencia[],
  reglas: Reglas = REGLAS_V1,
): DecisionHipo {
  const s = reglas.hipoglucemia.urgencias.lectura_menor_70_con_senales_sin_evento;
  if (!senales.some((x) => s.senales.includes(x))) {
    throw new ErrorEntradaMotor("No hay señales de urgencia reconocidas");
  }
  return urgenciasConLecturaBaja(null, lectura, senales, s, reglas);
}

/** Regla común de las dos funciones anteriores (bloque de hipoglucemia.json → urgencias). */
function urgenciasConLecturaBaja(
  evento: EventoHipo | null,
  lectura: Lectura,
  senales: readonly SenalUrgencia[],
  c: {
    readonly mensaje: string;
    readonly acciones: readonly string[];
    readonly abre_y_cierra_evento_como: EstadoEvento;
    readonly crea_alerta: boolean;
  },
  reglas: Reglas,
): DecisionHipo {
  comprobarLectura(lectura);
  const h = reglas.hipoglucemia;
  const u = h.urgencias;
  if (lectura.valor >= h.inicio.menor_que) {
    throw new ErrorEntradaMotor(`Una lectura de ${lectura.valor} no es hipoglucemia: los síntomas de alarma se atienden como glucosa alta`);
  }
  const nadaPorLaBoca = senales.some((x) => u.nada_por_la_boca_si.includes(x));
  const acciones = nadaPorLaBoca ? u.acciones_nada_por_la_boca : c.acciones;
  const conQuinceQuince = nadaPorLaBoca ? 0 : 1;

  const base: EventoHipo =
    evento !== null && evento.estado === "abierto"
      ? {
          ...evento,
          ultimaLecturaEn: lectura.fecha,
          referenciaControlEn: lectura.fecha,
          quinceQuince: evento.quinceQuince + conQuinceQuince,
          avisosEnviados: 0,
          lecturas: [...evento.lecturas, lectura],
        }
      : {
          estado: "abierto",
          abiertoEn: lectura.fecha,
          ultimaLecturaEn: lectura.fecha,
          referenciaControlEn: lectura.fecha,
          quinceQuince: conQuinceQuince,
          controlesSeguidos70a84: 0,
          alertaCreada: false,
          avisosEnviados: 0,
          lecturas: [lectura],
        };
  const cerrado: EventoHipo = { ...base, estado: c.abre_y_cierra_evento_como };
  const r = c.crea_alerta ? conAlerta(cerrado, acciones) : { evento: cerrado, acciones: [...acciones] };
  return decision(r.evento, r.acciones, c.mensaje, cifras(reglas, lectura.valor));
}

/**
 * Síntomas de baja sin lectura con un evento abierto (punto 6 del paso 6): con señales de urgencia,
 * urgencias; si puede medirse, pedir la medición; si no, repetir el 15-15, que cuenta como un 15-15
 * más del evento. Ese 15-15 reinicia la cuenta de los minutos del siguiente control y los controles
 * seguidos de 70–84; el reloj de "sin respuesta" (P7) no cambia, porque no hubo lectura.
 */
export function sintomasConEventoAbierto(
  evento: EventoHipo,
  sintomas: { readonly puedeMedirse: boolean; readonly senales: readonly SenalUrgencia[] },
  ahora: Date,
  reglas: Reglas = REGLAS_V1,
): DecisionHipo {
  comprobarAbierto(evento);
  if (!(ahora instanceof Date) || Number.isNaN(ahora.getTime())) throw new ErrorEntradaMotor("Fecha inválida: ahora");
  if (sintomas.senales.some((x) => esSenalDeUrgencia(reglas, x))) {
    return senalesDeUrgencia(evento, sintomas.senales, reglas);
  }
  const s = reglas.hipoglucemia.sintomas_sin_lectura.con_evento_abierto;
  if (sintomas.puedeMedirse) return decision(evento, s.acciones, null, cifras(reglas));
  const repetido: EventoHipo = {
    ...evento,
    quinceQuince: evento.quinceQuince + (s.cuenta_como_15_15 ? 1 : 0),
    controlesSeguidos70a84: 0,
    referenciaControlEn: ahora,
  };
  return decision(repetido, [s.si_no_puede_medirse], mensajeQuinceQuince(reglas, null), cifras(reglas));
}

/**
 * Seguimiento sin respuesta (P7): cuenta desde la última lectura reportada o, si no hay, desde
 * la apertura. Avisos cada 15 min, alerta a los 30 (si no existe) y cierre "sin respuesta" a los 60.
 */
export function revisarSeguimiento(evento: EventoHipo, ahora: Date, reglas: Reglas = REGLAS_V1): DecisionSeguimiento {
  const s = reglas.hipoglucemia.seguimiento;
  const sr = s.sin_respuesta;
  if (evento.estado !== "abierto") {
    return Object.freeze({ ...decision(evento, [], null, cifras(reglas)), avisar: false });
  }
  const minutos = minutosEntre(evento.ultimaLecturaEn ?? evento.abiertoEn, ahora);

  if (minutos >= sr.cerrar_evento_a_los_minutos) {
    const cerrado: EventoHipo = { ...evento, estado: sr.estado_cierre };
    const r = conAlerta(cerrado, []);
    return Object.freeze({ ...decision(r.evento, r.acciones, null, cifras(reglas)), avisar: false });
  }

  const debidos = minutos >= s.primer_aviso_minutos ? Math.floor((minutos - s.primer_aviso_minutos) / s.repetir_cada_minutos) + 1 : 0;
  const avisar = debidos > evento.avisosEnviados;
  let actualizado: EventoHipo = { ...evento, avisosEnviados: Math.max(debidos, evento.avisosEnviados) };
  let acciones: string[] = avisar ? [s.accion_aviso] : [];
  if (minutos >= sr.minutos_para_alerta) {
    const r = conAlerta(actualizado, acciones);
    actualizado = r.evento;
    acciones = r.acciones;
  }
  return Object.freeze({ ...decision(actualizado, acciones, null, cifras(reglas)), avisar });
}
