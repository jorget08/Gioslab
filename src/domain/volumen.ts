/**
 * El reparto del volumen semanal (parte de la tarea 5.3).
 *
 * Su método razona en series POR GRUPO MUSCULAR Y SEMANA —«de 10 a 22 según el
 * grupo»— y un plan se escribe en series POR EJERCICIO. Todo este archivo es esa
 * conversión, que resultó tener dos mitades distintas:
 *
 *   · Faltan SERIES  → se suben o se bajan, dentro del suelo y el techo por
 *     ejercicio (`ajustarVolumen`).
 *   · Faltan EJERCICIOS → con un solo curl en la semana no se llega a sus 8
 *     series de brazo ni poniéndole el techo de 5, así que hay que meter otro
 *     (`completarVolumen`).
 *
 * Confundir las dos es el fallo que tuvo la primera versión: subía series a un
 * grupo que necesitaba otro ejercicio, se quedaba corta y avisaba de algo que sí
 * tenía arreglo.
 *
 * Vive aparte de `generador.ts` porque juntos pasaban de 500 líneas y porque son
 * dos cosas: uno decide QUÉ ejercicios y el otro CUÁNTAS series.
 */

import { rangoDeEleccion, type Jerarquia, type Perfil } from "@/domain/jerarquias";
import { seriesSemanalesDe, type Metodo, type PlantillaDia } from "@/domain/metodo";
import type { Resultado } from "@/domain/motor";
import { rompeTopes } from "@/domain/prescripcion";
import { volumenPorMusculo, type VolumenEfectivo } from "@/domain/volumen-efectivo";

/** Un ejercicio aprobado por el motor, con lo que hace falta para colocarlo. */
export interface Candidato {
  nombre: string;
  patron: string;
  musculo: string | null;
  grupo: string | null;
  aislamiento: boolean;
  prioritario: boolean;
  modificadores: string[];
  sustitutos: string[];
  /** Su clasificación J1/J2/J3 (25-sep). `null` = él aún no la dio. */
  jerarquia: Jerarquia | null;
  perfil: Perfil | null;
  guiada: boolean;
  /** La de su ficha (16-nov); `null` = la de su jerarquía. */
  cadencia: string | null;
  axial: boolean;
  /** J3 seguro para llegar al fallo en la última serie (6-dic). */
  rir0?: boolean;
}

/** Un candidato ya colocado en un día, con sus series antes de ajustar. */
export interface Colocado {
  candidato: Candidato;
  series: number;
}

/** Minúsculas, sin tildes y sin lo que va entre paréntesis. */
const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * ¿Son el mismo ejercicio base? "Fondos en Paralelas (énfasis pectoral)" y
 * "(énfasis tríceps)" lo son, y "Peso Muerto Rumano" y "… desde Bloque"
 * también: uno es el otro con un apellido. Giovanni, 3-nov: en una sesión el
 * mismo aparato no se repite; el accesorio busca una variante distinta.
 */
export function mismaBase(a: string, b: string): boolean {
  const x = normal(a);
  const y = normal(b);
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

/**
 * ¿Entra este músculo en un día acotado por músculos? Sin tildes ni
 * mayúsculas y por prefijo, porque la biblioteca escribe "Glúteo" y "glúteo
 * mayor" para lo mismo.
 */
export function musculoDelDia(musculo: string | null, plantilla: PlantillaDia): boolean {
  if (!plantilla.musculos) return true;
  if (musculo === null) return false;
  const m = normal(musculo);
  return plantilla.musculos.some((l) => m.startsWith(normal(l)));
}

/** ¿Este ejercicio puede ir en este día de su reparto? */
export function cabeEnElDia(c: Candidato, plantilla: PlantillaDia): boolean {
  return (plantilla.patrones as readonly string[]).includes(c.patron) && musculoDelDia(c.musculo, plantilla);
}

/**
 * El rango semanal que le toca a un grupo, con el motor por delante.
 *
 * Su `volumen_series` (nivel 4) sustituye al rango del método y su
 * `volumen_factor` (nivel 2) escala lo que quede: el método es la dosis por
 * defecto, el motor es lo que ESE atleta tolera.
 */
function rangoDelGrupo(
  grupo: string,
  metodo: Metodo,
  resultado: Resultado,
): { min: number; max: number } | null {
  const base = resultado.volumenSeries ?? seriesSemanalesDe(metodo, grupo);
  if (!base) return null;
  const f = resultado.volumenFactor;
  return {
    min: Math.max(1, Math.round(base.min * f)),
    max: Math.max(1, Math.round(base.max * f)),
  };
}

/** Los grupos que hoy tiene el plan y cuántos ejercicios lleva cada uno. */
function ejerciciosPorGrupo(semana: Colocado[][]): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const c of semana.flat()) {
    if (c.candidato.grupo) cuenta.set(c.candidato.grupo, (cuenta.get(c.candidato.grupo) ?? 0) + 1);
  }
  return cuenta;
}

