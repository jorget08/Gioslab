/**
 * Volumen efectivo, topes por bloque y mínimos por perfil (5.2, método v11).
 *
 * Su "Especificación" del 6-dic (puntos 3, 4 y 6) y su "Resumen" del 7-dic
 * (punto 5). Tres reglas que hablan en series EFECTIVAS POR MÚSCULO y semana,
 * no en series por grupo como `volumen.ts`:
 *
 * 1. FACTOR 0,5. Una serie de un multiarticular (J1/J2) suma 1 a su músculo y
 *    0,5 a los sinergistas de su patrón; un J3 suma 1 solo a su músculo.
 *
 * 2. TOPES 22 → 16 → 10 por músculo grande, semana a semana, escalados por 0,70
 *    en principiantes, pérdida de grasa y mantenimiento. Si un músculo se pasa,
 *    se le quitan series empezando por los J3 —son los que menos aportan al
 *    resto—, sin bajar del suelo por ejercicio. Si aun así no cabe, se avisa.
 *
 * 3. MÍNIMOS Y MÁXIMOS POR PERFIL: el tren inferior de una mujer, su pecho a
 *    4–8 y el 8–12 de mantenimiento. El mínimo se alcanza AÑADIENDO un
 *    ejercicio, no subiendo series: él quiere 3 efectivas por ejercicio.
 *
 * Como todo el método, las cifras son DATO (`method_data.volumen_efectivo`).
 */

import { OBJETIVOS, type Objetivo } from "@/domain/plan";
import type { Candidato } from "@/domain/volumen";

export interface FilaPerfil {
  sexo?: string;
  niveles?: string[];
  objetivos?: Objetivo[];
  metas?: string[];
  musculos: Record<string, { min?: number; max?: number }>;
}

export interface VolumenEfectivo {
  sinergistasPorPatron: Record<string, string[]>;
  musculosGrandes: string[];
  /** Tope de la semana N en la posición N−1. `null` = sin tope (la descarga). */
  topesPorSemana: (number | null)[];
  recorte: { factor: number; niveles: string[]; objetivos: Objetivo[]; metas: string[] } | null;
  porPerfil: FilaPerfil[];
}

/** Quién es el atleta, para saber qué topes y mínimos le tocan. */
export interface PerfilVolumen {
  sexo: string | null;
  nivel: string | null;
  meta: string | null;
  objetivo: Objetivo;
}

type Crudo = Record<string, unknown>;
const esObjeto = (v: unknown): v is Crudo => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const textos = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Problemas de `volumen_efectivo`. Es opcional: sin él no hay topes ni mínimos. */
export function validarVolumenEfectivo(crudo: Crudo): string[] {
  const v = crudo.volumen_efectivo;
  if (v === undefined) return [];
  if (!esObjeto(v)) return ["El volumen efectivo no es un objeto."];
  const e: string[] = [];
  const sin = v.sinergistas_por_patron;
  if (!esObjeto(sin) || !Object.values(sin).every(textos)) {
    e.push("Volumen efectivo: los sinergistas por patrón son listas de músculos.");
  }
  if (!textos(v.musculos_grandes)) e.push("Volumen efectivo: los músculos grandes son una lista.");
  const topes = v.topes_por_semana;
  if (!Array.isArray(topes) || !topes.every((t) => t === null || (num(t) !== null && (t as number) > 0))) {
    e.push("Volumen efectivo: los topes por semana son números positivos o vacíos.");
  }
  const r = v.recorte;
  if (r !== undefined) {
    const f = esObjeto(r) ? num(r.factor) : null;
    if (f === null || f <= 0 || f > 1) e.push("Volumen efectivo: el factor de recorte va de 0 a 1.");
    if (esObjeto(r) && Array.isArray(r.objetivos) && !r.objetivos.every((o) => (OBJETIVOS as readonly unknown[]).includes(o))) {
      e.push("Volumen efectivo: el recorte nombra un objetivo que no existe.");
    }
  }
  const filas = v.por_perfil;
  if (filas !== undefined && !Array.isArray(filas)) e.push("Volumen efectivo: el volumen por perfil no es una lista.");
  (Array.isArray(filas) ? filas : []).forEach((f, i) => {
    const m = esObjeto(f) ? f.musculos : undefined;
    const ok =
      esObjeto(m) &&
      Object.values(m).every((x) => {
        if (!esObjeto(x)) return false;
        const lo = x.min === undefined ? 0 : num(x.min);
        const hi = x.max === undefined ? Infinity : num(x.max);
        return lo !== null && hi !== null && lo >= 0 && lo <= hi;
      });
    if (!ok) e.push(`Volumen efectivo, perfil ${i + 1}: cada músculo lleva un mínimo y un máximo válidos.`);
  });
  return e;
}

