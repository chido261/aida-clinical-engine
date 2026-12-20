import { describe, expect, it } from "vitest";
import { REGLAS_V1 } from "../config/cargar";
import { diaMexico, enDiasAnteriores, enUltimosDias, numeroDiaMexico, ZONA_MEXICO } from "./fechas";
import { comprobarLectura, ErrorEntradaMotor, type Lectura } from "./tipos";

// Hora de México (UTC−6; sin horario de verano desde 2022).
const mx = (s: string) => new Date(`${s}:00-06:00`);
const conFecha = (s: string) => ({ id: s, fecha: mx(s) });
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

describe("fechas: día de calendario en hora de México", () => {
  it("usa la zona de notificaciones.json", () => {
    expect(ZONA_MEXICO).toBe("America/Mexico_City");
    expect(ZONA_MEXICO).toBe(REGLAS_V1.notificaciones.zona_horaria);
  });

  it("el día cambia a medianoche de México, no de UTC", () => {
    expect(diaMexico(new Date("2026-12-20T05:59:00Z"))).toBe("2026-12-19");
    expect(diaMexico(new Date("2026-12-20T06:00:00Z"))).toBe("2026-12-20");
  });

  it("en verano sigue en UTC−6 (sin horario de verano)", () => {
    expect(diaMexico(new Date("2027-07-01T05:30:00Z"))).toBe("2027-06-30");
  });

  it("días consecutivos difieren en 1, también al cambiar de año", () => {
    expect(numeroDiaMexico(mx("2027-01-01T00:00")) - numeroDiaMexico(mx("2026-12-31T23:59"))).toBe(1);
  });

  it("rechaza una fecha inválida", () => {
    expect(() => diaMexico(new Date("no es fecha"))).toThrow(ErrorEntradaMotor);
  });
});

describe("fechas: 'en N días' y 'los últimos N días' incluyen hoy", () => {
  const ahora = mx("2026-12-19T10:00");

  it("7 días: del 13 al 19 de diciembre", () => {
    const xs = [
      conFecha("2026-12-12T23:59"), // fuera
      conFecha("2026-12-13T00:00"), // dentro (primer minuto del día 7)
      conFecha("2026-12-19T07:00"), // dentro (hoy)
    ];
    expect(ids(enUltimosDias(xs, ahora, 7))).toEqual(["2026-12-13T00:00", "2026-12-19T07:00"]);
  });

  it("14 días: del 6 al 19 de diciembre (el día 15 queda fuera)", () => {
    const xs = [conFecha("2026-12-05T08:00"), conFecha("2026-12-06T08:00")];
    expect(ids(enUltimosDias(xs, ahora, 14))).toEqual(["2026-12-06T08:00"]);
  });

  it("una lectura posterior a 'ahora' no se cuenta", () => {
    const xs = [conFecha("2026-12-19T09:59"), conFecha("2026-12-19T10:01")];
    expect(ids(enUltimosDias(xs, ahora, 7))).toEqual(["2026-12-19T09:59"]);
  });

  it("rechaza un número de días inválido", () => {
    expect(() => enUltimosDias([], ahora, 0)).toThrow(ErrorEntradaMotor);
    expect(() => enUltimosDias([], ahora, 1.5)).toThrow(ErrorEntradaMotor);
  });
});

describe("fechas: 'los N días anteriores' excluyen el día de la lectura", () => {
  it("7 días anteriores al 19: del 12 al 18 de diciembre", () => {
    const ref = mx("2026-12-19T07:00");
    const xs = [
      conFecha("2026-12-11T23:59"), // fuera
      conFecha("2026-12-12T00:00"), // dentro
      conFecha("2026-12-18T23:59"), // dentro
      conFecha("2026-12-19T06:00"), // fuera: mismo día de la lectura, aunque sea antes
    ];
    expect(ids(enDiasAnteriores(xs, ref, 7))).toEqual(["2026-12-12T00:00", "2026-12-18T23:59"]);
  });

  it("cruza el cambio de año", () => {
    const ref = mx("2027-01-02T07:00");
    const xs = [conFecha("2026-12-25T08:00"), conFecha("2026-12-26T08:00"), conFecha("2027-01-01T08:00")];
    expect(ids(enDiasAnteriores(xs, ref, 7))).toEqual(["2026-12-26T08:00", "2027-01-01T08:00"]);
  });
});

describe("tipos: comprobarLectura", () => {
  const base: Lectura = {
    valor: 92,
    momento: "dos_horas_despues_comida",
    fecha: mx("2026-12-19T15:00"),
    dentroDeEvento: false,
  };

  it("acepta una lectura bien formada, con o sin momento", () => {
    expect(comprobarLectura(base)).toBe(base);
    expect(() => comprobarLectura({ ...base, momento: null })).not.toThrow();
  });

  it.each([0, -5, 92.5, Number.NaN])("rechaza el valor %s", (valor) => {
    expect(() => comprobarLectura({ ...base, valor })).toThrow(ErrorEntradaMotor);
  });

  it("rechaza un momento desconocido y una fecha inválida", () => {
    expect(() => comprobarLectura({ ...base, momento: "a_media_tarde" as Lectura["momento"] })).toThrow(
      ErrorEntradaMotor,
    );
    expect(() => comprobarLectura({ ...base, fecha: new Date("x") })).toThrow(ErrorEntradaMotor);
  });

  it("exige dentroDeEvento como boolean (paso 6, respuesta b)", () => {
    expect(() => comprobarLectura({ ...base, dentroDeEvento: true })).not.toThrow();
    const sinCampo = { valor: base.valor, momento: base.momento, fecha: base.fecha } as unknown as Lectura;
    expect(() => comprobarLectura(sinCampo)).toThrow(ErrorEntradaMotor);
    expect(() => comprobarLectura({ ...base, dentroDeEvento: "no" as unknown as boolean })).toThrow(ErrorEntradaMotor);
  });
});
