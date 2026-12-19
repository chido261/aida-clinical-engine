import { z } from "zod";
import fasesJson from "@/config/clinica/v1/fases.json";
import lecturasJson from "@/config/clinica/v1/lecturas.json";
import patronesJson from "@/config/clinica/v1/patrones.json";
import hipoglucemiaJson from "@/config/clinica/v1/hipoglucemia.json";
import glucosaAltaJson from "@/config/clinica/v1/glucosa-alta.json";
import frutaJson from "@/config/clinica/v1/fruta.json";
import platoJson from "@/config/clinica/v1/plato.json";
import notificacionesJson from "@/config/clinica/v1/notificaciones.json";
import principiosJson from "@/config/clinica/v1/principios.json";
import medicamentosJson from "@/config/clinica/v1/medicamentos.json";
import {
  esquemaArchivoFases,
  esquemaArchivoFruta,
  esquemaArchivoGlucosaAlta,
  esquemaArchivoHipoglucemia,
  esquemaArchivoLecturas,
  esquemaArchivoMedicamentos,
  esquemaArchivoNotificaciones,
  esquemaArchivoPatrones,
  esquemaArchivoPlato,
  esquemaArchivoPrincipios,
  type ArchivoFases,
  type ArchivoFruta,
  type ArchivoGlucosaAlta,
  type ArchivoHipoglucemia,
  type ArchivoLecturas,
  type ArchivoMedicamentos,
  type ArchivoNotificaciones,
  type ArchivoPatrones,
  type ArchivoPlato,
  type ArchivoPrincipios,
  type Fase,
  type IdFase,
} from "./esquemas";

// Carga y congela la configuración clínica inicial de AIDA v1.
// Si un archivo de config/clinica/v1 no cumple su esquema, la app falla al arrancar
// con un mensaje claro, en lugar de usar valores clínicos incorrectos.

// Tipo mapeado: conserva listas y tuplas (por ejemplo niveles[0] y niveles[1]), solo de lectura.
type SoloLectura<T> = T extends object ? { readonly [K in keyof T]: SoloLectura<T[K]> } : T;

function congelar<T>(valor: T): SoloLectura<T> {
  if (valor !== null && typeof valor === "object") {
    for (const hijo of Object.values(valor)) congelar(hijo);
    Object.freeze(valor);
  }
  return valor as SoloLectura<T>;
}

function validar<T>(esquema: z.ZodType<T>, datos: unknown, origen: string): T {
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    throw new Error(`Configuración clínica inválida en ${origen}:\n${z.prettifyError(resultado.error)}`);
  }
  return resultado.data;
}

/** Valida datos con el esquema de fases; lanza un error legible si algo no cumple. */
export function validarFases(datos: unknown, origen = "config/clinica/v1/fases.json"): ArchivoFases {
  return validar(esquemaArchivoFases, datos, origen);
}

/** Valida datos con el esquema de lecturas; lanza un error legible si algo no cumple. */
export function validarLecturas(datos: unknown, origen = "config/clinica/v1/lecturas.json"): ArchivoLecturas {
  return validar(esquemaArchivoLecturas, datos, origen);
}

/** Valida datos con el esquema de patrones; lanza un error legible si algo no cumple. */
export function validarPatrones(datos: unknown, origen = "config/clinica/v1/patrones.json"): ArchivoPatrones {
  return validar(esquemaArchivoPatrones, datos, origen);
}

/** Valida datos con el esquema de hipoglucemia; lanza un error legible si algo no cumple. */
export function validarHipoglucemia(
  datos: unknown,
  origen = "config/clinica/v1/hipoglucemia.json",
): ArchivoHipoglucemia {
  return validar(esquemaArchivoHipoglucemia, datos, origen);
}

/** Valida datos con el esquema de glucosa alta; lanza un error legible si algo no cumple. */
export function validarGlucosaAlta(
  datos: unknown,
  origen = "config/clinica/v1/glucosa-alta.json",
): ArchivoGlucosaAlta {
  return validar(esquemaArchivoGlucosaAlta, datos, origen);
}

const ruta = (archivo: string) => `config/clinica/v1/${archivo}`;

/** Valida datos con el esquema de fruta; lanza un error legible si algo no cumple. */
export const validarFruta = (datos: unknown, origen = ruta("fruta.json")): ArchivoFruta =>
  validar(esquemaArchivoFruta, datos, origen);

/** Valida datos con el esquema de plato; lanza un error legible si algo no cumple. */
export const validarPlato = (datos: unknown, origen = ruta("plato.json")): ArchivoPlato =>
  validar(esquemaArchivoPlato, datos, origen);

/** Valida datos con el esquema de notificaciones; lanza un error legible si algo no cumple. */
export const validarNotificaciones = (datos: unknown, origen = ruta("notificaciones.json")): ArchivoNotificaciones =>
  validar(esquemaArchivoNotificaciones, datos, origen);

/** Valida datos con el esquema de principios; lanza un error legible si algo no cumple. */
export const validarPrincipios = (datos: unknown, origen = ruta("principios.json")): ArchivoPrincipios =>
  validar(esquemaArchivoPrincipios, datos, origen);

/** Valida datos con el esquema de medicamentos; lanza un error legible si algo no cumple. */
export const validarMedicamentos = (datos: unknown, origen = ruta("medicamentos.json")): ArchivoMedicamentos =>
  validar(esquemaArchivoMedicamentos, datos, origen);

// structuredClone: se congela una copia validada, no el módulo JSON importado.
const archivoFases = validarFases(structuredClone(fasesJson));
const archivoLecturas = validarLecturas(structuredClone(lecturasJson));
const archivoPatrones = validarPatrones(structuredClone(patronesJson));
const archivoHipoglucemia = validarHipoglucemia(structuredClone(hipoglucemiaJson));
const archivoGlucosaAlta = validarGlucosaAlta(structuredClone(glucosaAltaJson));
const archivoFruta = validarFruta(structuredClone(frutaJson));
const archivoPlato = validarPlato(structuredClone(platoJson));
const archivoNotificaciones = validarNotificaciones(structuredClone(notificacionesJson));
const archivoPrincipios = validarPrincipios(structuredClone(principiosJson));
const archivoMedicamentos = validarMedicamentos(structuredClone(medicamentosJson));

/** Reglas clínicas iniciales de la v1, validadas y congeladas (no se pueden modificar). */
export const REGLAS_V1 = congelar({
  unidad: archivoFases.unidad,
  fases: archivoFases.fases,
  lecturas: archivoLecturas,
  patrones: archivoPatrones,
  hipoglucemia: archivoHipoglucemia,
  glucosaAlta: archivoGlucosaAlta,
  fruta: archivoFruta,
  plato: archivoPlato,
  notificaciones: archivoNotificaciones,
  principios: archivoPrincipios,
  medicamentos: archivoMedicamentos,
});

export type ReglasV1 = typeof REGLAS_V1;
export type FaseV1 = SoloLectura<Fase>;

export function obtenerFase(id: IdFase): FaseV1 {
  const fase = REGLAS_V1.fases.find((f) => f.id === id);
  if (!fase) throw new Error(`Fase no encontrada en REGLAS_V1: ${id}`);
  return fase;
}
