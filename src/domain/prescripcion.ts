/**
 * Cómo se prescribe cada ejercicio dentro de su semana (método v7, 16-nov).
 *
 * Aparte de `metodo.ts` y `generador.ts` por tamaño, y porque son cuatro
 * piezas que Giovanni mandó juntas en su "Plan de corrección backend":
 *
 *   1. CADENCIA POR JERARQUÍA. "Eliminar la asignación fija de 3010… J1 3010
 *      o 2010, J2 3110, J3 2011". La de cada ejercicio (su matriz de 125) manda;
 *      sin ella, la de su jerarquía; sin jerarquía, la del objetivo.
 *   2. CONCÉNTRICA EXPLOSIVA. "En bloques de Fuerza o ATR (Realización), la
 *      concéntrica debe cambiar automáticamente a X". Solo en lo que no es
 *      aislamiento: un curl explosivo no es lo que pide.
 *   3. TOLERANCIA DE VOLUMEN. "Amplía el margen semanal en ±1 serie para que
 *      no arroje alerta si quedan 15 en lugar de 16."
 *   4. ONDULANTE DIARIO. "Alterna entre Sesión A y Sesión B de la misma
 *      semana… Día A 6-8 reps pesadas | Día B 10-12 estiramiento… 2010 vs
 *      4110". Las cifras son las de su ejemplo, y son DATO: él las cambia.
 *
 * Y las de sus respuestas del 19-nov (método v8):
 *
 *   5. TECHO NEURAL. "Máximo 1×J1 en pierna y máximo 2×J1 en torso,
 *      completando siempre con J2 y al menos 1–2×J3 (nunca 3×J1 ni 0×J3)."
 *   6. PERFIL. "Máximo 2 ejercicios del mismo perfil de resistencia por
 *      sesión (evitando 3 de acortamiento o 3 de estiramiento)."
 *   7. RIR 1 EN MULTIARTICULARES. "Aplica RIR 1 (RPE 9) como regla general en
 *      J1 y J2." Es un TECHO: la semana puede pedir menos, nunca más.
 *   8. ONDULANTE EN DÉFICIT. "8–10 (día A) y 12–15 (día B)" en pérdida de
 *      grasa; hipertrofia y recomposición se quedan en 6–8 / 10–12.
 *
 * Y las de su "Especificación de lógica de programación" (6-dic, método v9):
 *
 *   9. PECHO EN MUJER. "Pecho a 4–8 series semanales: aplica por defecto en
 *      toda mujer con objetivo de Hipertrofia o Recomposición/Estética." Es un
 *      rango semanal por perfil que sustituye al del grupo.
 *  10. RIR 0 EN J3. "Únicamente a ejercicios J3 monoarticulares de bajo
 *      riesgo… en la última serie, en fases/semanas indicadas." Qué ejercicio
 *      es elegible lo dice su ficha (`rir0_eligible`); qué semana, la fila de
 *      su modelo (`rir0_j3`).
 *
 * La explosiva (2) quedó confirmada tal cual: J1 y J2 en Realización,
 * Intensificación y objetivo fuerza; J3 siempre controlado.
 *
 * Todo es opcional en el método: sin estas claves el plan sale como en la v6.
 */

import type { Jerarquia } from "@/domain/jerarquias";
import type { Resultado } from "@/domain/motor";
import { esCadencia, OBJETIVOS, type Objetivo } from "@/domain/plan";

export interface SesionOndulante {
  repMin: number;
  repMax: number;
  cadencia: string;
}

export interface TechoNeural {
  /** Máximo de J1 por sesión en lo que es de pierna (sentadilla y bisagra). */
  pierna: number;
  /** Máximo de J1 por sesión en lo que es de torso (empujes y tracciones). */
  torso: number;
  /** Mínimo de J3 por sesión. */
  j3Minimo: number;
}

