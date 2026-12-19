import { describe, expect, it } from "vitest";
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
  REGLAS_V1,
  obtenerFase,
  validarFases,
  validarFruta,
  validarGlucosaAlta,
  validarHipoglucemia,
  validarLecturas,
  validarMedicamentos,
  validarNotificaciones,
  validarPatrones,
  validarPlato,
  validarPrincipios,
} from "./cargar";
import { idsFase } from "./esquemas";

// Carga de la configuración: REGLAS_V1 congelado y esquema que rechaza datos mal formados.
// Las cifras se toman del propio JSON; aquí no se escribe ningún valor clínico.

type Editable = Record<string, unknown>;
const copia = () => structuredClone(fasesJson) as unknown as { fases: Editable[] } & Editable;
const fase = (datos: { fases: Editable[] }, i: number) => datos.fases[i];
const meta = (f: Editable) => f.meta_ayuno as Editable & { min: number; max: number };

describe("cargar fases.json", () => {
  it("REGLAS_V1 trae las 3 fases en orden", () => {
    expect(REGLAS_V1.fases.map((f) => f.id)).toEqual([...idsFase]);
    expect(obtenerFase("FASE_2")).toBe(REGLAS_V1.fases[2]);
  });

  it("REGLAS_V1 está congelado a cualquier profundidad", () => {
    const f1 = obtenerFase("FASE_1");
    expect(Object.isFrozen(REGLAS_V1)).toBe(true);
    expect(Object.isFrozen(f1.meta_ayuno)).toBe(true);
    expect(Object.isFrozen(f1.avance!.ayuno.fuentes[0])).toBe(true);
    expect(() => {
      (f1.meta_ayuno as { max: number }).max = 0;
    }).toThrow(TypeError);
  });

  it("acepta el fases.json actual", () => {
    expect(() => validarFases(copia())).not.toThrow();
  });

  const casosInvalidos: Array<[string, (d: ReturnType<typeof copia>) => void]> = [
    ["meta en ayuno con min mayor que max", (d) => {
      const m = meta(fase(d, 0));
      m.min = m.max + 1;
    }],
    ["campo desconocido", (d) => {
      fase(d, 0).campo_extra = true;
    }],
    ["protocolo inexistente", (d) => {
      fase(d, 0).protocolo = 3;
    }],
    ["Diagnóstico con bloque avance", (d) => {
      fase(d, 0).avance = fase(d, 1).avance;
    }],
    ["FASE_1 sin bloque avance", (d) => {
      fase(d, 1).avance = null;
    }],
    ["duración null sin cita", (d) => {
      delete fase(d, 1).duracion_fuente;
    }],
    ["fases en otro orden", (d) => {
      d.fases.reverse();
    }],
    ["porcentaje mayor que 100", (d) => {
      (fase(d, 1).medicamentos as Editable).reduccion_minima_pct = 101;
    }],
    ["cita vacía", (d) => {
      (fase(d, 0).fuente as Editable).cita = "";
    }],
  ];

  it.each(casosInvalidos)("rechaza: %s", (_nombre, romper) => {
    const datos = copia();
    romper(datos);
    expect(() => validarFases(datos)).toThrow(/Configuración clínica inválida/);
  });
});

describe("cargar lecturas.json y patrones.json", () => {
  const copiaLecturas = () => structuredClone(lecturasJson) as unknown as Editable & { momentos: Editable[]; respuestas: Editable[] };
  const copiaPatrones = () => structuredClone(patronesJson) as unknown as Record<string, Editable>;

  it("acepta los archivos actuales y los congela", () => {
    expect(() => validarLecturas(copiaLecturas())).not.toThrow();
    expect(() => validarPatrones(copiaPatrones())).not.toThrow();
    expect(Object.isFrozen(REGLAS_V1.lecturas.momentos[0])).toBe(true);
    expect(Object.isFrozen(REGLAS_V1.patrones.tendencia.grupos)).toBe(true);
  });

  const lecturasInvalidas: Array<[string, (d: ReturnType<typeof copiaLecturas>) => void]> = [
    ["momento desconocido", (d) => {
      d.momentos[0].id = "a_media_tarde";
    }],
    ["momento repetido", (d) => {
      d.momentos[1].id = d.momentos[0].id;
    }],
    ["antes de dormir contando para avance", (d) => {
      d.momentos[6].cuenta_para_avance = true;
    }],
    ["momento de 2 h en el grupo de ayuno", (d) => {
      d.momentos[1].grupo_patrones = "ayuno_al_despertar";
    }],
    ["plan diario con antes de dormir", (d) => {
      (d.plan_diario as Editable).momentos = ["ayuno_al_despertar", "antes_de_dormir"];
    }],
    ["plan diario con fase inexistente", (d) => {
      (d.plan_diario as Editable).fases = ["FASE_3"];
    }],
    ["falta una respuesta", (d) => {
      d.respuestas.pop();
    }],
    ["acción con espacios", (d) => {
      d.respuestas[1].acciones = ["Reconocer el logro"];
    }],
  ];

  it.each(lecturasInvalidas)("lecturas rechaza: %s", (_nombre, romper) => {
    const datos = copiaLecturas();
    romper(datos);
    expect(() => validarLecturas(datos)).toThrow(/Configuración clínica inválida en config\/clinica\/v1\/lecturas.json/);
  });

  const patronesInvalidos: Array<[string, (d: ReturnType<typeof copiaPatrones>) => void]> = [
    ["rango bajo invertido", (d) => {
      const lb = d.lecturas_bajas_frecuentes as Editable & { min: number; max: number };
      lb.min = lb.max + 1;
    }],
    ["grupo de tendencia desconocido", (d) => {
      d.tendencia.grupos = ["antes_de_comer"];
    }],
    ["caída brusca con grupo de 2 h", (d) => {
      d.caida_brusca.grupo = "dos_horas";
    }],
    ["Fase 1 sin la oferta de Fase 2", (d) => {
      ((d.lecturas_bajas_frecuentes.sin_medicamentos as Editable).FASE_1 as Editable).accion = "otra";
    }],
  ];

  it.each(patronesInvalidos)("patrones rechaza: %s", (_nombre, romper) => {
    const datos = copiaPatrones();
    romper(datos);
    expect(() => validarPatrones(datos)).toThrow(/Configuración clínica inválida en config\/clinica\/v1\/patrones.json/);
  });
});

