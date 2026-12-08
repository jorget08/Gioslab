/**
 * El generador de rutinas (tarea 5.3).
 *
 * ---------------------------------------------------------------------------
 * EL PUENTE QUE FALTABA
 * ---------------------------------------------------------------------------
 *
 * El motor (3.2) dice QUÉ ejercicios y con qué ajustes. El método (5.2) dice
 * CÓMO se programa: cuántos días, qué va cada día, cuántas series, en qué rango
 * y con qué descanso. Esto los junta y saca un `Plan` de la forma de la 5.1.
 *
 * Es una FUNCIÓN PURA: mismas entradas, mismo plan, sin fechas ni azar. No es
 * un capricho — la 5.6 compara su salida contra los planes que Giovanni ya
 * entregó, y eso solo se puede hacer si el resultado es reproducible. También
 * es lo que permite que el entrenador regenere y vea exactamente lo mismo.
 *
 * ---------------------------------------------------------------------------
 * TRES REGLAS DE LA CASA
 * ---------------------------------------------------------------------------
 *
 * 1. AQUÍ NO HAY NINGÚN NÚMERO SUYO. Series, repeticiones, RPE, descanso y
 *    reparto salen del `Metodo`. Lo que hay aquí es aritmética. Si mañana sube
 *    las series de espalda a 24, este archivo no cambia.
 *
 * 2. LO QUE NO SE PUEDE HACER SE DICE, NO SE MAQUILLA. Si no se llega a su
 *    mínimo de series porque el motor dejó fuera media biblioteca, sale en
 *    `avisos` con el número exacto. Un plan que finge cumplir su método es peor
 *    que uno que avisa de que no llega.
 *
 * 3. EL MOTOR MANDA SOBRE EL MÉTODO. Su `volumen_series` sustituye al rango del
 *    grupo, su `volumen_factor` lo escala y su `rir` recorta el RPE. El método
 *    es la dosis por defecto; el motor es lo que ese atleta concreto tolera.
 */

import { clasificacionDe, type Ejercicio } from "@/domain/ejercicios";
import {
  compensatoriosQueFaltan,
  FICHA_JERARQUIA,
  ordenarSesion,
} from "@/domain/jerarquias";
import { diasSinJ3, elegirDelDia } from "@/domain/eleccion";
import { repsDeLaFila, semanaDelModelo } from "@/domain/modelos";
import {
  esAislamiento,
  grupoDeMusculo,
  objetivoDeMeta,
  periodizacionPara,
  repartoPara,
  diasDisponibles,
  type Metodo,
} from "@/domain/metodo";
import { incluidos, type DecisionEjercicio, type Resultado } from "@/domain/motor";
import {
  cierrePara,
  esCadencia,
  FICHA_PERIODIZACION,
  rirDe,
  validarPlan,
  VERSION_PLAN,
  type DiaPlan,
  type EjercicioPlan,
  type Objetivo,
  type Periodizacion,
  type Plan,
  type SemanaPlan,
  type TipoSemana,
} from "@/domain/plan";
import { esExplosiva, prescribir, rpeConElMotor, rpeConFallo, rpeConTecho, seriesSemanalesDelPerfil, sesionOndulante, sesionesOndulantes } from "@/domain/prescripcion";
import { sustitutosDe, type Relacion } from "@/domain/relaciones";
import { limitesDeLaSemana, minimosDelPerfil, recortarSemana } from "@/domain/volumen-efectivo";
import {
  ajustarVolumen,
  completarMusculos,
  completarVolumen,
  type Candidato,
  type Colocado,
} from "@/domain/volumen";

// ---------------------------------------------------------------------------
// Entrada y salida
// ---------------------------------------------------------------------------

export interface AtletaGenerador {
  /** Obligatorio: opcional, un atleta sin él caía en silencio al reparto de hombre. */
  sexo: string | null;
  training_goal?: string | null;
  experience_level?: string | null;
}

