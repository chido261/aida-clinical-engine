import { REGLAS_V1 } from "../config/cargar";
import type { IdMomento } from "../config/esquemas";
import { clasificarLectura, type CategoriaLectura } from "./clasificar";
import { diaMexico, enDiasAnteriores, enUltimosDias, primeraDeCadaDia } from "./fechas";
import { comprobarLectura, sinLecturasDeEvento, type Lectura, type Paciente, type Reglas } from "./tipos";

// Patrones de varias lecturas (docs/v1/reglas-clinicas-v1.md): lecturas bajas frecuentes,
// caída brusca, tendencia y valor alto que se mantiene. Cada función recibe la lectura
// actual y el historial (puede incluir o no la lectura actual) y solo dice si la condición
// se cumple: evitar alertas repetidas y quitar acciones repetidas les toca a la etapa 3
// y a decidir.ts. Ninguna cifra clínica vive aquí: todo sale de `reglas`.

export interface ResultadoPatron {
  readonly activa: boolean;
  /** Identificadores de acción de config/clinica/v1; vacío si no se activa. */
  readonly acciones: readonly string[];
  /** Cifras de glucosa que el validador dejará pasar. */
  readonly cifrasPermitidas: readonly number[];
}

export interface ResultadoLecturasBajas extends ResultadoPatron {
  /** Ayunos al despertar de 70–79 en la ventana (uno por día). */
  readonly conteo: number;
}

export interface ResultadoCaidaBrusca extends ResultadoPatron {
  /** Promedio sin redondear de los ayunos de los días anteriores; null si no hay ayunos. */
  readonly promedioPrevio: number | null;
  readonly n: number;
}

export interface ResultadoTendencia extends ResultadoPatron {
  /** La lectura está arriba de la meta, pertenece a un grupo y hay lecturas previas suficientes. */
  readonly evaluada: boolean;
  /** La lectura es menor que el promedio previo (si es igual, no mejora). */
  readonly mejora: boolean;
  /** Promedio sin redondear; para mencionarlo se usa el redondeado de cifrasPermitidas. */
  readonly promedioPrevio: number | null;
  readonly n: number;
}

export interface ResultadoValorAlto extends ResultadoPatron {
  /** Primera y última lectura de la racha; null si no se activa. */
  readonly desde: Date | null;
  readonly hasta: Date | null;
}

const MS_POR_HORA = 60 * 60 * 1000;

/** Categorías de clasificarLectura que están arriba de la meta del momento. */
const CATEGORIAS_ARRIBA: ReadonlySet<CategoriaLectura> = new Set<CategoriaLectura>([
  "ayuno_arriba_de_meta",
  "dos_horas_arriba_de_meta",
  "antes_de_comida_arriba_de_meta",
]);

const enRango = (valor: number, r: { min: number; max: number; incluye_extremos: boolean }) =>
  r.incluye_extremos ? valor >= r.min && valor <= r.max : valor > r.min && valor < r.max;

const sinRepetir = <T>(xs: readonly T[]): readonly T[] => Object.freeze([...new Set(xs)]);

/** Historial con la lectura actual incluida una sola vez, todo comprobado. */
function conActual(actual: Lectura, lecturas: readonly Lectura[]): Lectura[] {
  comprobarLectura(actual);
  for (const l of lecturas) comprobarLectura(l);
  return lecturas.includes(actual) ? [...lecturas] : [...lecturas, actual];
}

/** Momentos de un grupo de patrones (lecturas.json → grupo_patrones). */
function momentosDelGrupo(reglas: Reglas, grupo: string): ReadonlySet<IdMomento> {
  return new Set(reglas.lecturas.momentos.filter((m) => m.grupo_patrones === grupo).map((m) => m.id));
}

const delGrupo = (lecturas: readonly Lectura[], momentos: ReadonlySet<IdMomento>) =>
  lecturas.filter((l) => l.momento !== null && momentos.has(l.momento));

/** La lectura es la primera de su grupo en su día (si no, no es un ayuno real al despertar). */
function esPrimeraDelDia(actual: Lectura, delMismoGrupo: readonly Lectura[]): boolean {
  const dia = diaMexico(actual.fecha);
  return !delMismoGrupo.some((l) => l !== actual && diaMexico(l.fecha) === dia && l.fecha < actual.fecha);
}

const sinHipoglucemias = (lecturas: readonly Lectura[], excluye: boolean, reglas: Reglas) =>
  excluye ? lecturas.filter((l) => l.valor >= reglas.hipoglucemia.inicio.menor_que) : [...lecturas];

/** Las lecturas de un evento de hipoglucemia abierto cuentan para los patrones (por regla, no). */
const cuentanEnEvento = (reglas: Reglas) => reglas.hipoglucemia.control.lecturas_dentro_del_evento.cuentan_para_patrones;

