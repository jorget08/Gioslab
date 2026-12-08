/**
 * Modelos de periodización que cambian el plan semana a semana (5.2, v3).
 *
 * Hasta la v2 el modelo era un rótulo: el generador hacía lo mismo para
 * lineal, ondulante y ATR. Giovanni pidió el 26-oct que los principiantes
 * entren en LINEAL, y mandar a alguien a lineal sin cambiarle el plan es el
 * fallo que ya reportó en septiembre con el ATR: el rótulo dice una cosa y las
 * semanas otra.
 *
 * Su PDF "Planificación de mesociclos" (25-sep) trae el lineal semana a semana
 * —series, repeticiones e intensidad de cada una, con la descarga al final—, y
 * eso es lo que se carga aquí. Como el resto del método, la tabla es DATO
 * (`training_methods.method_data.modelos`) y la edita él (§3.1). Aquí solo se
 * lee con desconfianza.
 *
 * Desde el 7-dic todos los modelos son de 12 semanas con descarga en la 12, y
 * "no existe Semana 13": ya no se acortan bloques ni se repite la tabla.
 */

import { PERIODIZACIONES, type Periodizacion } from "@/domain/plan";

/**
 * Una fila de su tabla: lo que se hace esa semana en cada ejercicio.
 *
 * Repeticiones y RPE son opcionales: el lineal los fija semana a semana, pero
 * el de bloques solo mueve las series y deja que el rango y el RPE salgan del
 * objetivo, como en `gymapp`. Lo que la fila no dice, lo dice el objetivo.
 */
export interface SemanaModelo {
  series: number;
  repMin?: number;
  repMax?: number;
  rpePrimeras?: number;
  rpeUltima?: number;
  descarga: boolean;
  /** Nombre del bloque al que pertenece la semana, para la nota del día. */
  bloque?: string;
  /** Semana con RIR 0 en la última serie de los J3 elegibles (6-dic). */
  rir0J3?: boolean;
  /**
   * El techo de RPE de esa semana, por encima del de su jerarquía. El ATR de
   * realización va a 9,5 aunque un J1 no pase de RPE 9 el resto del año.
   */
  techoRpe?: number;
  /** Repeticiones propias de un nivel: el ATR de S11 hace 1–2 solo en un avanzado. */
  porNivel?: Record<string, { repMin: number; repMax: number }>;
}

/** Una sesión del ondulante con tabla: sus repeticiones y cómo se llama. */
export interface SesionModelo {
  nombre: string;
  repMin: number;
  repMax: number;
}

export interface Modelo {
  semanas: SemanaModelo[];
  /**
   * Las dos sesiones del ondulante (7-dic): la mecánica y la metabólica del DUP,
   * o la pesada y la de estiramiento del de hipertrofia. Sus repeticiones
   * mandan sobre las de la fila; la cadencia sigue saliendo de `ondulante_diario`.
   */
  sesiones?: { A: SesionModelo; B: SesionModelo };
}

type Crudo = Record<string, unknown>;
const esObjeto = (v: unknown): v is Crudo => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const esPeriodizacion = (v: unknown): v is Periodizacion =>
  typeof v === "string" && (PERIODIZACIONES as readonly string[]).includes(v);

/**
 * Problemas de `periodizacion_por_nivel`, `periodizacion_por_meta` y `modelos`. Son OPCIONALES:
 * un método sin ellos es la v2, que sigue siendo válida.
 */