export interface Prescripcion {
  toleranciaSeries: number;
  cadenciaPorJerarquia: Partial<Record<Jerarquia, string>>;
  explosiva: { bloques: string[]; objetivos: string[] };
  ondulanteDiario: { A: SesionOndulante; B: SesionOndulante } | null;
  /** Repeticiones del A/B que cambian con el objetivo (v8). La cadencia es la de `ondulanteDiario`. */
  ondulantePorObjetivo: Partial<Record<Objetivo, Record<"A" | "B", { repMin: number; repMax: number }>>>;
  techoNeural: TechoNeural | null;
  /** Máximo de ejercicios del mismo perfil de resistencia por sesión. */
  maximoPorPerfil: number | null;
  /** Techo de RPE por jerarquía: J1 y J2 a RPE 9 (RIR 1). */
  rpeMaximoPorJerarquia: Partial<Record<Jerarquia, number>>;
  /** Rangos semanales que cambian con el sexo y el objetivo (v9): pecho 4–8 en mujer. */
  volumenPorPerfil: VolumenPorPerfil[];
}

export interface VolumenPorPerfil {
  sexo: string;
  objetivos: Objetivo[];
  /** Por grupo de su tabla (`series_semanales`), como allí. */
  series: Record<string, { min: number; max: number }>;
}

const PATRONES_PIERNA = ["squat_dominante_rodilla", "hip_hinge_dominante_cadera"];
const PATRONES_TORSO = ["horizontal_push", "horizontal_pull", "vertical_push", "vertical_pull"];

/** A qué cuenta del techo neural va un patrón. `null` = a ninguna. */
export function segmentoNeural(patron: string): "pierna" | "torso" | null {
  if (PATRONES_PIERNA.includes(patron)) return "pierna";
  if (PATRONES_TORSO.includes(patron)) return "torso";
  return null;
}

/**
 * ¿Meter este ejercicio en la sesión rompe el techo neural o el de perfil?
 *
 * Lo usan la elección del día y el relleno de volumen: los dos meten
 * ejercicios y los dos tienen que respetar los mismos topes.
 */
export function rompeTopes(
  p: Prescripcion,
  sesion: readonly { patron: string; jerarquia: Jerarquia | null; perfil: string | null }[],
  c: { patron: string; jerarquia: Jerarquia | null; perfil: string | null },
): boolean {
  if (p.techoNeural && c.jerarquia === 1) {
    const seg = segmentoNeural(c.patron);
    if (seg) {
      const ya = sesion.filter((e) => e.jerarquia === 1 && segmentoNeural(e.patron) === seg).length;
      if (ya >= p.techoNeural[seg]) return true;
    }
  }
  if (p.maximoPorPerfil !== null && c.perfil) {
    if (sesion.filter((e) => e.perfil === c.perfil).length >= p.maximoPorPerfil) return true;
  }
  return false;
}