/** Lee lo ya validado. `null` si el método no lo trae. */
export function leerVolumenEfectivo(crudo: Crudo): VolumenEfectivo | null {
  const v = crudo.volumen_efectivo as Crudo | undefined;
  if (!v) return null;
  const r = v.recorte as Crudo | undefined;
  return {
    sinergistasPorPatron: v.sinergistas_por_patron as Record<string, string[]>,
    musculosGrandes: v.musculos_grandes as string[],
    topesPorSemana: v.topes_por_semana as (number | null)[],
    recorte: r
      ? {
          factor: r.factor as number,
          niveles: (r.niveles as string[] | undefined) ?? [],
          objetivos: (r.objetivos as Objetivo[] | undefined) ?? [],
          metas: (r.metas as string[] | undefined) ?? [],
        }
      : null,
    porPerfil: ((v.por_perfil as Crudo[] | undefined) ?? []).map((f) => ({
      ...(typeof f.sexo === "string" ? { sexo: f.sexo } : {}),
      ...(Array.isArray(f.niveles) ? { niveles: f.niveles as string[] } : {}),
      ...(Array.isArray(f.objetivos) ? { objetivos: f.objetivos as Objetivo[] } : {}),
      ...(Array.isArray(f.metas) ? { metas: f.metas as string[] } : {}),
      musculos: f.musculos as Record<string, { min?: number; max?: number }>,
    })),
  };
}

/** A qué músculos suma una serie de este ejercicio, y cuánto. */
export function aportes(c: Pick<Candidato, "musculo" | "patron" | "jerarquia" | "aislamiento">, v: VolumenEfectivo) {
  const out: { musculo: string; peso: number }[] = [];
  if (c.musculo) out.push({ musculo: c.musculo, peso: 1 });
  // El 0,5 es de los multiarticulares (J1/J2). Uno sin jerarquía cuenta como tal
  // si su patrón no es de aislamiento.
  if (c.jerarquia === 3 || c.aislamiento) return out;
  for (const s of v.sinergistasPorPatron[c.patron] ?? []) {
    if (s !== c.musculo) out.push({ musculo: s, peso: 0.5 });
  }
  return out;
}

/** Series directas y efectivas por músculo de un conjunto de ejercicios. */
export function volumenPorMusculo(
  ejercicios: { candidato: Pick<Candidato, "musculo" | "patron" | "jerarquia" | "aislamiento">; series: number }[],
  v: VolumenEfectivo,
): Map<string, { directas: number; efectivas: number }> {
  const out = new Map<string, { directas: number; efectivas: number }>();
  for (const { candidato, series } of ejercicios) {
    for (const { musculo, peso } of aportes(candidato, v)) {
      const x = out.get(musculo) ?? { directas: 0, efectivas: 0 };
      if (peso === 1) x.directas += series;
      x.efectivas += peso * series;
      out.set(musculo, x);
    }
  }
  return out;
}

const aplica = (f: FilaPerfil, p: PerfilVolumen) =>
  (!f.sexo || f.sexo === p.sexo) &&
  (!f.niveles || (!!p.nivel && f.niveles.includes(p.nivel))) &&
  (!f.objetivos || f.objetivos.includes(p.objetivo)) &&
  (!f.metas || (!!p.meta && f.metas.includes(p.meta)));

/** ¿Le toca el recorte de 0,70? Principiante, pérdida de grasa o mantenimiento. */
export function llevaRecorte(v: VolumenEfectivo, p: PerfilVolumen): boolean {
  const r = v.recorte;
  if (!r) return false;
  return (!!p.nivel && r.niveles.includes(p.nivel)) || r.objetivos.includes(p.objetivo) || (!!p.meta && r.metas.includes(p.meta));
}

/**
 * Mínimo y máximo efectivos de cada músculo en la semana N. Se cruzan el tope
 * del bloque (escalado si toca) y lo de su perfil: gana el máximo más bajo y el
 * mínimo más alto. Fuera de la tabla de topes, solo cuenta el perfil.
 */
