import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Pruebas S1–S5 de docs/revision/plan-etapa-2.md (sección 3, paso 6): el código del motor no
// lleva cifras clínicas (todas salen de las reglas), no usa la hora del sistema y no lee los
// JSON de config/clinica directamente (todo pasa por REGLAS_V1).

const CARPETA = join("app", "lib", "v1", "motor");
/** Números permitidos en el código del motor: 0, 1, 100 y conversiones de tiempo (decisión 12). */
const PERMITIDOS = new Set([0, 1, 100, 24, 60, 1000]);

/**
 * Quita los comentarios y, si se pide, los textos entre comillas (también las plantillas, pero no
 * el código dentro de `${...}`). Cambia lo quitado por espacios y conserva los saltos de línea.
 */
function limpiar(codigo: string, quitarTextos: boolean): string {
  let salida = "";
  let estado: "codigo" | "linea" | "bloque" | "simple" | "doble" | "plantilla" = "codigo";
  const llaves: number[] = []; // profundidad de llaves dentro de cada `${` abierto
  const borrar = (c: string) => (c === "\n" ? "\n" : " ");
  for (let i = 0; i < codigo.length; i++) {
    const c = codigo[i];
    const sig = codigo[i + 1];
    switch (estado) {
      case "codigo":
        if (c === "/" && sig === "/") {
          estado = "linea";
          salida += "  ";
          i++;
        } else if (c === "/" && sig === "*") {
          estado = "bloque";
          salida += "  ";
          i++;
        } else if (c === "'" || c === '"' || c === "`") {
          estado = c === "'" ? "simple" : c === '"' ? "doble" : "plantilla";
          salida += c;
        } else if (c === "{" && llaves.length > 0) {
          llaves[llaves.length - 1]++;
          salida += c;
        } else if (c === "}" && llaves.length > 0 && llaves[llaves.length - 1] === 0) {
          llaves.pop();
          estado = "plantilla";
          salida += c;
        } else {
          if (c === "}" && llaves.length > 0) llaves[llaves.length - 1]--;
          salida += c;
        }
        break;
      case "linea":
        if (c === "\n") {
          estado = "codigo";
          salida += c;
        } else salida += " ";
        break;
      case "bloque":
        if (c === "*" && sig === "/") {
          estado = "codigo";
          salida += "  ";
          i++;
        } else salida += borrar(c);
        break;
      case "simple":
      case "doble":
      case "plantilla": {
        const cierre = estado === "simple" ? "'" : estado === "doble" ? '"' : "`";
        if (c === "\\") {
          salida += quitarTextos ? "  " : c + (sig ?? "");
          i++;
        } else if (c === cierre) {
          estado = "codigo";
          salida += c;
        } else if (estado === "plantilla" && c === "$" && sig === "{") {
          estado = "codigo";
          llaves.push(0);
          salida += "${";
          i++;
        } else salida += quitarTextos ? borrar(c) : c;
        break;
      }
    }
  }
  return salida;
}

const NUMERO = /(?<![\w$.])(?:0[xX][\da-fA-F]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w$])/g;

/** Números del código (sin comentarios ni textos) que no están en la lista de permitidos. */
function cifrasNoPermitidas(codigo: string): Array<{ linea: number; numero: string }> {
  return limpiar(codigo, true)
    .split("\n")
    .flatMap((texto, i) =>
      [...texto.matchAll(NUMERO)]
        .map((m) => m[0])
        .filter((n) => !PERMITIDOS.has(Number(n.replace(/_/g, ""))))
        .map((numero) => ({ linea: i + 1, numero })),
    );
}