type Crudo = Record<string, unknown>;
const esObjeto = (v: unknown): v is Crudo => typeof v === "object" && v !== null && !Array.isArray(v);
const textos = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export function validarPrescripcion(crudo: Crudo): string[] {
  const e: string[] = [];
  const t = crudo.tolerancia_series;
  if (t !== undefined && (!Number.isInteger(t) || (t as number) < 0 || (t as number) > 4)) {
    e.push("La tolerancia de series tiene que ir de 0 a 4.");
  }
  const cpj = crudo.cadencia_por_jerarquia;
  if (cpj !== undefined) {
    if (!esObjeto(cpj)) e.push("La cadencia por jerarquía no es un objeto.");
    else
      for (const [j, c] of Object.entries(cpj)) {
        if (!["1", "2", "3"].includes(j)) e.push(`Cadencia para una jerarquía que no existe: "${j}".`);
        if (!esCadencia(c)) e.push(`La cadencia de J${j} son cuatro cifras, como 3010.`);
      }
  }
  const x = crudo.cadencia_explosiva;
  if (x !== undefined && (!esObjeto(x) || !textos(x.bloques ?? []) || !textos(x.objetivos ?? []))) {
    e.push("La cadencia explosiva lleva listas de bloques y de objetivos.");
  }
  const o = crudo.ondulante_diario;
  if (o !== undefined) {
    for (const s of ["A", "B"] as const) {
      const f = esObjeto(o) ? o[s] : undefined;
      if (
        !esObjeto(f) ||
        !Number.isInteger(f.rep_min) ||
        !Number.isInteger(f.rep_max) ||
        (f.rep_min as number) < 1 ||
        (f.rep_min as number) > (f.rep_max as number) ||
        !esCadencia(f.cadencia)
      ) {
        e.push(`El ondulante diario: la sesión ${s} necesita su rango de repeticiones y su cadencia.`);
      }
    }
  }
  const opo = crudo.ondulante_por_objetivo;
  if (opo !== undefined) {
    if (!esObjeto(opo)) e.push("El ondulante por objetivo no es un objeto.");
    else
      for (const [obj, ab] of Object.entries(opo)) {
        for (const s of ["A", "B"] as const) {
          const f = esObjeto(ab) ? ab[s] : undefined;
          if (!esObjeto(f) || !rangoValido(f.rep_min, f.rep_max)) {
            e.push(`El ondulante de "${obj}": la sesión ${s} necesita su rango de repeticiones.`);
          }
        }
      }
  }
  const tn = crudo.techo_neural;
  if (tn !== undefined) {
    const ok =
      esObjeto(tn) &&
      (["pierna", "torso", "j3_minimo"] as const).every(
        (k) => Number.isInteger(tn[k]) && (tn[k] as number) >= 0 && (tn[k] as number) <= 6,
      );
    if (!ok) e.push("El techo neural lleva pierna, torso y j3_minimo, de 0 a 6.");
  }
  const mpp = crudo.maximo_por_perfil;
  if (mpp !== undefined && (!Number.isInteger(mpp) || (mpp as number) < 1)) {
    e.push("El máximo por perfil tiene que ser un entero de 1 en adelante.");
  }
  const rmj = crudo.rpe_maximo_por_jerarquia;
  if (rmj !== undefined) {
    if (!esObjeto(rmj)) e.push("El RPE máximo por jerarquía no es un objeto.");
    else
      for (const [j, v] of Object.entries(rmj)) {
        if (!["1", "2", "3"].includes(j)) e.push(`RPE máximo para una jerarquía que no existe: "${j}".`);
        if (typeof v !== "number" || v < 1 || v > 10) e.push(`El RPE máximo de J${j} se sale de 1–10.`);
      }
  }
  const vpp = crudo.series_semanales_por_perfil;
  if (vpp !== undefined) {
    if (!Array.isArray(vpp)) e.push("Las series semanales por perfil no son una lista.");
    else
      vpp.forEach((f, i) => {
        const donde = `Series semanales por perfil, fila ${i + 1}`;
        if (!esObjeto(f) || typeof f.sexo !== "string") return void e.push(`${donde}: falta el sexo.`);
        if (!Array.isArray(f.objetivos) || f.objetivos.some((o) => !(OBJETIVOS as readonly unknown[]).includes(o))) {
          e.push(`${donde}: algún objetivo no existe.`);
        }
        if (!esObjeto(f.series) || Object.values(f.series).some((r) => !esObjeto(r) || !rangoValido(r.min, r.max))) {
          e.push(`${donde}: cada grupo necesita su mínimo y su máximo.`);
        }
      });
  }
  return e;
}

const rangoValido = (min: unknown, max: unknown) =>
  Number.isInteger(min) && Number.isInteger(max) && (min as number) >= 1 && (min as number) <= (max as number);