export function limitesDeLaSemana(
  v: VolumenEfectivo,
  p: PerfilVolumen,
  semana: number,
): Record<string, { min?: number; max?: number }> {
  const out: Record<string, { min?: number; max?: number }> = {};
  const tope = v.topesPorSemana[semana - 1] ?? null;
  if (tope !== null) {
    const t = llevaRecorte(v, p) ? Math.round(tope * v.recorte!.factor) : tope;
    for (const m of v.musculosGrandes) out[m] = { max: t };
  }
  for (const f of v.porPerfil.filter((x) => aplica(x, p))) {
    for (const [m, r] of Object.entries(f.musculos)) {
      const x = (out[m] ??= {});
      if (r.max !== undefined) x.max = x.max === undefined ? r.max : Math.min(x.max, r.max);
      if (r.min !== undefined) x.min = Math.max(x.min ?? 0, r.min);
    }
  }
  return out;
}

/** Los mínimos que le tocan, sin topes de bloque: los que se cubren añadiendo ejercicios. */
export function minimosDelPerfil(v: VolumenEfectivo, p: PerfilVolumen): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of v.porPerfil.filter((x) => aplica(x, p))) {
    for (const [m, r] of Object.entries(f.musculos)) if (r.min !== undefined) out[m] = Math.max(out[m] ?? 0, r.min);
  }
  return out;
}

const ORDEN_RECORTE = (c: Pick<Candidato, "jerarquia" | "aislamiento">) =>
  c.jerarquia === 3 || (c.jerarquia === null && c.aislamiento) ? 0 : c.jerarquia === 1 ? 2 : 1;

/**
 * Quita series a lo que pase de su tope en una semana (muta `series`). Se recorta
 * primero lo que tiene ese músculo como principal, J3 antes que J2 y J2 antes
 * que J1; nunca por debajo de `suelo` ni quitando un ejercicio entero.
 * Devuelve los músculos que siguen pasados, con cuánto quedaron.
 */
export function recortarAlTope(
  ejercicios: { candidato: Pick<Candidato, "musculo" | "patron" | "jerarquia" | "aislamiento">; series: number }[],
  limites: Record<string, { min?: number; max?: number }>,
  v: VolumenEfectivo,
  suelo: number,
): { musculo: string; efectivas: number; max: number }[] {
  const pasados: { musculo: string; efectivas: number; max: number }[] = [];
  for (const [musculo, { max }] of Object.entries(limites).sort(([a], [b]) => a.localeCompare(b, "es"))) {
    if (max === undefined) continue;
    const efectivas = () => volumenPorMusculo(ejercicios, v).get(musculo)?.efectivas ?? 0;
    const contribuyen = ejercicios.filter((x) => aportes(x.candidato, v).some((a) => a.musculo === musculo));
    let guardia = 200;
    while (efectivas() > max && guardia-- > 0) {
      // Dentro de un mismo escalón, al que más series tiene: se reparte el
      // recorte en vez de dejar un ejercicio en el suelo y otro intacto.
      const x = contribuyen
        .filter((c) => c.series > suelo)
        .sort(
          (a, b) =>
            Number(b.candidato.musculo === musculo) - Number(a.candidato.musculo === musculo) ||
            ORDEN_RECORTE(a.candidato) - ORDEN_RECORTE(b.candidato) ||
            b.series - a.series,
        )[0];
      if (!x) break;
      x.series -= 1;
    }
    if (efectivas() > max) pasados.push({ musculo, efectivas: efectivas(), max });
  }
  return pasados;
}

/** `recortarAlTope` de la semana N, apuntando el primer músculo que no cupo (para un solo aviso). */
export function recortarSemana(
  ejercicios: Parameters<typeof recortarAlTope>[0],
  limites: Record<string, { min?: number; max?: number }>,
  v: VolumenEfectivo,
  suelo: number,
  semana: number,
  pasados: Map<string, string>,
): void {
  for (const x of recortarAlTope(ejercicios, limites, v, suelo)) {
    if (!pasados.has(x.musculo)) {
      pasados.set(x.musculo, `${x.musculo}: ${x.efectivas} series efectivas en la semana ${semana} y su tope es ${x.max}`);
    }
  }
}
