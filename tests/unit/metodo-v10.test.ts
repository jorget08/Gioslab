import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { Ejercicio } from "@/domain/ejercicios";
import { generarPlan, type EntradaGenerador } from "@/domain/generador";
import { leerMetodo, periodizacionPara, type Metodo } from "@/domain/metodo";
import { repsDeLaFila } from "@/domain/modelos";
import type { Resultado } from "@/domain/motor";
import { validarPlan, type Plan } from "@/domain/plan";
import { rpeConTecho } from "@/domain/prescripcion";

/**
 * Método v10 (6 y 7-dic): doce semanas, el modelo por nivel, tres series
 * efectivas con una de aproximación en el primer ejercicio, y el ondulante de
 * hipertrofia solo a mano.
 */

const DIR = new URL("../../supabase/migrations/", import.meta.url);
const ACTIVO: Metodo = leerMetodo(
  readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(new URL(f, DIR), "utf8"))
    .filter((sql) => sql.includes("into public.training_methods") && sql.includes("$json$"))
    .map((sql) => JSON.parse(sql.slice(sql.indexOf("$json$") + 6, sql.lastIndexOf("$json$"))))
    .reduce((a, v) => ({ ...a, ...v })),
)!;

let id = 0;
const ej = (name: string, movement_pattern: string, target_muscle: string, extra: Partial<Ejercicio> = {}): Ejercicio => ({
  id: `e${++id}`, name, description: null, target_muscle, movement_pattern, biomechanical_type: null,
  equipment: null, contraindications: [], is_active: true, ...extra,
});

const BIBLIOTECA: Ejercicio[] = [
  ej("Press de Banca Plano", "horizontal_push", "Pectoral", { hierarchy_level: 1 }),
  ej("Press Inclinado", "horizontal_push", "Pectoral", { hierarchy_level: 2 }),
  ej("Press Militar", "vertical_push", "Deltoides", { hierarchy_level: 1 }),
  ej("Remo con Barra", "horizontal_pull", "Dorsal", { hierarchy_level: 1 }),
  ej("Jalón al Pecho", "vertical_pull", "Dorsal", { hierarchy_level: 2 }),
  ej("Sentadilla Goblet", "squat_dominante_rodilla", "Cuádriceps", { hierarchy_level: 1 }),
  ej("Prensa 45°", "squat_dominante_rodilla", "Cuádriceps", { hierarchy_level: 2 }),
  ej("Hip Thrust", "hip_hinge_dominante_cadera", "Glúteo", { hierarchy_level: 1 }),
  ej("Curl de Bíceps", "isolation_accessory", "Bíceps", { hierarchy_level: 3, rir0_eligible: true }),
  ej("Extensión de Rodilla", "isolation_accessory", "Cuádriceps", { hierarchy_level: 3, rir0_eligible: true }),
  ej("Elevaciones Laterales", "isolation_accessory", "Deltoides", { hierarchy_level: 3 }),
];

const RESULTADO: Resultado = {
  ejercicios: BIBLIOTECA.map((e) => ({
    ejercicio: e.name, incluido: true, porQue: [], sustitutos: [], modificadores: [], prioritario: false,
  })),
  modificadoresGenerales: [], volumenFactor: 1, volumenSeries: null, rir: {}, rangoRepeticiones: null,
  maniobrasProhibidas: [], ratioPatron: null, aplicadas: [], conflictos: [], sinEvaluar: [], completo: true,
};

const generar = (
  atleta: Partial<EntradaGenerador["atleta"]> = {},
  opciones: Partial<EntradaGenerador["opciones"]> = {},
): Plan => {
  const { plan, errores } = generarPlan({
    resultado: RESULTADO,
    metodo: ACTIVO,
    ejercicios: BIBLIOTECA,
    relaciones: [],
    atleta: { sexo: "masculino", training_goal: "Hipertrofia (Masa Muscular)", experience_level: "Intermedio", ...atleta },
    opciones: { diasPorSemana: 4, semanas: 12, ...opciones },
  });
  expect(errores).toEqual([]);
  expect(validarPlan(plan!)).toEqual([]);
  return plan!;
};

describe("a quién le toca cada modelo (7-dic)", () => {
  const para = (nivel: string, meta: string) =>
    periodizacionPara(ACTIVO, "hipertrofia", nivel, meta);

  it("manda el nivel", () => {
    expect(para("Principiante", "Hipertrofia (Masa Muscular)")).toBe("lineal");
    expect(para("Intermedio", "Pérdida de Grasa")).toBe("ondulante");
    expect(para("Avanzado", "Recomposición Corporal")).toBe("bloques");
  });

  it("ATR solo por Rendimiento Deportivo, y Mantenimiento a su tabla en cualquier nivel", () => {
    expect(para("Principiante", "Rendimiento Deportivo")).toBe("atr");
    expect(para("Deportista", "Hipertrofia (Masa Muscular)")).not.toBe("atr");
    for (const nivel of ["Principiante", "Intermedio", "Avanzado"]) {
      expect(para(nivel, "Mantenimiento")).toBe("lineal_suave");
    }
  });

  it("el ondulante de hipertrofia nunca sale solo", () => {
    for (const nivel of ["Principiante", "Intermedio", "Avanzado", "Deportista", "Culturista / Competidor"]) {
      for (const meta of ["Hipertrofia (Masa Muscular)", "Pérdida de Grasa", "Rendimiento Deportivo", "Mantenimiento"]) {
        expect(para(nivel, meta)).not.toBe("ondulante_hipertrofia");
      }
    }
  });
});

