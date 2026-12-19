import { REGLAS_V1 } from "../config/cargar";
import type { IdFase, IdMomento } from "../config/esquemas";
import { comprobarLectura, type Lectura, type Paciente, type Reglas } from "./tipos";

// Clasificación de una lectura con la meta de la fase activa del paciente
// (docs/v1/reglas-clinicas-v1.md, "Rangos meta y respuesta a lecturas" e "Hipoglucemia").
// Ninguna cifra clínica vive aquí: todos los umbrales salen de `reglas`.
// Los síntomas de alarma (urgencias) no se evalúan aquí, sino en decidir.ts.

export type CategoriaLectura =
  | "hipoglucemia_nivel_2"
  | "hipoglucemia_nivel_1"
  | "en_rango_baja"
  | "dentro_de_meta"
  | "ayuno_arriba_de_meta"
  | "dos_horas_arriba_de_meta"
  | "antes_de_comida_arriba_de_meta"
  | "antes_de_dormir_ok"
  | "antes_de_dormir_arriba"
  | "momento_no_indicado";

export interface ClasificacionLectura {
  readonly categoria: CategoriaLectura;
  /** Identificadores de acción de config/clinica/v1, en orden y sin repetir. */
  readonly acciones: readonly string[];
  /** Mensaje de seguridad fijo (seguridad_*), o null si la IA redacta. */
  readonly mensaje: string | null;
  /** La lectura abre un evento de hipoglucemia (15-15). */
  readonly abreEvento: boolean;
  /**
   * Cifras de glucosa que el validador dejará pasar: la lectura y los límites del rango aplicado
   * (en hipoglucemia, el umbral de inicio y el de recuperado).
   */
  readonly cifrasPermitidas: readonly number[];
}

/** Momentos con meta en ayuno que no son el ayuno al despertar (reglas: "Antes de comer o antes de cenar"). */
const MOMENTOS_ANTES_DE_COMIDA: ReadonlySet<IdMomento> = new Set<IdMomento>(["antes_de_comer", "antes_de_cenar"]);

const enRango = (valor: number, min: number, max: number, incluyeExtremos: boolean) =>
  incluyeExtremos ? valor >= min && valor <= max : valor > min && valor < max;

const sinRepetir = <T>(xs: readonly T[]): readonly T[] => Object.freeze([...new Set(xs)]);

function resultado(
  categoria: CategoriaLectura,
  acciones: readonly string[],
  cifras: readonly number[],
  mensaje: string | null = null,
  abreEvento = false,
): ClasificacionLectura {
  return Object.freeze({
    categoria,
    acciones: sinRepetir(acciones),
    mensaje,
    abreEvento,
    cifrasPermitidas: sinRepetir(cifras),
  });
}

type Respuestas = Reglas["lecturas"]["respuestas"];
function respuesta<I extends Respuestas[number]["id"]>(reglas: Reglas, id: I): Extract<Respuestas[number], { id: I }> {
  const r = reglas.lecturas.respuestas.find((x) => x.id === id);
  if (!r) throw new Error(`Falta la respuesta ${id} en lecturas`);
  return r as Extract<Respuestas[number], { id: I }>;
}

function fase(reglas: Reglas, id: IdFase) {
  const f = reglas.fases.find((x) => x.id === id);
  if (!f) throw new Error(`Fase no encontrada en las reglas: ${id}`);
  return f;
}

/**
 * Hipoglucemia: toda lectura menor que el umbral de inicio, con o sin momento.
 * Cifras permitidas: la lectura, el umbral de inicio y el de recuperado (decisión de David, 19-dic-2026).
 */
function clasificarHipoglucemia(valor: number, reglas: Reglas): ClasificacionLectura {
  const h = reglas.hipoglucemia;
  const [nivel1, nivel2] = h.niveles;
  const acciones = [h.sintomas_sin_lectura.si_no_puede_medirse];
  const abre = h.seguimiento.abre_evento;
  const cifras = [valor, h.inicio.menor_que, h.control.recuperado_desde];
  if (valor < nivel2.menor_que) {
    return resultado("hipoglucemia_nivel_2", acciones, cifras, nivel2.mensaje, abre);
  }
  if (enRango(valor, nivel1.min, nivel1.max, nivel1.incluye_extremos)) {
    return resultado("hipoglucemia_nivel_1", acciones, cifras, nivel1.mensaje, abre);
  }
  throw new Error(`La configuración de hipoglucemia no cubre la lectura ${valor}`);
}

