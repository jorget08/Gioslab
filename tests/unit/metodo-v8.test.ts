import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { diasSinJ3, elegirDelDia } from "@/domain/eleccion";
import type { Jerarquia, Perfil } from "@/domain/jerarquias";
import {
  leerPrescripcion,
  rompeTopes,
  rpeConTecho,
  sesionOndulante,
  validarPrescripcion,
} from "@/domain/prescripcion";
import type { Candidato } from "@/domain/volumen";

/**
 * Sus respuestas del 19-nov a las 8 preguntas del motor (método v8): techo
 * neural, tope por perfil, RIR 1 en multiarticulares y ondulante en déficit.
 * Las cifras se leen de la migración: si alguien las cambia sin que él lo
 * diga, esto lo para.
 */

const SQL = readFileSync(
  new URL("../../supabase/migrations/20261205100000_metodo_v8_techo_neural.sql", import.meta.url),
  "utf8",
);
const V8 = JSON.parse(SQL.slice(SQL.indexOf("$json$") + 6, SQL.lastIndexOf("$json$"))) as Record<string, unknown>;

const P = leerPrescripcion({
  ...V8,
  cadencia_por_jerarquia: { "1": "3010", "2": "3110", "3": "2011" },
  ondulante_diario: {
    A: { rep_min: 6, rep_max: 8, cadencia: "2010" },
    B: { rep_min: 10, rep_max: 12, cadencia: "4110" },
  },
});

const cand = (
  nombre: string,
  patron: string,
  jerarquia: Jerarquia,
  perfil: Perfil | null = "medio",
  musculo = nombre,
): Candidato => ({
  nombre, patron, musculo, grupo: null, aislamiento: patron === "isolation_accessory", prioritario: false,
  modificadores: [], sustitutos: [], jerarquia, perfil, guiada: false, cadencia: null, axial: false,
});

describe("sus cifras del 19-nov", () => {
  it("la migración trae exactamente lo que dijo", () => {
    expect(validarPrescripcion(V8)).toEqual([]);
    expect(P.techoNeural).toEqual({ pierna: 1, torso: 2, j3Minimo: 1 });
    expect(P.maximoPorPerfil).toBe(2);
    expect(P.rpeMaximoPorJerarquia).toEqual({ 1: 9, 2: 9 });
  });

  it("un método mal escrito se rechaza", () => {
    expect(validarPrescripcion({ techo_neural: { pierna: 1, torso: 2 } })).toContain(
      "El techo neural lleva pierna, torso y j3_minimo, de 0 a 6.",
    );
    expect(validarPrescripcion({ maximo_por_perfil: 0 })).toContain(
      "El máximo por perfil tiene que ser un entero de 1 en adelante.",
    );
    expect(validarPrescripcion({ rpe_maximo_por_jerarquia: { "4": 9 } })).toContain(
      'RPE máximo para una jerarquía que no existe: "4".',
    );
    expect(
      validarPrescripcion({ ondulante_por_objetivo: { perdida_grasa: { A: { rep_min: 10, rep_max: 8 } } } }),
    ).toContain('El ondulante de "perdida_grasa": la sesión A necesita su rango de repeticiones.');
  });
});

