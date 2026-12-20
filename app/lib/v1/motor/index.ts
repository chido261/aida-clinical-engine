// Exportaciones públicas del motor de reglas de AIDA v1 (etapa 2).
// La etapa 3 y el chat usan `decidir`; las funciones de cada paso quedan disponibles
// para el panel, el perfil y las pruebas.

export {
  decidir,
  type CasoDecision,
  type Decision,
  type EntradaDecision,
  type PatronesDecision,
  type SintomasEntrada,
} from "./decidir";

export {
  comprobarLectura,
  ErrorEntradaMotor,
  sinLecturasDeEvento,
  type Lectura,
  type Paciente,
  type Reglas,
} from "./tipos";

export { diaMexico, enDiasAnteriores, enUltimosDias, numeroDiaMexico, primeraDeCadaDia, ZONA_MEXICO } from "./fechas";

export { clasificarLectura, type CategoriaLectura, type ClasificacionLectura } from "./clasificar";

export {
  evaluarAvance,
  type CriterioLecturas,
  type CriterioMedicamentos,
  type ResultadoAvance,
} from "./avance";

export {
  caidaBrusca,
  lecturasBajasFrecuentes,
  tendencia,
  valorAltoSeMantiene,
  type ResultadoCaidaBrusca,
  type ResultadoLecturasBajas,
  type ResultadoPatron,
  type ResultadoTendencia,
  type ResultadoValorAlto,
} from "./patrones";

export {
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
  type EstadoEvento,
  type EventoHipo,
  type SenalUrgencia,
} from "./hipoglucemia";
