import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";

// Prueba mínima del entorno: vitest corre, zod valida y el alias "@" resuelve
// la raíz del proyecto (desde donde se leerá docs/v1 en las pruebas de trazabilidad).
describe("entorno de pruebas v1", () => {
  it("zod valida y rechaza", () => {
    const entero = z.number().int();
    expect(entero.safeParse(80).success).toBe(true);
    expect(entero.safeParse(80.5).success).toBe(false);
  });

  it("encuentra docs/v1/reglas-clinicas-v1.md desde la raíz", () => {
    const texto = readFileSync("docs/v1/reglas-clinicas-v1.md", "utf8");
    expect(texto).toContain("# Reglas clínicas oficiales de AIDA v1");
  });
});
