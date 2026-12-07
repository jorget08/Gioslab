import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { elegirDelDia } from "@/domain/eleccion";
import type { Jerarquia, Perfil } from "@/domain/jerarquias";
import { leerModelos, validarModelos } from "@/domain/modelos";
import {
  leerPrescripcion,
  rpeConFallo,
  seriesSemanalesDelPerfil,
  validarPrescripcion,
} from "@/domain/prescripcion";
import type { Candidato } from "@/domain/volumen";

/**
 * Su "Especificación de lógica de programación" del 6-dic (método v9): nunca
 * un día sin J3, RIR 0 solo en J3 seguros y pecho a 4–8 en mujer.
 */

const SQL = readFileSync(
  new URL("../../supabase/migrations/20261207090000_metodo_v9_j3_rir0_pecho_mujer.sql", import.meta.url),
  "utf8",
);
const V9 = JSON.parse(SQL.slice(SQL.indexOf("$json$") + 6, SQL.lastIndexOf("$json$"))) as Record<string, unknown>;
const P = leerPrescripcion({ ...V9, techo_neural: { pierna: 1, torso: 2, j3_minimo: 1 }, maximo_por_perfil: 2 });

const BASE = { Pecho: { min: 10, max: 20 }, Piernas: { min: 12, max: 22 } };

const cand = (
  nombre: string,
  patron: string,
  jerarquia: Jerarquia,
  perfil: Perfil | null,
  musculo: string,
): Candidato => ({
  nombre, patron, musculo, grupo: null, aislamiento: patron === "isolation_accessory", prioritario: false,
  modificadores: [], sustitutos: [], jerarquia, perfil, guiada: false, cadencia: null, axial: false,
});

describe("pecho a 4–8 en mujer (su punto 6)", () => {
  it("la migración trae lo que dijo y valida", () => {
    expect(validarPrescripcion(V9)).toEqual([]);
    expect(P.volumenPorPerfil).toEqual([
      { sexo: "femenino", objetivos: ["hipertrofia"], series: { Pecho: { min: 4, max: 8 } } },
    ]);
  });

  it("mujer en hipertrofia (y recomposición, que va por ella): pecho 4–8, lo demás igual", () => {
    expect(seriesSemanalesDelPerfil(P, BASE, "femenino", "hipertrofia")).toEqual({
      Pecho: { min: 4, max: 8 },
      Piernas: { min: 12, max: 22 },
    });
  });

  it("hombre, o mujer con otro objetivo: la tabla general", () => {
    expect(seriesSemanalesDelPerfil(P, BASE, "masculino", "hipertrofia")).toEqual(BASE);
    expect(seriesSemanalesDelPerfil(P, BASE, "femenino", "fuerza")).toEqual(BASE);
    expect(seriesSemanalesDelPerfil(P, BASE, "femenino", "perdida_grasa")).toEqual(BASE);
  });

  it("una fila mal escrita se rechaza", () => {
    expect(
      validarPrescripcion({ series_semanales_por_perfil: [{ sexo: "femenino", objetivos: ["estetica"], series: {} }] }),
    ).toContain("Series semanales por perfil, fila 1: algún objetivo no existe.");
    expect(
      validarPrescripcion({
        series_semanales_por_perfil: [{ sexo: "femenino", objetivos: [], series: { Pecho: { min: 8, max: 4 } } }],
      }),
    ).toContain("Series semanales por perfil, fila 1: cada grupo necesita su mínimo y su máximo.");
  });
});

describe("RIR 0 en la última serie de los J3 seguros (su punto 7)", () => {
  it("solo sube la última serie, y solo si aplica", () => {
    expect(rpeConFallo({ primeras: 8, ultima: 9 }, true)).toEqual({ primeras: 8, ultima: 10 });
    expect(rpeConFallo({ primeras: 8, ultima: 9 }, false)).toEqual({ primeras: 8, ultima: 9 });
  });

  it("la semana que lo lleva lo dice su fila del modelo", () => {
    const crudo = {
      modelos: { lineal: { semanas: [{ series: 3, rpe: 9 }, { series: 3, rpe: 9, rir0_j3: true }] } },
    };
    expect(validarModelos(crudo)).toEqual([]);
    expect(leerModelos(crudo).modelos.lineal!.semanas.map((s) => s.rir0J3 ?? false)).toEqual([false, true]);
    expect(validarModelos({ modelos: { lineal: { semanas: [{ series: 3, rir0_j3: "sí" }] } } })).toContain(
      'Modelo "lineal", semana 1: el RIR 0 en J3 es sí o no.',
    );
  });
});

describe("nunca un día sin J3, sin pasar del máximo (su punto 5)", () => {
  it("día lleno: un J2 cede su sitio al J3", () => {
    const elegidos = elegirDelDia(
      { titulo: "Full Body", patrones: ["squat_dominante_rodilla", "horizontal_push", "horizontal_pull", "isolation_accessory"] },
      [
        cand("Sentadilla", "squat_dominante_rodilla", 1, "medio", "Cuádriceps"),
        cand("Banca", "horizontal_push", 1, null, "Pectoral"),
        cand("Remo en Polea", "horizontal_pull", 2, null, "Dorsal"),
        cand("Curl", "isolation_accessory", 3, "medio", "Bíceps"),
      ],
      new Set(),
      { min: 3, max: 3 },
      null,
      P,
    ).map((c) => c.nombre);
    expect(elegidos).toEqual(["Sentadilla", "Banca", "Curl"]);
  });

  it("no cede el J2 que compensa a un J1 (su regla 2) si hay otro", () => {
    const elegidos = elegirDelDia(
      {
        titulo: "Pierna y empuje",
        patrones: ["hip_hinge_dominante_cadera", "horizontal_push", "squat_dominante_rodilla", "isolation_accessory"],
      },
      [
        cand("Hip Thrust", "hip_hinge_dominante_cadera", 1, "acortamiento", "Glúteo"),
        cand("Press Inclinado", "horizontal_push", 2, null, "Pectoral"),
        cand("Búlgara", "squat_dominante_rodilla", 2, "estiramiento", "Glúteo"),
        cand("Extensión de Rodilla", "isolation_accessory", 3, "acortamiento", "Cuádriceps"),
      ],
      new Set(),
      { min: 3, max: 3 },
      null,
      P,
    ).map((c) => c.nombre);
    expect(elegidos).toEqual(["Hip Thrust", "Búlgara", "Extensión de Rodilla"]);
  });

  it("si no hay ningún J3 aprobado, el día se queda como estaba", () => {
    const elegidos = elegirDelDia(
      { titulo: "Tracción", patrones: ["horizontal_pull", "vertical_pull"] },
      [cand("Remo", "horizontal_pull", 1, null, "Dorsal"), cand("Jalón", "vertical_pull", 2, null, "Dorsal")],
      new Set(),
      { min: 2, max: 2 },
      null,
      P,
    ).map((c) => c.nombre);
    expect(elegidos).toEqual(["Remo", "Jalón"]);
  });
});