describe("techo neural: 1×J1 en pierna, 2×J1 en torso", () => {
  it("un segundo J1 de pierna no entra; un J1 de torso sí", () => {
    const sesion = [cand("Sentadilla", "squat_dominante_rodilla", 1)];
    expect(rompeTopes(P, sesion, cand("Rumano", "hip_hinge_dominante_cadera", 1, "estiramiento"))).toBe(true);
    expect(rompeTopes(P, sesion, cand("Prensa", "squat_dominante_rodilla", 2, "estiramiento"))).toBe(false);
    expect(rompeTopes(P, sesion, cand("Banca", "horizontal_push", 1, null))).toBe(false);
  });

  it("el tercer J1 de torso no entra", () => {
    const sesion = [cand("Banca", "horizontal_push", 1, null), cand("Remo", "horizontal_pull", 1, null)];
    expect(rompeTopes(P, sesion, cand("Militar", "vertical_push", 1, null))).toBe(true);
  });

  it("en el día de pierna el hueco de la bisagra lo ocupa un J2, y entra un J3", () => {
    const elegidos = elegirDelDia(
      { titulo: "Pierna", patrones: ["squat_dominante_rodilla", "hip_hinge_dominante_cadera", "isolation_accessory"] },
      [
        cand("Sentadilla", "squat_dominante_rodilla", 1),
        cand("Peso Muerto", "hip_hinge_dominante_cadera", 1, null),
        cand("Hip Thrust Máquina", "hip_hinge_dominante_cadera", 2, null),
        cand("Extensión de Rodilla", "isolation_accessory", 3, "acortamiento"),
      ],
      new Set(),
      { min: 3, max: 6 },
      null,
      P,
    ).map((c) => c.nombre);
    expect(elegidos).toEqual(["Sentadilla", "Hip Thrust Máquina", "Extensión de Rodilla"]);
  });

  it("sin el método v8 el generador hace lo de antes", () => {
    const elegidos = elegirDelDia(
      { titulo: "Pierna", patrones: ["squat_dominante_rodilla", "hip_hinge_dominante_cadera"] },
      [cand("Sentadilla", "squat_dominante_rodilla", 1), cand("Peso Muerto", "hip_hinge_dominante_cadera", 1, null)],
      new Set(),
      { min: 2, max: 2 },
      null,
    ).map((c) => c.nombre);
    expect(elegidos).toEqual(["Sentadilla", "Peso Muerto"]);
  });

  it("el día que no puede llevar J3 se avisa, no se inventa", () => {
    const semana = [[{ candidato: cand("Banca", "horizontal_push", 1) }]];
    expect(diasSinJ3(semana, [{ titulo: "Empuje", patrones: ["horizontal_push"] }], P)).toContain('"Empuje"');
    const conJ3 = [[...semana[0], { candidato: cand("Aperturas", "isolation_accessory", 3) }]];
    expect(diasSinJ3(conJ3, [{ titulo: "Empuje", patrones: ["horizontal_push"] }], P)).toBeNull();
  });
});

describe("máximo 2 del mismo perfil por sesión", () => {
  it("el tercero en estiramiento no entra; uno de otro perfil sí", () => {
    const sesion = [
      cand("Rumano", "hip_hinge_dominante_cadera", 1, "estiramiento"),
      cand("Búlgara", "squat_dominante_rodilla", 2, "estiramiento"),
    ];
    expect(rompeTopes(P, sesion, cand("Curl Sentado", "isolation_accessory", 3, "estiramiento"))).toBe(true);
    expect(rompeTopes(P, sesion, cand("Extensión", "isolation_accessory", 3, "acortamiento"))).toBe(false);
    expect(rompeTopes(P, sesion, cand("Abducción", "isolation_accessory", 3, null))).toBe(false);
  });
});

describe("RIR 1 (RPE 9) como techo en J1 y J2", () => {
  it("recorta la última serie de fuerza en lo multiarticular, no en el aislamiento", () => {
    expect(rpeConTecho(P, { primeras: 8, ultima: 9.5 }, 1)).toEqual({ primeras: 8, ultima: 9 });
    expect(rpeConTecho(P, { primeras: 9.5, ultima: 9.5 }, 2)).toEqual({ primeras: 9, ultima: 9 });
    expect(rpeConTecho(P, { primeras: 8, ultima: 9.5 }, 3)).toEqual({ primeras: 8, ultima: 9.5 });
  });

  it("no sube nada: una semana más suave se queda como está", () => {
    expect(rpeConTecho(P, { primeras: 6, ultima: 6 }, 1)).toEqual({ primeras: 6, ultima: 6 });
  });
});

describe("ondulante en pérdida de grasa: 8–10 / 12–15", () => {
  it("cambian las repeticiones y se conserva la cadencia de la sesión", () => {
    expect(sesionOndulante(P, "A", "perdida_grasa")).toEqual({ repMin: 8, repMax: 10, cadencia: "2010" });
    expect(sesionOndulante(P, "B", "perdida_grasa")).toEqual({ repMin: 12, repMax: 15, cadencia: "4110" });
  });

  it("hipertrofia (y recomposición, que va por ella) se queda en 6–8 / 10–12", () => {
    expect(sesionOndulante(P, "A", "hipertrofia")).toEqual({ repMin: 6, repMax: 8, cadencia: "2010" });
    expect(sesionOndulante(P, "B", "hipertrofia")?.repMax).toBe(12);
  });
});
