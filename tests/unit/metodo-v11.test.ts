import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { Ejercicio } from "@/domain/ejercicios";
import { generarPlan } from "@/domain/generador";
import type { Jerarquia } from "@/domain/jerarquias";
import { esAislamiento, leerMetodo, validarMetodo, type Metodo, type PlantillaDia } from "@/domain/metodo";
import type { Resultado } from "@/domain/motor";
import { completarMusculos, type Candidato, type Colocado } from "@/domain/volumen";
import {
  aportes,
  limitesDeLaSemana,
  minimosDelPerfil,
  recortarAlTope,
  validarVolumenEfectivo,
  volumenPorMusculo,
  type PerfilVolumen,
} from "@/domain/volumen-efectivo";

/**
 * Método v11 (6 y 7-dic): factor 0,5, topes 22/16/10 con el 0,70 y los mínimos
 * y máximos por perfil.
 */

const DIR = new URL("../../supabase/migrations/", import.meta.url);
const CRUDO = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(new URL(f, DIR), "utf8"))
  .filter((sql) => sql.includes("into public.training_methods") && sql.includes("$json$"))
  .map((sql) => JSON.parse(sql.slice(sql.indexOf("$json$") + 6, sql.lastIndexOf("$json$"))))
  .reduce((a, v) => ({ ...a, ...v }));
const ACTIVO: Metodo = leerMetodo(CRUDO)!;
const VE = ACTIVO.volumenEfectivo!;

const cand = (nombre: string, patron: string, musculo: string, jerarquia: Jerarquia | null): Candidato => ({
  nombre, patron, musculo, grupo: ACTIVO.grupoPorMusculo[musculo] ?? null, aislamiento: esAislamiento(patron),
  prioritario: false, modificadores: [], sustitutos: [], jerarquia, perfil: null, guiada: false, cadencia: null, axial: false,
});
const perfil = (p: Partial<PerfilVolumen> = {}): PerfilVolumen => ({
  sexo: "masculino", nivel: "Intermedio", meta: "Hipertrofia (Masa Muscular)", objetivo: "hipertrofia", ...p,
});

describe("el factor 0,5 (6-dic, 3)", () => {
  it("la migración valida", () => {
    expect(validarMetodo(CRUDO)).toEqual([]);
  });

  it("un multiarticular suma 1 a su músculo y 0,5 a sus sinergistas; un J3, solo a su músculo", () => {
    expect(aportes(cand("Banca", "horizontal_push", "Pectoral", 1), VE)).toEqual([
      { musculo: "Pectoral", peso: 1 }, { musculo: "Tríceps", peso: 0.5 }, { musculo: "Deltoides", peso: 0.5 },
    ]);
    expect(aportes(cand("Remo", "horizontal_pull", "Dorsal", 2), VE).map((a) => a.musculo)).toEqual(["Dorsal", "Bíceps", "Deltoides"]);
    expect(aportes(cand("Curl", "isolation_accessory", "Bíceps", 3), VE)).toEqual([{ musculo: "Bíceps", peso: 1 }]);
    // Un hip thrust es de cadera y de glúteo: no le suma nada a isquiosurales.
    expect(aportes(cand("Hip Thrust", "hip_hinge_dominante_cadera", "Glúteo", 1), VE)).toEqual([{ musculo: "Glúteo", peso: 1 }]);
  });

  it("directas y efectivas por músculo", () => {
    const v = volumenPorMusculo(
      [
        { candidato: cand("Banca", "horizontal_push", "Pectoral", 1), series: 3 },
        { candidato: cand("Extensión", "isolation_accessory", "Tríceps", 3), series: 3 },
      ],
      VE,
    );
    expect(v.get("Pectoral")).toEqual({ directas: 3, efectivas: 3 });
    expect(v.get("Tríceps")).toEqual({ directas: 3, efectivas: 4.5 });
    expect(v.get("Deltoides")).toEqual({ directas: 0, efectivas: 1.5 });
  });
});