/** Lecturas válidas para un conteo o promedio: sin las del evento y, si la regla lo pide, sin hipoglucemias. */
const validasParaPatron = (lecturas: readonly Lectura[], excluyeHipo: boolean, reglas: Reglas) =>
  sinHipoglucemias(sinLecturasDeEvento(lecturas, cuentanEnEvento(reglas)), excluyeHipo, reglas);

/** La lectura actual puede activar un patrón (no se tomó dentro de un evento, o la regla lo permite). */
const actualFueraDeEvento = (actual: Lectura, reglas: Reglas) => cuentanEnEvento(reglas) || !actual.dentroDeEvento;

const suma = (lecturas: readonly Lectura[]) => lecturas.reduce((s, l) => s + l.valor, 0);

/**
 * Lecturas bajas frecuentes: en N días (incluido hoy), al menos el mínimo de ayunos al
 * despertar de 70–79, uno por día. Solo se evalúa si la lectura actual es uno de ellos.
 */
export function lecturasBajasFrecuentes(
  actual: Lectura,
  lecturas: readonly Lectura[],
  paciente: Paciente,
  ahora: Date,
  reglas: Reglas = REGLAS_V1,
): ResultadoLecturasBajas {
  const lb = reglas.patrones.lecturas_bajas_frecuentes;
  const cifrasPermitidas = sinRepetir([lb.min, lb.max]);
  const todas = conActual(actual, lecturas);
  const ayunos = delGrupo(todas, momentosDelGrupo(reglas, lb.grupo));
  const inactiva = { activa: false, acciones: sinRepetir<string>([]), cifrasPermitidas };

  const actualCuenta =
    ayunos.includes(actual) &&
    actualFueraDeEvento(actual, reglas) &&
    enRango(actual.valor, lb) &&
    (!lb.solo_primero_del_dia || esPrimeraDelDia(actual, ayunos));
  if (!actualCuenta) return Object.freeze({ ...inactiva, conteo: 0 });

  const enVentana = enUltimosDias(ayunos, ahora, lb.ventana_dias);
  const unoPorDia = lb.solo_primero_del_dia ? primeraDeCadaDia(enVentana) : enVentana;
  const validos = validasParaPatron(unoPorDia, lb.excluye_hipoglucemias, reglas);
  const conteo = validos.filter((l) => enRango(l.valor, lb)).length;
  if (conteo < lb.minimo_lecturas) return Object.freeze({ ...inactiva, conteo });

  const acciones = paciente.tomaMedicamentos
    ? lb.con_medicamentos.acciones
    : [lb.sin_medicamentos[paciente.fase].accion];
  return Object.freeze({ activa: true, acciones: sinRepetir(acciones), cifrasPermitidas, conteo });
}

/**
 * Caída brusca (solo con medicamentos): ayuno al despertar de 70–79 cuando el promedio de
 * los ayunos de los N días anteriores (sin el día de la lectura) es igual o mayor que el mínimo.
 */
export function caidaBrusca(
  actual: Lectura,
  lecturas: readonly Lectura[],
  paciente: Paciente,
  reglas: Reglas = REGLAS_V1,
): ResultadoCaidaBrusca {
  const cb = reglas.patrones.caida_brusca;
  const cifrasPermitidas = sinRepetir([actual.valor, cb.promedio_previo_minimo, cb.lectura.min, cb.lectura.max]);
  const todas = conActual(actual, lecturas);
  const ayunos = delGrupo(todas, momentosDelGrupo(reglas, cb.grupo));
  const inactiva = (promedioPrevio: number | null, n: number): ResultadoCaidaBrusca =>
    Object.freeze({ activa: false, acciones: sinRepetir<string>([]), cifrasPermitidas, promedioPrevio, n });

  if (cb.solo_con_medicamentos && !paciente.tomaMedicamentos) return inactiva(null, 0);
  const actualCuenta =
    ayunos.includes(actual) &&
    actualFueraDeEvento(actual, reglas) &&
    enRango(actual.valor, cb.lectura) &&
    (!cb.solo_primero_del_dia || esPrimeraDelDia(actual, ayunos));
  if (!actualCuenta) return inactiva(null, 0);

  const previos = enDiasAnteriores(ayunos, actual.fecha, cb.promedio_ventana_dias);
  const unoPorDia = cb.solo_primero_del_dia ? primeraDeCadaDia(previos) : previos;
  const validos = validasParaPatron(unoPorDia, cb.excluye_hipoglucemias, reglas);
  const n = validos.length;
  const total = suma(validos);
  const promedioPrevio = n > 0 ? total / n : null;
  // Sin redondear: promedio ≥ mínimo  ⇔  suma ≥ mínimo × n.
  const activa = n >= cb.promedio_minimo_lecturas && total >= cb.promedio_previo_minimo * n;
  if (!activa) return inactiva(promedioPrevio, n);
  return Object.freeze({ activa, acciones: sinRepetir(cb.acciones), cifrasPermitidas, promedioPrevio, n });
}