/**
 * Añade ejercicios cuando un grupo no llega a su mínimo ni con el techo puesto.
 *
 * Su tabla pide 8 series de brazo a la semana y el techo por ejercicio es 5:
 * con un solo curl en toda la semana no se llega, por mucho que se suban las
 * series. Lo que falta no son series, son ejercicios, y eso no lo arregla
 * `ajustarVolumen`.
 *
 * Se añade al día que YA entrena ese grupo —el aislamiento de brazo va donde
 * está el torso— y, si ninguno lo entrena, al más vacío. Un día de pierna no
 * lo recibe nunca: sus días de pierna van acotados por músculo en el método
 * (v5), así que `cabeEnElDia` ya lo deja fuera.
 */
export function completarVolumen(
  semana: Colocado[][],
  plantillas: PlantillaDia[],
  candidatos: Candidato[],
  metodo: Metodo,
  resultado: Resultado,
): void {
  const { maximo } = metodo.seriesPorEjercicio;
  const seriesBase = (c: Candidato) =>
    c.aislamiento ? metodo.seriesPorEjercicio.aislamiento : metodo.seriesPorEjercicio.compuesto;

  let guardia = 30;
  while (guardia-- > 0) {
    const cuenta = ejerciciosPorGrupo(semana);
    const enPlan = new Set(semana.flat().map((c) => c.candidato.nombre));

    // Un grupo al que no le da ni multiplicando por el techo de series.
    const faltos = [...cuenta.keys()]
      .filter((g) => {
        const rango = rangoDelGrupo(g, metodo, resultado);
        return rango !== null && (cuenta.get(g) ?? 0) * maximo < rango.min - metodo.prescripcion.toleranciaSeries;
      })
      .sort((a, b) => a.localeCompare(b, "es"));

    let anadido = false;
    for (const grupo of faltos) {
      const opciones = candidatos
        .filter((c) => c.grupo === grupo && !enPlan.has(c.nombre))
        // Por su jerarquía y no por orden alfabético: el alfabeto era el que
        // decidía, y por eso a todo el mundo le salía la misma rutina.
        .sort((a, b) => rangoDeEleccion(a) - rangoDeEleccion(b) || a.nombre.localeCompare(b.nombre, "es"));

      for (const cand of opciones) {
        if (meterEnUnDia(semana, plantillas, cand, metodo, (c) => c.candidato.grupo === grupo, seriesBase(cand))) {
          anadido = true;
          break;
        }
      }
      if (anadido) break;
    }
    if (!anadido) return;
  }
}

/**
 * Mete al candidato en el mejor día que lo admita: el que ya entrena lo suyo
 * (`afin`), si no el más vacío. Respeta lo mismo que la elección del día: el
 * máximo de ejercicios, sus topes, el mismo aparato, un solo axial pesado y un
 * solo J1 por músculo. `false` si ningún día lo admite.
 */
function meterEnUnDia(
  semana: Colocado[][],
  plantillas: PlantillaDia[],
  cand: Candidato,
  metodo: Metodo,
  afin: (c: Colocado) => boolean,
  series: number,
): boolean {
  const dias = semana
    .map((dia, i) => ({ dia, i }))
    .filter(
      ({ dia, i }) =>
        cabeEnElDia(cand, plantillas[i]) &&
        dia.length < metodo.ejerciciosPorDia.max &&
        !rompeTopes(metodo.prescripcion, dia.map((c) => c.candidato), cand) &&
        !dia.some((c) => mismaBase(c.candidato.nombre, cand.nombre)) &&
        !(cand.axial && cand.jerarquia === 1 && dia.some((c) => c.candidato.axial && c.candidato.jerarquia === 1)) &&
        // Un segundo J1 del mismo músculo el mismo día repite estímulo.
        !(cand.jerarquia === 1 && dia.some((c) => c.candidato.jerarquia === 1 && c.candidato.musculo === cand.musculo)),
    )
    .sort((a, b) => Number(b.dia.some(afin)) - Number(a.dia.some(afin)) || a.dia.length - b.dia.length || a.i - b.i);
  if (dias.length === 0) return false;
  dias[0].dia.push({ candidato: cand, series });
  return true;
}