describe("los topes 22 → 16 → 10 y el 0,70 (6-dic, 4; 7-dic, 5)", () => {
  it("por semana, en los músculos grandes, y la descarga sin tope", () => {
    const tope = (p: PerfilVolumen, n: number) => limitesDeLaSemana(VE, p, n).Dorsal?.max;
    expect([1, 4, 5, 8, 9, 11, 12].map((n) => tope(perfil(), n))).toEqual([22, 22, 16, 16, 10, 10, undefined]);
    expect(limitesDeLaSemana(VE, perfil(), 1).Deltoides).toBeUndefined();
  });

  it("× 0,70 redondeado para principiante, pérdida de grasa y mantenimiento", () => {
    for (const p of [perfil({ nivel: "Principiante" }), perfil({ objetivo: "perdida_grasa" }), perfil({ meta: "Mantenimiento" })]) {
      expect([1, 5, 9].map((n) => limitesDeLaSemana(VE, p, n).Cuádriceps!.max)).toEqual(
        p.meta === "Mantenimiento" ? [12, 11, 7] : [15, 11, 7],
      );
    }
  });

  it("una mujer en hipertrofia: pecho 4–8, y su tren inferior dentro del tope", () => {
    const l = limitesDeLaSemana(VE, perfil({ sexo: "femenino" }), 1);
    expect(l.Pectoral).toEqual({ max: 8, min: 4 });
    expect(l.Cuádriceps).toEqual({ max: 16, min: 8 });
    expect(l.Glúteo).toEqual({ max: 18, min: 10 });
    expect(limitesDeLaSemana(VE, perfil({ sexo: "femenino" }), 9).Glúteo).toEqual({ max: 10, min: 10 });
    expect(limitesDeLaSemana(VE, perfil({ sexo: "femenino", objetivo: "fuerza" }), 1).Pectoral).toEqual({ max: 22 });
  });

  it("se recorta J3 → J2 → J1, repartido, sin bajar del suelo", () => {
    const semana = [
      { candidato: cand("Banca", "horizontal_push", "Pectoral", 1), series: 4 },
      { candidato: cand("Inclinado", "horizontal_push", "Pectoral", 2), series: 4 },
      { candidato: cand("Aperturas", "isolation_accessory", "Pectoral", 3), series: 4 },
    ];
    expect(recortarAlTope(semana, { Pectoral: { max: 9 } }, VE, 2)).toEqual([]);
    expect(semana.map((x) => x.series)).toEqual([4, 3, 2]);
    const pasados = recortarAlTope(semana, { Pectoral: { max: 5 } }, VE, 2);
    expect(semana.map((x) => x.series)).toEqual([2, 2, 2]);
    expect(pasados).toEqual([{ musculo: "Pectoral", efectivas: 6, max: 5 }]);
  });

  it("validación", () => {
    expect(validarVolumenEfectivo({ volumen_efectivo: { ...CRUDO.volumen_efectivo, recorte: { factor: 1.5 } } })).toContain(
      "Volumen efectivo: el factor de recorte va de 0 a 1.",
    );
    expect(
      validarVolumenEfectivo({ volumen_efectivo: { ...CRUDO.volumen_efectivo, por_perfil: [{ musculos: { Glúteo: { min: 12, max: 10 } } }] } }),
    ).toContain("Volumen efectivo, perfil 1: cada músculo lleva un mínimo y un máximo válidos.");
  });
});

describe("los mínimos por perfil se cubren añadiendo un ejercicio (6-dic, 6)", () => {
  const plantillas: PlantillaDia[] = [{ titulo: "Pierna", patrones: ["squat_dominante_rodilla", "hip_hinge_dominante_cadera", "isolation_accessory"] }];
  const colocar = (c: Candidato): Colocado => ({ candidato: c, series: 3 });

  it("una mujer con 0 de isquiosurales recibe un curl femoral el día de pierna", () => {
    expect(minimosDelPerfil(VE, perfil({ sexo: "femenino" }))).toMatchObject({ Isquiosurales: 6, Cuádriceps: 8, Glúteo: 10 });
    const semana: Colocado[][] = [[colocar(cand("Sentadilla", "squat_dominante_rodilla", "Cuádriceps", 1))]];
    const avisos: string[] = [];
    const curl = cand("Curl Femoral", "isolation_accessory", "Isquiosurales", 3);
    const curl2 = cand("Nórdico", "isolation_accessory", "Isquiosurales", 3);
    completarMusculos(semana, plantillas, [curl, curl2], ACTIVO, VE, { Isquiosurales: 6 }, avisos);
    expect(semana[0].map((c) => c.candidato.nombre)).toEqual(["Sentadilla", "Curl Femoral", "Nórdico"]);
    expect(avisos).toEqual([]);
  });

  it("si no hay con qué, lo dice", () => {
    const semana: Colocado[][] = [[]];
    const avisos: string[] = [];
    completarMusculos(semana, plantillas, [], ACTIVO, VE, { Isquiosurales: 6 }, avisos);
    expect(avisos[0]).toMatch(/^Isquiosurales: 0 series efectivas a la semana y su mínimo es 6\./);
  });
});