export function validarModelos(crudo: Crudo): string[] {
  const e: string[] = [];

  for (const [clave, que] of [
    ["periodizacion_por_nivel", "nivel"],
    ["periodizacion_por_meta", "meta"],
  ] as const) {
    const mapa = crudo[clave];
    if (mapa === undefined) continue;
    if (!esObjeto(mapa)) e.push(`La periodización por ${que} no es un objeto.`);
    else
      for (const [k, p] of Object.entries(mapa)) {
        if (!esPeriodizacion(p)) e.push(`La ${que} "${k}" apunta a una periodización desconocida.`);
      }
  }

  const modelos = crudo.modelos;
  if (modelos === undefined) return e;
  if (!esObjeto(modelos)) return [...e, "Los modelos no son un objeto."];

  for (const [nombre, m] of Object.entries(modelos)) {
    if (!esPeriodizacion(nombre)) e.push(`Modelo desconocido: "${nombre}".`);
    const semanas = esObjeto(m) ? m.semanas : undefined;
    if (!Array.isArray(semanas) || semanas.length === 0) {
      e.push(`El modelo "${nombre}" no tiene semanas.`);
      continue;
    }
    const sesiones = esObjeto(m) ? m.sesiones : undefined;
    if (sesiones !== undefined) {
      for (const letra of ["A", "B"] as const) {
        const x = esObjeto(sesiones) && esObjeto(sesiones[letra]) ? sesiones[letra] : null;
        const repMin = num(x?.rep_min);
        const repMax = num(x?.rep_max);
        if (!x || typeof x.nombre !== "string" || repMin === null || repMax === null || repMin < 1 || repMin > repMax) {
          e.push(`El modelo "${nombre}": la sesión ${letra} necesita nombre y un rango de repeticiones válido.`);
        }
      }
    }
    semanas.forEach((s, i) => {
      const donde = `Modelo "${nombre}", semana ${i + 1}`;
      const f = esObjeto(s) ? s : {};
      const series = num(f.series);
      if (series === null || !Number.isInteger(series) || series < 1 || series > 20) {
        e.push(`${donde}: series inválidas.`);
      }
      // Las repeticiones van las dos o ninguna: media pareja no es un rango.
      if (f.rep_min !== undefined || f.rep_max !== undefined) {
        const repMin = num(f.rep_min);
        const repMax = num(f.rep_max);
        if (repMin === null || repMax === null || repMin < 1 || repMin > repMax) {
          e.push(`${donde}: el rango de repeticiones no es válido.`);
        }
      }
      for (const k of ["rpe", "rpe_primeras", "rpe_ultima"] as const) {
        if (f[k] === undefined) continue;
        const v = num(f[k]);
        if (v === null || v < 1 || v > 10) e.push(`${donde}: el RPE se sale de 1–10.`);
      }
      if (f.rir0_j3 !== undefined && typeof f.rir0_j3 !== "boolean") {
        e.push(`${donde}: el RIR 0 en J3 es sí o no.`);
      }
      if (f.techo_rpe !== undefined) {
        const t = num(f.techo_rpe);
        if (t === null || t < 1 || t > 10) e.push(`${donde}: el techo de RPE se sale de 1–10.`);
      }
      if (f.por_nivel !== undefined) {
        const ok =
          esObjeto(f.por_nivel) &&
          Object.values(f.por_nivel).every((r) => {
            const lo = esObjeto(r) ? num(r.rep_min) : null;
            const hi = esObjeto(r) ? num(r.rep_max) : null;
            return lo !== null && hi !== null && lo >= 1 && lo <= hi;
          });
        if (!ok) e.push(`${donde}: las repeticiones por nivel no son válidas.`);
      }
      const rpe1 = num(f.rpe_primeras);
      const rpe2 = num(f.rpe_ultima);
      if (rpe1 !== null && rpe2 !== null && rpe2 < rpe1) {
        e.push(`${donde}: la última serie tiene menos RPE que las anteriores.`);
      }
    });
  }
  return e;
}

/** Lee lo ya validado. */
export function leerModelos(crudo: Crudo): {
  periodizacionPorNivel: Record<string, Periodizacion>;
  periodizacionPorMeta: Record<string, Periodizacion>;
  modelos: Partial<Record<Periodizacion, Modelo>>;
} {
  const modelos: Partial<Record<Periodizacion, Modelo>> = {};
  for (const [nombre, m] of Object.entries((crudo.modelos as Crudo | undefined) ?? {})) {
    modelos[nombre as Periodizacion] = {
      semanas: ((m as Crudo).semanas as Crudo[]).map((s) => {
        // `rpe` a secas es la forma corta del lineal: un RPE para todas.
        const rpe = num(s.rpe);
        const fila: SemanaModelo = { series: s.series as number, descarga: s.descarga === true };
        if (num(s.rep_min) !== null) fila.repMin = s.rep_min as number;
        if (num(s.rep_max) !== null) fila.repMax = s.rep_max as number;
        const rpe1 = num(s.rpe_primeras) ?? rpe;
        const rpe2 = num(s.rpe_ultima) ?? rpe;
        if (rpe1 !== null) fila.rpePrimeras = rpe1;
        if (rpe2 !== null) fila.rpeUltima = rpe2;
        if (typeof s.bloque === "string") fila.bloque = s.bloque;
        if (s.rir0_j3 === true) fila.rir0J3 = true;
        if (num(s.techo_rpe) !== null) fila.techoRpe = s.techo_rpe as number;
        if (esObjeto(s.por_nivel)) {
          fila.porNivel = Object.fromEntries(
            Object.entries(s.por_nivel).map(([nivel, r]) => [
              nivel,
              { repMin: (r as Crudo).rep_min as number, repMax: (r as Crudo).rep_max as number },
            ]),
          );
        }
        return fila;
      }),
    };
    const ses = (m as Crudo).sesiones as Record<"A" | "B", Crudo> | undefined;
    if (ses) {
      const leer = (x: Crudo): SesionModelo => ({
        nombre: x.nombre as string,
        repMin: x.rep_min as number,
        repMax: x.rep_max as number,
      });
      modelos[nombre as Periodizacion]!.sesiones = { A: leer(ses.A), B: leer(ses.B) };
    }
  }
  return {
    periodizacionPorNivel: (crudo.periodizacion_por_nivel as Record<string, Periodizacion> | undefined) ?? {},
    periodizacionPorMeta: (crudo.periodizacion_por_meta as Record<string, Periodizacion> | undefined) ?? {},
    modelos,
  };
}

/** La fila que le toca a la semana N (desde 1). No hay semana 13: el generador lo impide antes. */
export function semanaDelModelo(modelo: Modelo, n: number): SemanaModelo {
  return modelo.semanas[Math.min(n, modelo.semanas.length) - 1];
}

/** Las repeticiones de la fila para ese atleta: las de su nivel, si la fila las tiene. */
export function repsDeLaFila(
  fila: SemanaModelo,
  nivel: string | null | undefined,
): { repMin?: number; repMax?: number } {
  const propias = nivel ? fila.porNivel?.[nivel] : undefined;
  return propias ?? { repMin: fila.repMin, repMax: fila.repMax };
}