describe("una de aproximación y tres efectivas (audios del 7-dic)", () => {
  it("solo el primer ejercicio del día lleva serie de aproximación", () => {
    for (const d of generar().semanas[0].dias) {
      expect(d.central.ejercicios.map((e) => e.seriesCalentamiento)).toEqual(
        d.central.ejercicios.map((_, i) => (i === 0 ? 1 : 0)),
      );
    }
  });

  it("el ondulante y los bloques van a 3 efectivas donde su tabla decía 3–4", () => {
    const series = (p: Plan, semana: number) => new Set(p.semanas[semana - 1].dias.flatMap((d) => d.central.ejercicios.map((e) => e.seriesEfectivas)));
    expect(series(generar(), 5)).toEqual(new Set([3]));
    expect(series(generar({ experience_level: "Avanzado" }), 1)).toEqual(new Set([3]));
  });
});

describe("el ondulante con tabla (DUP, 6-dic)", () => {
  it("la pierna y el torso alternan sesión mecánica (8–10) y metabólica (12–15), también en la descarga", () => {
    const plan = generar();
    for (const semana of [0, 11]) {
      const reps = plan.semanas[semana].dias.map((d) => [d.central.ejercicios[0].repMin, d.central.ejercicios[0].repMax]);
      expect(reps).toEqual([[8, 10], [8, 10], [12, 15], [12, 15]]);
    }
    expect(plan.semanas[0].dias[0].notas).toContain(
      "Sesión A (mecánica): 8–10 repeticiones, cadencia 2010 en lo multiarticular.",
    );
    expect(plan.semanas[11].tipo).toBe("descarga");
  });

  it("el de hipertrofia, elegido a mano, ondula a 6–8 / 10–12 con la misma tabla", () => {
    const plan = generar({}, { periodizacion: "ondulante_hipertrofia" });
    expect(plan.periodizacion).toBe("ondulante_hipertrofia");
    const reps = plan.semanas[0].dias.map((d) => d.central.ejercicios[0].repMin);
    expect(reps).toEqual([6, 6, 10, 10]);
  });
});

describe("RIR 0 en la S11 del lineal, y mantenimiento sin fallo", () => {
  it("solo la última serie de los J3 elegibles, solo en la semana 11", () => {
    const plan = generar({ experience_level: "Principiante" });
    const fallos = (semana: number) =>
      plan.semanas[semana - 1].dias.flatMap((d) => d.central.ejercicios).filter((e) => e.rpeUltima === 10).map((e) => e.ejercicio);
    expect(new Set(fallos(11))).toEqual(new Set(["Curl de Bíceps", "Extensión de Rodilla"]));
    expect(fallos(10)).toEqual([]);
    const s11 = plan.semanas[10].dias.flatMap((d) => d.central.ejercicios);
    expect(s11.find((e) => e.ejercicio === "Elevaciones Laterales")!.rpeUltima).toBe(9);
  });

  it("mantenimiento: lineal suave, nunca por encima de RPE 8", () => {
    const plan = generar({ training_goal: "Mantenimiento", experience_level: "Avanzado" }, { objetivo: "hipertrofia" });
    expect(plan.periodizacion).toBe("lineal_suave");
    const rpes = plan.semanas.flatMap((s) => s.dias.flatMap((d) => d.central.ejercicios.map((e) => e.rpeUltima)));
    expect(Math.max(...rpes.map((r) => r ?? 0))).toBe(8);
  });
});

describe("el techo de la semana y las repeticiones por nivel", () => {
  it("el ATR de realización deja a un J1 llegar a 9,5", () => {
    expect(rpeConTecho(ACTIVO.prescripcion, { primeras: 9, ultima: 9.5 }, 1)).toEqual({ primeras: 9, ultima: 9 });
    expect(rpeConTecho(ACTIVO.prescripcion, { primeras: 9, ultima: 9.5 }, 1, 9.5)).toEqual({ primeras: 9, ultima: 9.5 });
    const plan = generar({ training_goal: "Rendimiento Deportivo" });
    const j1 = plan.semanas[8].dias.flatMap((d) => d.central.ejercicios).find((e) => e.jerarquia === 1)!;
    expect(j1.rpeUltima).toBe(9.5);
  });

  it("la fila da sus repeticiones, o las del nivel si las tiene", () => {
    const s11 = ACTIVO.modelos.atr!.semanas[10];
    expect(repsDeLaFila(s11, "Avanzado")).toEqual({ repMin: 1, repMax: 2 });
    expect(repsDeLaFila(s11, "Intermedio")).toEqual({ repMin: 2, repMax: 3 });
    expect(repsDeLaFila(s11, null)).toEqual({ repMin: 2, repMax: 3 });
  });
});