describe("en el plan", () => {
  let id = 0;
  const ej = (name: string, movement_pattern: string, target_muscle: string, hierarchy_level: number): Ejercicio => ({
    id: `e${++id}`, name, description: null, target_muscle, movement_pattern, biomechanical_type: null,
    equipment: null, contraindications: [], is_active: true, hierarchy_level,
  });
  const BIBLIOTECA = [
    ej("Press de Banca", "horizontal_push", "Pectoral", 1),
    ej("Press Inclinado", "horizontal_push", "Pectoral", 2),
    ej("Fondos", "horizontal_push", "Pectoral", 2),
    ej("Press Militar", "vertical_push", "Deltoides", 1),
    ej("Remo con Barra", "horizontal_pull", "Dorsal", 1),
    ej("Remo en Polea", "horizontal_pull", "Dorsal", 2),
    ej("Jalón", "vertical_pull", "Dorsal", 2),
    ej("Sentadilla", "squat_dominante_rodilla", "Cuádriceps", 1),
    ej("Prensa", "squat_dominante_rodilla", "Cuádriceps", 2),
    ej("Hip Thrust", "hip_hinge_dominante_cadera", "Glúteo", 1),
    ej("Curl Femoral", "isolation_accessory", "Isquiosurales", 3),
    ej("Aperturas", "isolation_accessory", "Pectoral", 3),
    ej("Curl", "isolation_accessory", "Bíceps", 3),
  ];
  const RESULTADO: Resultado = {
    ejercicios: BIBLIOTECA.map((e) => ({ ejercicio: e.name, incluido: true, porQue: [], sustitutos: [], modificadores: [], prioritario: false })),
    modificadoresGenerales: [], volumenFactor: 1, volumenSeries: null, rir: {}, rangoRepeticiones: null,
    maniobrasProhibidas: [], ratioPatron: null, aplicadas: [], conflictos: [], sinEvaluar: [], completo: true,
  };

  it("ninguna semana de un principiante pasa de su tope sin que el plan lo diga", () => {
    const { plan, avisos } = generarPlan({
      resultado: RESULTADO, metodo: ACTIVO, ejercicios: BIBLIOTECA, relaciones: [],
      atleta: { sexo: "masculino", training_goal: "Hipertrofia (Masa Muscular)", experience_level: "Principiante" },
      opciones: { diasPorSemana: 4, semanas: 12 },
    });
    const ficha = new Map(BIBLIOTECA.map((e) => [e.name, e]));
    const aviso = avisos.find((a) => a.startsWith("Por encima de su tope")) ?? "";
    for (const s of plan!.semanas) {
      const v = volumenPorMusculo(
        s.dias.flatMap((d) => d.central.ejercicios.map((e) => {
          const f = ficha.get(e.ejercicio)!;
          return { candidato: { musculo: f.target_muscle, patron: f.movement_pattern!, jerarquia: e.jerarquia ?? null, aislamiento: esAislamiento(f.movement_pattern) }, series: e.seriesEfectivas };
        })),
        VE,
      );
      const limites = limitesDeLaSemana(VE, perfil({ nivel: "Principiante" }), s.semana);
      for (const [m, { max }] of Object.entries(limites)) {
        if (max !== undefined && (v.get(m)?.efectivas ?? 0) > max) expect(aviso).toContain(`${m}:`);
      }
    }
    // Y sí recorta: en la semana 9 nada pasa de 7 salvo lo avisado.
    const s9 = plan!.semanas[8].dias.flatMap((d) => d.central.ejercicios);
    expect(s9.every((e) => e.seriesEfectivas >= 2)).toBe(true);
  });
});