export interface OpcionesGenerador {
  diasPorSemana: number;
  semanas: number;
  /**
   * Obligatorio cuando su meta no traduce a ninguno de los tres de Giovanni.
   * Hoy le pasa a "Mantenimiento", que dejó sin contestar.
   */
  objetivo?: Objetivo;
  /** El entrenador puede forzarla: §3.6, el sistema es un copiloto. */
  periodizacion?: Periodizacion;
  /** Él dijo "la 4ª o la 6ª semana". Por defecto, la que traiga el método. */
  cadenciaDescarga?: number;
}

export interface EntradaGenerador {
  resultado: Resultado;
  metodo: Metodo;
  /** La biblioteca, para saber patrón y músculo de cada ejercicio aprobado. */
  ejercicios: Ejercicio[];
  /** La matriz de equivalencia (4.3), de donde salen los sustitutos (5.5). */
  relaciones: Relacion[];
  atleta: AtletaGenerador;
  opciones: OpcionesGenerador;
}

export interface SalidaGenerador {
  /** `null` cuando no se puede armar. Medio plan no se devuelve. */
  plan: Plan | null;
  /** Lo que el entrenador tiene que saber antes de firmarlo. */
  avisos: string[];
  /** Por qué no hay plan. */
  errores: string[];
}

// ---------------------------------------------------------------------------
// El generador
// ---------------------------------------------------------------------------