describe("cargar hipoglucemia.json y glucosa-alta.json", () => {
  type Hipo = Record<string, Editable> & { niveles: Editable[] };
  const copiaHipo = () => structuredClone(hipoglucemiaJson) as unknown as Hipo;
  const copiaAlta = () => structuredClone(glucosaAltaJson) as unknown as Record<string, Editable>;
  const tramos = (d: Hipo) => d.control.tramos as Array<Editable & { min: number; max: number }>;

  it("acepta los archivos actuales y los congela", () => {
    expect(() => validarHipoglucemia(copiaHipo())).not.toThrow();
    expect(() => validarGlucosaAlta(copiaAlta())).not.toThrow();
    expect(Object.isFrozen(REGLAS_V1.hipoglucemia.control.tramos[1])).toBe(true);
    expect(Object.isFrozen(REGLAS_V1.glucosaAlta.sintomas_alarma.sintomas)).toBe(true);
  });

  const hipoInvalidos: Array<[string, (d: Hipo) => void]> = [
    ["hueco entre 70–84 y recuperado", (d) => {
      tramos(d)[1].max = (tramos(d)[1].max as number) - 1;
    }],
    ["recuperado distinto del tramo recuperado", (d) => {
      d.control.recuperado_desde = (d.control.recuperado_desde as number) + 1;
    }],
    ["nivel 2 encimado con nivel 1", (d) => {
      d.niveles[1].menor_que = (d.niveles[0].min as number) + 1;
    }],
    ["nivel 1 sin llegar al umbral de inicio", (d) => {
      d.niveles[0].max = (d.niveles[0].max as number) - 1;
    }],
    ["mensaje que no es de seguridad", (d) => {
      d.niveles[0].mensaje = "hipo_nivel_1";
    }],
    ["alerta después de cerrar el evento", (d) => {
      (d.seguimiento.sin_respuesta as Editable).minutos_para_alerta = 90;
    }],
    ["miel y jugo no marcados como tratamiento", (d) => {
      (d as unknown as Editable).miel_y_jugo_son_tratamiento = false;
    }],
    ["referencia que no es URL", (d) => {
      (d as unknown as Editable).referencias = ["CDC"];
    }],
    ["urgencias sin contar todos los 15-15 del evento", (d) => {
      d.urgencias.cuenta_todos_los_15_15_del_evento = false;
    }],
    ["15-15 sin lectura que no abre evento", (d) => {
      d.sintomas_sin_lectura.abre_evento = false;
    }],
  ];

  it.each(hipoInvalidos)("hipoglucemia rechaza: %s", (_nombre, romper) => {
    const datos = copiaHipo();
    romper(datos);
    expect(() => validarHipoglucemia(datos)).toThrow(
      /Configuración clínica inválida en config\/clinica\/v1\/hipoglucemia.json/,
    );
  });

  const altaInvalidos: Array<[string, (d: Record<string, Editable>) => void]> = [
    ["sin síntomas de alarma", (d) => {
      d.sintomas_alarma.sintomas = [];
    }],
    ["se mantiene con 1 sola lectura", (d) => {
      d.se_mantiene.minimo_lecturas = 1;
    }],
    ["permite dosis correctivas", (d) => {
      (d as unknown as Editable).nunca_dosis_correctivas = false;
    }],
    ["síntomas de alarma sin ir a urgencias", (d) => {
      d.sintomas_alarma.accion = "volver_a_medir";
    }],
    ["sin síntomas que no deja mandar a la tabla", (d) => {
      d.sin_sintomas.manda_tabla_por_momento = false;
    }],
  ];

  it.each(altaInvalidos)("glucosa alta rechaza: %s", (_nombre, romper) => {
    const datos = copiaAlta();
    romper(datos);
    expect(() => validarGlucosaAlta(datos)).toThrow(
      /Configuración clínica inválida en config\/clinica\/v1\/glucosa-alta.json/,
    );
  });
});