/** Respuesta de 70–79: con medicamentos, consultar al médico y además la acción de la fase (P6). */
function accionesEnRangoBaja(paciente: Paciente, reglas: Reglas): readonly string[] {
  const baja = respuesta(reglas, "en_rango_baja");
  const medicamentos = paciente.tomaMedicamentos ? baja.acciones_si_toma_medicamentos : [];
  return [...medicamentos, ...baja.acciones_por_fase[paciente.fase]];
}

/** Valor alto sin síntomas: la respuesta de la tabla y lo que glucosa alta agrega (volver a medir). */
function conValorAlto(acciones: readonly string[], reglas: Reglas): readonly string[] {
  return [...acciones, ...reglas.glucosaAlta.sin_sintomas.solo_agrega_a_tabla];
}

/**
 * Clasifica una lectura con la meta de la fase activa del paciente.
 * Orden: hipoglucemia (sin preguntar el momento, P5) → momento no indicado → 70–79 →
 * antes de dormir → meta del momento (ayuno o 2 h).
 */
export function clasificarLectura(
  lectura: Lectura,
  paciente: Paciente,
  reglas: Reglas = REGLAS_V1,
): ClasificacionLectura {
  const { valor, momento } = comprobarLectura(lectura);

  if (valor < reglas.hipoglucemia.inicio.menor_que) return clasificarHipoglucemia(valor, reglas);

  if (momento === null) {
    return resultado("momento_no_indicado", respuesta(reglas, "momento_no_indicado").acciones, [valor]);
  }

  const baja = respuesta(reglas, "en_rango_baja");
  const esBaja = enRango(valor, baja.min, baja.max, baja.incluye_extremos);
  const configMomento = reglas.lecturas.momentos.find((m) => m.id === momento);
  if (!configMomento) throw new Error(`Momento no encontrado en lecturas: ${momento}`);

  // Antes de dormir no se interpreta con rangos: solo la regla de dormir; 70–79 recibe también su respuesta (P4).
  if (configMomento.interpreta_con === null) {
    const d = reglas.lecturas.antes_de_dormir;
    const debajo = valor < d.dormir_menor_que;
    const accionesDormir = debajo ? d.acciones_debajo : d.acciones_arriba;
    if (esBaja) {
      return resultado(
        "en_rango_baja",
        [...accionesEnRangoBaja(paciente, reglas), ...accionesDormir],
        [valor, baja.min, baja.max, d.dormir_menor_que],
      );
    }
    return resultado(debajo ? "antes_de_dormir_ok" : "antes_de_dormir_arriba", accionesDormir, [
      valor,
      d.dormir_menor_que,
    ]);
  }

  if (esBaja) {
    return resultado("en_rango_baja", accionesEnRangoBaja(paciente, reglas), [valor, baja.min, baja.max]);
  }

  const f = fase(reglas, paciente.fase);
  const dentro = respuesta(reglas, "dentro_de_meta").acciones;

  if (configMomento.interpreta_con === "meta_ayuno") {
    const meta = f.meta_ayuno;
    const cifras = [valor, meta.min, meta.max];
    if (enRango(valor, meta.min, meta.max, meta.incluye_extremos)) return resultado("dentro_de_meta", dentro, cifras);
    if (valor > meta.max) {
      return MOMENTOS_ANTES_DE_COMIDA.has(momento)
        ? resultado(
            "antes_de_comida_arriba_de_meta",
            conValorAlto(respuesta(reglas, "antes_de_comida_arriba_de_meta").acciones, reglas),
            cifras,
          )
        : resultado("ayuno_arriba_de_meta", conValorAlto(respuesta(reglas, "ayuno_arriba_de_meta").acciones, reglas), cifras);
    }
    throw new Error(`Las reglas no tienen respuesta para ${valor} en ${momento} (${paciente.fase})`);
  }

  const meta = f.meta_2h;
  const cifras = [valor, meta.max];
  const dentroDe2h = meta.incluye_max ? valor <= meta.max : valor < meta.max;
  if (dentroDe2h) return resultado("dentro_de_meta", dentro, cifras);
  return resultado(
    "dos_horas_arriba_de_meta",
    conValorAlto(respuesta(reglas, "dos_horas_arriba_de_meta").acciones, reglas),
    cifras,
  );
}