/** Lee lo ya validado. */
export function leerPrescripcion(crudo: Crudo): Prescripcion {
  const cpj = (crudo.cadencia_por_jerarquia as Record<string, string> | undefined) ?? {};
  const x = (crudo.cadencia_explosiva as Crudo | undefined) ?? {};
  const o = crudo.ondulante_diario as Record<"A" | "B", Crudo> | undefined;
  const tn = crudo.techo_neural as Crudo | undefined;
  const sesion = (f: Crudo): SesionOndulante => ({
    repMin: f.rep_min as number,
    repMax: f.rep_max as number,
    cadencia: f.cadencia as string,
  });
  return {
    toleranciaSeries: (crudo.tolerancia_series as number | undefined) ?? 0,
    cadenciaPorJerarquia: Object.fromEntries(Object.entries(cpj).map(([j, c]) => [Number(j), c])),
    explosiva: {
      bloques: (x.bloques as string[] | undefined) ?? [],
      objetivos: (x.objetivos as string[] | undefined) ?? [],
    },
    ondulanteDiario: o ? { A: sesion(o.A), B: sesion(o.B) } : null,
    ondulantePorObjetivo: Object.fromEntries(
      Object.entries((crudo.ondulante_por_objetivo as Record<string, Record<"A" | "B", Crudo>> | undefined) ?? {}).map(
        ([obj, ab]) => [
          obj,
          {
            A: { repMin: ab.A.rep_min as number, repMax: ab.A.rep_max as number },
            B: { repMin: ab.B.rep_min as number, repMax: ab.B.rep_max as number },
          },
        ],
      ),
    ),
    techoNeural: tn
      ? { pierna: tn.pierna as number, torso: tn.torso as number, j3Minimo: tn.j3_minimo as number }
      : null,
    maximoPorPerfil: (crudo.maximo_por_perfil as number | undefined) ?? null,
    rpeMaximoPorJerarquia: Object.fromEntries(
      Object.entries((crudo.rpe_maximo_por_jerarquia as Record<string, number> | undefined) ?? {}).map(([j, v]) => [
        Number(j),
        v,
      ]),
    ),
    volumenPorPerfil: ((crudo.series_semanales_por_perfil as Crudo[] | undefined) ?? []).map((f) => ({
      sexo: f.sexo as string,
      objetivos: f.objetivos as Objetivo[],
      series: f.series as Record<string, { min: number; max: number }>,
    })),
  };
}

/**
 * La tabla de series semanales de ESTE atleta: la del método con lo que cambia
 * su perfil por encima. Una mujer en hipertrofia lleva pecho a 4–8 (v9).
 */
export function seriesSemanalesDelPerfil(
  p: Prescripcion,
  base: Record<string, { min: number; max: number }>,
  sexo: string | null,
  objetivo: Objetivo,
): Record<string, { min: number; max: number }> {
  const propias = p.volumenPorPerfil.filter((f) => f.sexo === sexo && f.objetivos.includes(objetivo));
  return Object.assign({ ...base }, ...propias.map((f) => f.series));
}

/**
 * RIR 0 en la última serie (v9): solo si la semana lo indica y el ejercicio es
 * un J3 elegible. Las primeras series no cambian.
 */
export function rpeConFallo(
  rpe: { primeras: number; ultima: number },
  aplica: boolean,
): { primeras: number; ultima: number } {
  return aplica ? { primeras: rpe.primeras, ultima: 10 } : rpe;
}

/** La sesión A o B del ondulante, con las repeticiones de su objetivo si las tiene. */
export function sesionOndulante(p: Prescripcion, letra: "A" | "B", objetivo: Objetivo): SesionOndulante | null {
  if (!p.ondulanteDiario) return null;
  const propia = p.ondulantePorObjetivo[objetivo]?.[letra];
  return propia ? { ...p.ondulanteDiario[letra], ...propia } : p.ondulanteDiario[letra];
}

/**
 * El RPE con el techo de su jerarquía. Se recortan las dos —primeras y
 * última—, así que el orden (última ≥ primeras) se mantiene. Una semana con
 * techo propio (el ATR de realización, a 9,5) lo sustituye.
 */
export function rpeConTecho(
  p: Prescripcion,
  rpe: { primeras: number; ultima: number },
  jerarquia: Jerarquia | null,
  techoSemana?: number,
): { primeras: number; ultima: number } {
  const techo = techoSemana ?? (jerarquia ? p.rpeMaximoPorJerarquia[jerarquia] : undefined);
  if (techo === undefined) return rpe;
  return { primeras: Math.min(rpe.primeras, techo), ultima: Math.min(rpe.ultima, techo) };
}

/** ¿Esta semana va con concéntrica explosiva? Con bloque manda el bloque; sin él, el objetivo. */
export function esExplosiva(p: Prescripcion, bloque: string | undefined, objetivo: Objetivo): boolean {
  return bloque ? p.explosiva.bloques.includes(bloque) : p.explosiva.objetivos.includes(objetivo);
}

/**
 * Qué sesión del ondulante diario es cada día: A, B, o ninguna.
 *
 * Se alterna dentro de cada SEGMENTO —la primera pierna de la semana es A, la
 * segunda B—, no por posición en la semana: en un Torso/Pierna/Torso/Pierna,
 * alternar por posición daría A a los dos torsos. Un segmento que solo sale una
 * vez (el Full Body de 3 días) no tiene con qué ondular y se queda como está.
 */