/**
 * Tendencia: una lectura arriba de la meta se compara con el promedio de los N días anteriores
 * del mismo grupo (ayuno con ayuno, 2 h con 2 h), si hay lecturas suficientes. Mejora si es menor.
 */
export function tendencia(
  actual: Lectura,
  lecturas: readonly Lectura[],
  paciente: Paciente,
  reglas: Reglas = REGLAS_V1,
): ResultadoTendencia {
  const t = reglas.patrones.tendencia;
  const todas = conActual(actual, lecturas);
  const noEvaluada = (promedioPrevio: number | null, n: number): ResultadoTendencia =>
    Object.freeze({
      activa: false,
      evaluada: false,
      mejora: false,
      acciones: sinRepetir<string>([]),
      cifrasPermitidas: sinRepetir([actual.valor]),
      promedioPrevio,
      n,
    });

  const grupo = reglas.lecturas.momentos.find((m) => m.id === actual.momento)?.grupo_patrones ?? null;
  if (grupo === null || !t.grupos.includes(grupo)) return noEvaluada(null, 0);
  if (!actualFueraDeEvento(actual, reglas)) return noEvaluada(null, 0);
  const categoria = clasificarLectura(actual, paciente, reglas).categoria;
  if (t.solo_si_arriba_de_meta && !CATEGORIAS_ARRIBA.has(categoria)) return noEvaluada(null, 0);

  const esAyuno = grupo === "ayuno_al_despertar";
  const unoPorDia = esAyuno && t.ayuno_solo_primero_del_dia;
  const delMismoGrupo = delGrupo(todas, momentosDelGrupo(reglas, grupo));
  if (unoPorDia && !esPrimeraDelDia(actual, delMismoGrupo)) return noEvaluada(null, 0);

  const previos = enDiasAnteriores(delMismoGrupo, actual.fecha, t.ventana_dias);
  const validos = validasParaPatron(unoPorDia ? primeraDeCadaDia(previos) : previos, t.excluye_hipoglucemias, reglas);
  const n = validos.length;
  const total = suma(validos);
  const promedioPrevio = n > 0 ? total / n : null;
  if (n < t.minimo_lecturas || promedioPrevio === null) return noEvaluada(promedioPrevio, n);

  // Sin redondear: lectura < promedio  ⇔  lectura × n < suma.
  const mejora = actual.valor * n < total;
  return Object.freeze({
    activa: mejora,
    evaluada: true,
    mejora,
    acciones: sinRepetir(mejora ? t.acciones_si_mejora : []),
    // El promedio solo se redondea para mencionarlo (reglas: "lo redondea al entero más cercano").
    cifrasPermitidas: sinRepetir([actual.valor, Math.round(promedioPrevio)]),
    promedioPrevio,
    n,
  });
}

/**
 * Valor alto que se mantiene: racha de lecturas consecutivas mayores que el umbral que termina
 * en la lectura actual, dentro de los últimos N días, con al menos el mínimo de lecturas y
 * separadas por más de las horas indicadas. Las lecturas de un evento de hipoglucemia sí
 * cortan la racha (decisión de David, 19-dic-2026).
 */
export function valorAltoSeMantiene(
  actual: Lectura,
  lecturas: readonly Lectura[],
  ahora: Date,
  reglas: Reglas = REGLAS_V1,
): ResultadoValorAlto {
  const s = reglas.glucosaAlta.se_mantiene;
  const todas = conActual(actual, lecturas);
  const inactiva: ResultadoValorAlto = Object.freeze({
    activa: false,
    acciones: sinRepetir<string>([]),
    cifrasPermitidas: sinRepetir([actual.valor, s.mayor_que]),
    desde: null,
    hasta: null,
  });
  if (actual.valor <= s.mayor_que) return inactiva;

  const hastaActual = enUltimosDias(todas, ahora, s.ventana_dias)
    .filter((l) => l.fecha.getTime() <= actual.fecha.getTime())
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  const racha: Lectura[] = [];
  for (let i = hastaActual.length - 1; i >= 0 && hastaActual[i].valor > s.mayor_que; i--) racha.unshift(hastaActual[i]);
  if (racha.length < s.minimo_lecturas) return inactiva;

  const desde = racha[0].fecha;
  const hasta = racha[racha.length - 1].fecha;
  if (hasta.getTime() - desde.getTime() <= s.separadas_mas_de_horas * MS_POR_HORA) return inactiva;
  return Object.freeze({
    activa: true,
    acciones: sinRepetir([s.accion]),
    cifrasPermitidas: sinRepetir([...racha.map((l) => l.valor), s.mayor_que]),
    desde,
    hasta,
  });
}