/**
 * Sus mínimos por músculo en series efectivas (v11): el tren inferior de una
 * mujer, el 8–12 de mantenimiento. Se llega AÑADIENDO un ejercicio de ese
 * músculo, no subiendo series —él quiere 3 efectivas por ejercicio—, y se
 * prefiere el día que ya lo entrena. Lo que no se alcanza se avisa.
 */
export function completarMusculos(
  semana: Colocado[][],
  plantillas: PlantillaDia[],
  candidatos: Candidato[],
  metodo: Metodo,
  v: VolumenEfectivo,
  minimos: Record<string, number>,
  avisos: string[],
): void {
  const seriesBase = (c: Candidato) =>
    c.aislamiento ? metodo.seriesPorEjercicio.aislamiento : metodo.seriesPorEjercicio.compuesto;
  for (const musculo of Object.keys(minimos).sort((a, b) => a.localeCompare(b, "es"))) {
    const efectivas = () => volumenPorMusculo(semana.flat(), v).get(musculo)?.efectivas ?? 0;
    let guardia = 10;
    while (efectivas() < minimos[musculo] && guardia-- > 0) {
      const enPlan = new Set(semana.flat().map((c) => c.candidato.nombre));
      const opciones = candidatos
        .filter((c) => c.musculo === musculo && !enPlan.has(c.nombre))
        .sort((a, b) => rangoDeEleccion(a) - rangoDeEleccion(b) || a.nombre.localeCompare(b.nombre, "es"));
      if (!opciones.some((c) => meterEnUnDia(semana, plantillas, c, metodo, (x) => x.candidato.musculo === musculo, seriesBase(c)))) break;
    }
    if (efectivas() < minimos[musculo]) {
      avisos.push(
        `${musculo}: ${efectivas()} series efectivas a la semana y su mínimo es ${minimos[musculo]}. ` +
          "Ningún día admite otro ejercicio aprobado de ese músculo sin pasar de 6 ejercicios, " +
          "de 2 por perfil o de su techo de J1.",
      );
    }
  }
}

/**
 * Ajusta las series para caer dentro de su rango semanal por grupo muscular.
 *
 * Su método razona en series POR GRUPO Y SEMANA (10–22 según grupo); un plan se
 * escribe en series POR EJERCICIO. Aquí se reparte la diferencia: se sube al que
 * menos tiene y se baja al que más, dentro del suelo y el techo por ejercicio.
 *
 * Cuando no se llega —porque el motor dejó fuera media biblioteca— NO se fuerza:
 * se avisa con el número exacto. Es la diferencia entre un plan que cumple su
 * método y uno que lo aparenta.
 */
export function ajustarVolumen(
  semana: Colocado[][],
  metodo: Metodo,
  resultado: Resultado,
  avisos: string[],
): void {
  const { minimo, maximo } = metodo.seriesPorEjercicio;
  const todos = semana.flat();
  const grupos = [...new Set(todos.map((c) => c.candidato.grupo).filter((g): g is string => !!g))];

  for (const grupo of grupos.sort((a, b) => a.localeCompare(b, "es"))) {
    const rango = rangoDelGrupo(grupo, metodo, resultado);
    if (!rango) continue;

    const delGrupo = todos.filter((c) => c.candidato.grupo === grupo);
    const total = () => delGrupo.reduce((s, c) => s + c.series, 0);

    let guardia = 200;
    while (total() > rango.max && guardia-- > 0) {
      const candidato = delGrupo
        .filter((c) => c.series > minimo)
        .sort((a, b) => b.series - a.series)[0];
      if (!candidato) break;
      candidato.series -= 1;
    }
    while (total() < rango.min && guardia-- > 0) {
      const candidato = delGrupo
        .filter((c) => c.series < maximo)
        .sort((a, b) => a.series - b.series)[0];
      if (!candidato) break;
      candidato.series += 1;
    }

    // Su margen de ±1 (16-nov): 15 de 16 no es un plan que incumpla su método.
    const hecho = total();
    const margen = metodo.prescripcion.toleranciaSeries;
    if (hecho < rango.min - margen) {
      avisos.push(
        `${grupo}: quedan ${hecho} series a la semana y su método pide ${rango.min}. ` +
          "Faltan ejercicios aprobados de ese grupo, no es un ajuste que se pueda apretar más.",
      );
    } else if (hecho > rango.max + margen) {
      avisos.push(
        `${grupo}: quedan ${hecho} series a la semana y su método tope está en ${rango.max}.`,
      );
    }
  }
}