export function generarPlan(entrada: EntradaGenerador): SalidaGenerador {
  const { resultado, metodo, ejercicios, relaciones, atleta, opciones } = entrada;
  const avisos: string[] = [];
  const errores: string[] = [];
  const sinPlan = (): SalidaGenerador => ({ plan: null, avisos, errores });

  // --- Lo que hay que saber antes de empezar ---------------------------------

  const objetivo = opciones.objetivo ?? objetivoDeMeta(metodo, atleta.training_goal);
  if (!objetivo) {
    errores.push(
      `Giovanni no ha dicho cómo se programa "${atleta.training_goal ?? "sin objetivo"}". ` +
        "Elige tú con qué objetivo generar: fuerza, hipertrofia o pérdida de grasa.",
    );
    return sinPlan();
  }

  const reparto = repartoPara(metodo, opciones.diasPorSemana, atleta.sexo);
  if (!reparto) {
    errores.push(
      `Su método no reparte semanas de ${opciones.diasPorSemana} días. ` +
        `Los que tiene: ${diasDisponibles(metodo).join(", ")}.`,
    );
    return sinPlan();
  }

  if (!Number.isInteger(opciones.semanas) || opciones.semanas < 1 || opciones.semanas > 52) {
    errores.push("El mesociclo tiene que ir de 1 a 52 semanas.");
    return sinPlan();
  }

  // Una prescripción incompleta no es una prescripción segura (3.7), y un plan
  // hereda eso entero: se generó sin saberlo todo.
  if (!resultado.completo) {
    avisos.push(
      `La evaluación está incompleta: ${resultado.sinEvaluar.length} ` +
        `${resultado.sinEvaluar.length === 1 ? "regla no se pudo comprobar" : "reglas no se pudieron comprobar"}. ` +
        "Este plan puede cambiar cuando se completen las mediciones.",
    );
  }

  // --- Candidatos ------------------------------------------------------------

  const fichaDe = new Map(ejercicios.map((e) => [e.name, e]));
  const aprobados = incluidos(resultado);
  const nombresAprobados = new Set(aprobados.map((d) => d.ejercicio));
  const sinPatron: string[] = [];
  const sinGrupo = new Set<string>();

  const candidatos: Candidato[] = [];
  for (const d of aprobados) {
    const ficha = fichaDe.get(d.ejercicio);
    if (!ficha) continue;
    if (!ficha.movement_pattern) {
      // Sin patrón no hay día donde ponerlo. Se dice: si no, desaparece de la
      // biblioteca sin que nadie sepa por qué.
      sinPatron.push(d.ejercicio);
      continue;
    }
    const grupo = grupoDeMusculo(metodo, ficha.target_muscle);
    const { jerarquia, perfil, guiada } = clasificacionDe(ficha);
    const cadencia = esCadencia(ficha.default_cadence) ? ficha.default_cadence : null;

    candidatos.push({
      nombre: d.ejercicio,
      patron: ficha.movement_pattern,
      musculo: ficha.target_muscle,
      grupo,
      aislamiento: esAislamiento(ficha.movement_pattern),
      prioritario: d.prioritario,
      modificadores: d.modificadores,
      jerarquia,
      perfil,
      guiada,
      cadencia,
      axial: ficha.axial_load === true,
      rir0: ficha.rir0_eligible === true,
      // 5.5: las alternativas salen de la matriz de equivalencia y se congelan
      // al generar. Solo las que el motor aprobó para ESTE atleta: ofrecer una
      // excluida es mandarlo a un ejercicio que le está prohibido.
      sustitutos: sustitutosDe(relaciones, d.ejercicio)
        .filter((s) => nombresAprobados.has(s))
        .slice(0, 2),
    });
  }

  if (sinPatron.length > 0) {
    avisos.push(
      `Sin patrón de movimiento y por eso fuera del plan: ${sinPatron.join(", ")}. ` +
        "Se clasifican en la biblioteca.",
    );
  }
  // --- La semana base --------------------------------------------------------

  const usados = new Set<string>();
  const semanaBase: Colocado[][] = [];

  for (const plantilla of reparto.plantilla) {
    const elegidos = elegirDelDia(
      plantilla,
      candidatos,
      usados,
      metodo.ejerciciosPorDia,
      resultado.ratioPatron,
      metodo.prescripcion,
    );
    if (elegidos.length === 0) {
      errores.push(
        `El día "${plantilla.titulo}" se queda sin un solo ejercicio aprobado. ` +
          "Con lo que el motor deja fuera, esta semana no se puede repartir así.",
      );
    }
    semanaBase.push(
      elegidos.map((c) => ({
        candidato: c,
        series: c.aislamiento
          ? metodo.seriesPorEjercicio.aislamiento
          : metodo.seriesPorEjercicio.compuesto,
      })),
    );
  }
  if (errores.length > 0) return sinPlan();

  // Primero los ejercicios que faltan y solo después las series: subir series a
  // un grupo que necesita otro ejercicio no llega nunca a su mínimo.
  // El modelo se decide aquí porque cambia cómo se cuentan las series: si trae
  // su propia tabla semanal (el lineal), las series salen de ella y no del
  // rango por grupo muscular.
  const periodizacion =
    opciones.periodizacion ??
    periodizacionPara(metodo, objetivo, atleta.experience_level, atleta.training_goal);
  const modelo = metodo.modelos[periodizacion] ?? null;
  // "No existe Semana 13" (6-dic): sus modelos son de 12 y acaban en descarga.
  if (modelo && opciones.semanas > modelo.semanas.length) {
    errores.push(
      `El modelo ${FICHA_PERIODIZACION[periodizacion].nombre} es de ${modelo.semanas.length} semanas ` +
        `con la descarga al final: no existe la semana ${modelo.semanas.length + 1}.`,
    );
    return sinPlan();
  }
  // Su volumen por perfil (v9): pecho a 4–8 en una mujer en hipertrofia.
  const delAtleta = { ...metodo, seriesSemanales: seriesSemanalesDelPerfil(metodo.prescripcion, metodo.seriesSemanales, atleta.sexo, objetivo) };
  completarVolumen(semanaBase, reparto.plantilla, candidatos, delAtleta, resultado);
  // Sus mínimos por músculo (v11): se añade un ejercicio, no se suben series.
  const ve = metodo.volumenEfectivo;
  const perfilVol = { sexo: atleta.sexo, nivel: atleta.experience_level ?? null, meta: atleta.training_goal ?? null, objetivo };
  if (ve) completarMusculos(semanaBase, reparto.plantilla, candidatos, metodo, ve, minimosDelPerfil(ve, perfilVol), avisos);
  if (modelo && opciones.semanas < modelo.semanas.length) {
    avisos.push(
      `El modelo ${FICHA_PERIODIZACION[periodizacion].nombre} es de ${modelo.semanas.length} semanas; ` +
        `con ${opciones.semanas} el mesociclo queda cortado antes de terminar.`,
    );
  }
  if (modelo) {
    avisos.push(
      `Modelo ${FICHA_PERIODIZACION[periodizacion].nombre}: las series de cada semana salen de su tabla ` +
        "de mesociclo, no del rango semanal por grupo muscular.",
    );
  } else {
    ajustarVolumen(semanaBase, delAtleta, resultado, avisos);
  }

  // El orden de la sesión, al final y no al elegir: `completarVolumen` añade
  // ejercicios por detrás, y un J1 añadido ahí quedaría después de los J3.
  semanaBase.forEach((delDia, i) => {
    semanaBase[i] = ordenarSesion(delDia, (c) => c.candidato);
  });

  const sinCompensar = semanaBase.flatMap((delDia, i) =>
    compensatoriosQueFaltan(delDia.map((c) => c.candidato)).map(
      (f) =>
        `"${f.j1}" (${reparto.plantilla[i].titulo}) no tiene un ${FICHA_JERARQUIA[f.falta.jerarquia].nombre.split(" ·")[0]} ` +
        `de ${f.falta.perfil} de ${f.musculo}`,
    ),
  );
  if (sinCompensar.length > 0) {
    avisos.push(
      `Perfil compensatorio: ${sinCompensar.join("; ")}. ` +
        "No hay ninguno encendido en la biblioteca o el día ya tiene el máximo de ejercicios.",
    );
  }

  // Su "nunca 0×J3" (19-nov): donde el día no tiene ningún J3 aprobado.
  const sinJ3 = diasSinJ3(semanaBase, reparto.plantilla, metodo.prescripcion);
  if (sinJ3) avisos.push(sinJ3);

  // El aviso se da sobre lo que ENTRA en el plan, no sobre todo lo aprobado:
  // avisar del core cuando ningún día lo entrena es ruido, y el ruido se lee
  // como "todo normal".
  for (const c of semanaBase.flat()) {
    if (!c.candidato.grupo && c.candidato.musculo) sinGrupo.add(c.candidato.musculo);
  }
  for (const m of [...sinGrupo].sort((a, b) => a.localeCompare(b, "es"))) {
    avisos.push(
      `"${m}" no está en su tabla de volumen semanal, así que esos ejercicios ` +
        "se prescriben sin tope de series declarado.",
    );
  }

  // --- De la semana base al mesociclo ---------------------------------------

  const parametros = metodo.parametros[objetivo];
  const rpeCarga = rpeConElMotor(
    { primeras: parametros.rpePrimeras, ultima: parametros.rpeUltima },
    resultado.rir,
  );
  if (!modelo && rpeCarga.ultima !== parametros.rpeUltima) {
    avisos.push(
      `El motor bajó la intensidad: RPE ${rpeCarga.primeras}/${rpeCarga.ultima} en vez de ` +
        `${parametros.rpePrimeras}/${parametros.rpeUltima}.`,
    );
  }

  const cierre = cierrePara(objetivo);
  const cadencia = opciones.cadenciaDescarga ?? metodo.descarga.cadaSemanas;
  const esDescarga = (n: number) => n > 0 && n % cadencia === 0;

  const notasDeSesion = [
    ...resultado.modificadoresGenerales,
    ...resultado.maniobrasProhibidas.map((m) => `Maniobra prohibida: ${m}.`),
  ];

  // Ondulante diario (v7, 16-nov): la pierna y el torso que se repiten en la
  // semana alternan sesión A y B. Con tabla (7-dic), las sesiones son del modelo.
  const { prescripcion } = metodo;
  const ondula = modelo ? !!modelo.sesiones : periodizacion === "ondulante";
  const sesiones = ondula && prescripcion.ondulanteDiario ? sesionesOndulantes(reparto.plantilla) : null;

  const semanas: SemanaPlan[] = [];
  const pasados = new Map<string, string>();
  for (let n = 1; n <= opciones.semanas; n++) {
    // Con tabla propia, la semana es su fila: incluida su descarga, que en el
    // lineal es la 6ª y no la 4ª del método general.
    const fila = modelo ? semanaDelModelo(modelo, n) : null;
    const conRpe = fila && (fila.rpePrimeras !== undefined || fila.rpeUltima !== undefined);
    const rpeFila = conRpe
      ? rpeConElMotor({ primeras: fila.rpePrimeras ?? fila.rpeUltima!, ultima: fila.rpeUltima ?? fila.rpePrimeras! }, resultado.rir)
      : fila ? rpeCarga : null;
    const repsFila = fila ? repsDeLaFila(fila, atleta.experience_level) : {};
    const repMin = repsFila.repMin ?? parametros.repMin;
    const repMax = repsFila.repMax ?? parametros.repMax;

    const supercompensa = esDescarga(n - 1) && metodo.descarga.supercompensacionDespues;
    const tipo: TipoSemana = (fila ? fila.descarga : esDescarga(n)) ? "descarga" : !fila && supercompensa ? "supercompensacion" : "carga";

    // La descarga de bloques es su propio bloque (9-nov): se dice una vez.
    const dondeVa = tipo === "descarga" ? " · descarga" : fila?.bloque ? ` · bloque ${fila.bloque}`
      : ` del mesociclo ${FICHA_PERIODIZACION[periodizacion].nombre}`;
    const notasSemana = fila
      ? [`Semana ${n}${dondeVa}: ${fila.series} series de ${repMin === repMax ? repMin : `${repMin}–${repMax}`} ` +
          `a RPE ${rpeFila!.ultima} (RIR ${rirDe(rpeFila!.ultima)}).`]
      : tipo === "descarga"
        ? [`Semana de descarga: −${metodo.descarga.reduccionVolumenPct} % de series y ` +
            `RPE ${metodo.descarga.rpePrimeras}–${metodo.descarga.rpeUltima}, con los mismos ejercicios.`]
        : tipo === "supercompensacion"
          ? ["Semana de supercompensación: se vuelve a la carga buscando superar los registros previos."]
          : [];

    // Las series de la semana —su tabla, escalada por el motor (regla 3)— y
    // recortadas a sus topes 22/16/10 antes de escribirse (v11).
    const pct = metodo.descarga.reduccionVolumenPct / 100;
    const deLaSemana = semanaBase.map((delDia) => delDia.map((c) => ({ candidato: c.candidato, series: fila
      ? Math.max(1, Math.round(fila.series * resultado.volumenFactor))
      : tipo === "descarga" ? Math.max(1, Math.round(c.series * (1 - pct))) : c.series })));
    if (ve && tipo !== "descarga") recortarSemana(deLaSemana.flat(), limitesDeLaSemana(ve, perfilVol, n), ve, metodo.seriesPorEjercicio.minimo, n, pasados);

    const explosiva = esExplosiva(prescripcion, fila?.bloque, objetivo);
    const dias: DiaPlan[] = semanaBase.map((delDia, i) => {
      const plantilla = reparto.plantilla[i];
      // Con tabla, la descarga también ondula: su S12 es 2 × 8–10 y 2 × 12–15.
      const letra = tipo === "descarga" && !fila ? null : (sesiones?.[i] ?? null);
      const delModelo = letra ? modelo?.sesiones?.[letra] : undefined;
      const base = letra ? sesionOndulante(prescripcion, letra, objetivo) : null;
      const sesion = base && delModelo ? { ...base, repMin: delModelo.repMin, repMax: delModelo.repMax } : base;
      const ejerciciosDia: EjercicioPlan[] = delDia.map((c, j) => {
        const { series } = deLaSemana[i][j];

        const dosis = prescribir({
          p: prescripcion,
          repMin,
          repMax,
          cadenciaObjetivo: parametros.cadencia,
          cadenciaPropia: c.candidato.cadencia,
          jerarquia: c.candidato.jerarquia,
          aislamiento: c.candidato.aislamiento,
          explosiva,
          sesion,
          rangoMotor: resultado.rangoRepeticiones,
        });
        const rpeSemana = rpeFila ?? (tipo === "descarga" ? { primeras: metodo.descarga.rpePrimeras, ultima: metodo.descarga.rpeUltima } : rpeCarga);
        // RIR 1 en multiarticulares (19-nov): techo por jerarquía, después del motor.
        const fallo = !!fila?.rir0J3 && c.candidato.jerarquia === 3 && !!c.candidato.rir0;
        const rpe = rpeConFallo(rpeConTecho(prescripcion, rpeSemana, c.candidato.jerarquia, fila?.techoRpe), fallo);
        const { calentamientoPrimero: primero, calentamientoAislamiento, calentamientoCompuesto } = metodo.seriesPorEjercicio;

        return {
          ejercicio: c.candidato.nombre,
          // 7-dic: una de aproximación en el primer ejercicio y ninguna después.
          seriesCalentamiento: primero !== undefined ? (j === 0 ? primero : 0)
            : c.candidato.aislamiento ? calentamientoAislamiento : calentamientoCompuesto,
          seriesEfectivas: series,
          repMin: dosis.repMin,
          repMax: dosis.repMax,
          rpePrimeras: rpe.primeras,
          rpeUltima: rpe.ultima,
          descansoSeg: c.candidato.aislamiento
            ? parametros.descansoMinSeg
            : parametros.descansoMaxSeg,
          ...(dosis.cadencia ? { cadencia: dosis.cadencia } : {}),
          sustitutos: c.candidato.sustitutos,
          ...(c.candidato.jerarquia !== null ? { jerarquia: c.candidato.jerarquia } : {}),
          notas:
            c.candidato.modificadores.length > 0
              ? c.candidato.modificadores.join(" · ")
              : undefined,
        };
      });

      const notas = [
        ...notasSemana,
        ...(sesion
          ? [`Sesión ${letra} (${delModelo?.nombre ?? (letra === "A" ? "pesada" : "estiramiento")}): ${sesion.repMin}–${sesion.repMax} repeticiones, cadencia ${sesion.cadencia} en lo multiarticular.`]
          : []),
        ...notasDeSesion,
      ];
      return {
        dia: i + 1,
        titulo: plantilla.titulo,
        preparacion: {
          minutos: metodo.fases.preparacion.minutos,
          bloques: metodo.fases.preparacion.bloques,
        },
        central: { ejercicios: ejerciciosDia },
        final: { cierre, minutos: metodo.fases.cierre[cierre].minutos },
        ...(notas.length > 0 ? { notas } : {}),
      };
    });

    semanas.push({ semana: n, tipo, ...(fila?.bloque ? { bloque: fila.bloque } : {}), dias });
  }
  if (pasados.size > 0) {
    avisos.push(`Por encima de su tope aun con ${metodo.seriesPorEjercicio.minimo} series por ejercicio: ${[...pasados.values()].join("; ")}.`);
  }

  const plan: Plan = {
    version: VERSION_PLAN,
    periodizacion,
    objetivo,
    diasPorSemana: opciones.diasPorSemana,
    semanas,
  };

  // Lo que sale de aquí tiene que poder guardarse. Si no valida es un defecto
  // nuestro, y es mejor verlo en el sitio que descubrirlo al pulsar "guardar".
  const problemas = validarPlan(plan);
  if (problemas.length > 0) {
    errores.push(...problemas);
    return sinPlan();
  }

  return { plan, avisos, errores };
}

/** Las decisiones del motor que este plan usó. Lo mira el editor (5.4). */
export function decisionesDelPlan(resultado: Resultado, plan: Plan): DecisionEjercicio[] {
  const enPlan = new Set(
    plan.semanas.flatMap((s) => s.dias.flatMap((d) => d.central.ejercicios.map((e) => e.ejercicio))),
  );
  return resultado.ejercicios.filter((d) => enPlan.has(d.ejercicio));
}