/** Usos de la hora del sistema: Date.now() o new Date() sin argumentos. */
function usaHoraDelSistema(codigo: string): string[] {
  const limpio = limpiar(codigo, true);
  return [...limpio.matchAll(/\bDate\s*\.\s*now\s*\(|\bnew\s+Date\s*\(\s*\)/g)].map((m) => m[0]);
}

/** Imports de JSON o de config/clinica (deben pasar por REGLAS_V1, en ../config/cargar). */
function importaConfigDirecta(codigo: string): string[] {
  const conTextos = limpiar(codigo, false);
  const patron = /\b(?:from|import|require)\s*\(?\s*["'`]([^"'`]*)["'`]/g;
  return [...conTextos.matchAll(patron)].map((m) => m[1]).filter((ruta) => /config\/clinica|\.json$/.test(ruta));
}

const archivosDelMotor = () =>
  readdirSync(CARPETA)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .sort();

describe("sin cifras: el código del motor", () => {
  it("revisa los archivos esperados (incluye decidir.ts e index.ts)", () => {
    const archivos = archivosDelMotor();
    for (const f of ["tipos.ts", "fechas.ts", "clasificar.ts", "avance.ts", "patrones.ts", "hipoglucemia.ts", "decidir.ts", "index.ts"]) {
      expect(archivos, f).toContain(f);
    }
  });

  it("S1: solo usa los números permitidos (0, 1, 100, 24, 60 y 1000)", () => {
    const errores = archivosDelMotor().flatMap((f) =>
      cifrasNoPermitidas(readFileSync(join(CARPETA, f), "utf8")).map((e) => `${f}:${e.linea}: ${e.numero}`),
    );
    expect(errores, `Cifras que deben salir de las reglas:\n${errores.join("\n")}`).toEqual([]);
  });

  it("S4: no usa la hora del sistema", () => {
    const errores = archivosDelMotor().flatMap((f) =>
      usaHoraDelSistema(readFileSync(join(CARPETA, f), "utf8")).map((u) => `${f}: ${u}`),
    );
    expect(errores).toEqual([]);
  });

  it("S5: no importa JSON de config/clinica directamente", () => {
    const errores = archivosDelMotor().flatMap((f) =>
      importaConfigDirecta(readFileSync(join(CARPETA, f), "utf8")).map((r) => `${f}: ${r}`),
    );
    expect(errores).toEqual([]);
  });
});

describe("sin cifras: el detector", () => {
  it("S2: detecta una cifra clínica escrita en el código", () => {
    expect(cifrasNoPermitidas("if (v < 70) return x;")).toEqual([{ linea: 1, numero: "70" }]);
    expect(cifrasNoPermitidas("a\nconst meta = 130.5;")).toEqual([{ linea: 2, numero: "130.5" }]);
    expect(cifrasNoPermitidas("const t = `valor ${v > 54 ? 1 : 0}`;")).toEqual([{ linea: 1, numero: "54" }]);
  });

  it("S3: ignora identificadores, comentarios y textos entre comillas", () => {
    const muestra = [
      "const controlesSeguidos70a84 = 0; // 70–79",
      '/* umbral de 85 */ const f = { month: "2-digit" };',
      "const m = `entre 70 y 140 (${x})`;",
      "const h = 24 * 60 * 60 * 1000; const p = a * 100; const i = xs[1];",
    ].join("\n");
    expect(cifrasNoPermitidas(muestra)).toEqual([]);
  });

  it("S4: detecta Date.now() y new Date() sin argumentos, pero no new Date(x)", () => {
    expect(usaHoraDelSistema("const a = Date.now();")).toHaveLength(1);
    expect(usaHoraDelSistema("const b = new Date();")).toHaveLength(1);
    expect(usaHoraDelSistema("const c = new Date(x.getTime());")).toEqual([]);
    expect(usaHoraDelSistema("// Date.now()\nconst d = 'new Date()';")).toEqual([]);
  });

  it("S5: detecta un import de config/clinica o de un JSON", () => {
    expect(importaConfigDirecta('import f from "../../../../config/clinica/v1/fases.json";')).toHaveLength(1);
    expect(importaConfigDirecta('const h = require("./hipoglucemia.json");')).toHaveLength(1);
    expect(importaConfigDirecta('import { REGLAS_V1 } from "../config/cargar";')).toEqual([]);
  });
});