export function sesionesOndulantes(plantillas: { patrones: string[] }[]): ("A" | "B" | null)[] {
  const PIERNA = ["squat_dominante_rodilla", "hip_hinge_dominante_cadera"];
  const TORSO = ["horizontal_push", "horizontal_pull", "vertical_push", "vertical_pull"];
  const segmento = (p: { patrones: string[] }) => {
    const pierna = p.patrones.some((x) => PIERNA.includes(x));
    const torso = p.patrones.some((x) => TORSO.includes(x));
    return pierna === torso ? null : pierna ? "pierna" : "torso";
  };
  const segmentos = plantillas.map(segmento);
  const vistos = new Map<string, number>();
  return segmentos.map((s) => {
    if (!s || segmentos.filter((x) => x === s).length < 2) return null;
    const n = vistos.get(s) ?? 0;
    vistos.set(s, n + 1);
    return n % 2 === 0 ? "A" : "B";
  });
}

/**
 * Repeticiones y cadencia de un ejercicio, de lo general a lo particular:
 * objetivo o tabla del modelo → sesión A/B del ondulante → lo que manda el
 * motor (la hipertensión fija 12–15). El motor va el último porque es
 * seguridad: manda sobre el método (regla 3 del generador).
 */
export function prescribir(args: {
  p: Prescripcion;
  repMin: number;
  repMax: number;
  cadenciaObjetivo?: string;
  cadenciaPropia: string | null;
  jerarquia: Jerarquia | null;
  aislamiento: boolean;
  explosiva: boolean;
  sesion: SesionOndulante | null;
  rangoMotor: Resultado["rangoRepeticiones"];
}): { repMin: number; repMax: number; cadencia?: string } {
  const { p, jerarquia, aislamiento } = args;
  const compuesto = !aislamiento && jerarquia !== 3;
  let cadencia =
    args.cadenciaPropia ?? (jerarquia ? p.cadenciaPorJerarquia[jerarquia] : undefined) ?? args.cadenciaObjetivo;
  let { repMin, repMax } = args;

  if (args.sesion) {
    repMin = args.sesion.repMin;
    repMax = args.sesion.repMax;
    if (compuesto) cadencia = args.sesion.cadencia;
  }
  if (cadencia && args.explosiva && compuesto) cadencia = `${cadencia.slice(0, 2)}X${cadencia.slice(3)}`;
  if (args.rangoMotor) {
    repMin = args.rangoMotor.min;
    repMax = args.rangoMotor.max;
  }
  return { repMin, repMax, ...(cadencia ? { cadencia } : {}) };
}

/**
 * El RPE que toca, después de que el motor diga la suya.
 *
 * `RPE = 10 − RIR` es conversión suya (2-sep). `fijo` clava, `delta` mueve y
 * `piso` pone un techo al RPE: un suelo de RIR 3 significa que no se puede
 * pasar de RPE 7, y eso viene de una regla de seguridad, así que recorta
 * siempre — nunca al revés.
 */
export function rpeConElMotor(
  base: { primeras: number; ultima: number },
  rir: Resultado["rir"],
): { primeras: number; ultima: number } {
  let primeras = base.primeras;
  let ultima = base.ultima;

  if (rir.fijo !== undefined) {
    primeras = 10 - rir.fijo;
    ultima = 10 - rir.fijo;
  }
  if (rir.delta !== undefined) {
    primeras -= rir.delta;
    ultima -= rir.delta;
  }
  if (rir.piso !== undefined) {
    const techo = 10 - rir.piso;
    primeras = Math.min(primeras, techo);
    ultima = Math.min(ultima, techo);
  }

  const acotar = (n: number) => Math.max(1, Math.min(10, Math.round(n * 2) / 2));
  primeras = acotar(primeras);
  ultima = acotar(ultima);
  // Si el recorte pisa el orden, mandan las dos iguales antes que una última
  // serie más suave que las anteriores, que `validarPlan` rechaza.
  if (ultima < primeras) primeras = ultima;

  return { primeras, ultima };
}