describe("cargar fruta, plato, notificaciones, principios y medicamentos", () => {
  type Obj = Record<string, Record<string, unknown>>;
  const copia = (json: unknown) => structuredClone(json) as Obj;

  it("acepta los archivos actuales y los congela", () => {
    expect(() => validarFruta(copia(frutaJson))).not.toThrow();
    expect(() => validarPlato(copia(platoJson))).not.toThrow();
    expect(() => validarNotificaciones(copia(notificacionesJson))).not.toThrow();
    expect(() => validarPrincipios(copia(principiosJson))).not.toThrow();
    expect(() => validarMedicamentos(copia(medicamentosJson))).not.toThrow();
    expect(Object.isFrozen(REGLAS_V1.fruta.ejemplos[0])).toBe(true);
    expect(Object.isFrozen(REGLAS_V1.notificaciones.tipos[4])).toBe(true);
    expect(Object.isFrozen(REGLAS_V1.principios.prioridad_respuesta)).toBe(true);
  });

  type Caso = [string, (d: Obj) => void];
  const casos: Array<[string, unknown, (d: unknown) => unknown, string, Caso[]]> = [
    ["fruta", frutaJson, validarFruta, "fruta.json", [
      ["hora en formato AM/PM", (d) => { d.ventana.desde = "10:00 AM"; }],
      ["ventana al revés", (d) => { d.ventana.hasta = "09:00"; }],
      ["tropical de Fase 2 por encima del máximo diario", (d) => {
        ((d.tropical.por_fase as Obj).FASE_2 as Record<string, unknown>).max_porciones_dia = 9;
      }],
      ["tropical recomendada en Fase 1", (d) => {
        ((d.tropical.por_fase as Obj).FASE_1 as Record<string, unknown>).recomendada = true;
      }],
    ]],
    ["plato", platoJson, validarPlato, "plato.json", [
      ["plato que no suma 100%", (d) => {
        ((d.por_fase.FASE_2 as unknown as Array<{ pct: number }>)[0]).pct += 1;
      }],
      ["regla de 'nunca empezar por' distinta del carbohidrato", (d) => {
        d.construccion.nunca_empezar_por = "proteina";
      }],
      ["validación en una fase inexistente", (d) => { d.validacion_carbohidratos.fases = ["FASE_3"]; }],
    ]],
    ["notificaciones", notificacionesJson, validarNotificaciones, "notificaciones.json", [
      ["el paciente puede desactivar", (d) => { (d as unknown as Record<string, unknown>).paciente_puede_desactivar = true; }],
      ["prioridades fuera de orden", (d) => {
        const tipos = d.tipos as unknown as Array<{ prioridad: number }>;
        [tipos[0].prioridad, tipos[1].prioridad] = [tipos[1].prioridad, tipos[0].prioridad];
      }],
      ["otra zona horaria", (d) => { (d as unknown as Record<string, unknown>).zona_horaria = "UTC"; }],
      ["hora de comer antes de las 12:00", (d) => {
        (d.tipos as unknown as Array<Record<string, unknown>>)[3].hora = "11:00";
      }],
    ]],
    ["principios", principiosJson, validarPrincipios, "principios.json", [
      ["prioridad de respuesta en otro orden", (d) => {
        (d as unknown as Record<string, unknown>).prioridad_respuesta = ["educacion", "seguridad"];
      }],
      ["permite diagnosticar", (d) => { d.alcance.no_diagnostica = false; }],
    ]],
    ["medicamentos", medicamentosJson, validarMedicamentos, "medicamentos.json", [
      ["pedido de dosis sin mensaje de seguridad", (d) => { d.pide_cambiar_dosis.mensaje = "pedido_dosis"; }],
      ["dudas que permiten indicar cambios", (d) => { d.dudas_dosis_protocolos.sin_indicar_cambios = false; }],
    ]],
  ];

  for (const [nombre, json, validarArchivo, archivo, lista] of casos) {
    it.each(lista)(`${nombre} rechaza: %s`, (_caso, romper) => {
      const datos = copia(json);
      romper(datos);
      expect(() => validarArchivo(datos)).toThrow(`Configuración clínica inválida en config/clinica/v1/${archivo}`);
    });
  }
});
