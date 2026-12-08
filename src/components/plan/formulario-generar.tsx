"use client";

import { Sparkles } from "lucide-react";

import { Bloque } from "@/components/shared/paso-wizard";
import { Button } from "@/components/ui/button";
import { diasDisponibles, objetivoDeMeta, periodizacionPara, type Metodo } from "@/domain/metodo";
import { type Modelo } from "@/domain/modelos";
import {
  FICHA_OBJETIVO,
  FICHA_PERIODIZACION,
  PERIODIZACIONES,
  type Objetivo,
  type Periodizacion,
} from "@/domain/plan";

interface AtletaFormulario {
  training_goal: string | null;
  experience_level: string | null;
}

/**
 * El modelo que le tocará al generar, con su tabla si la tiene. La misma
 * cuenta que hace el generador, para que el formulario no prometa otra cosa.
 */
export function modeloDelAtleta(
  metodo: Metodo,
  atleta: AtletaFormulario,
  objetivo: Objetivo | "",
): (Modelo & { periodizacion: Periodizacion }) | null {
  const o = objetivo || objetivoDeMeta(metodo, atleta.training_goal);
  if (!o) return null;
  const periodizacion = periodizacionPara(metodo, o, atleta.experience_level, atleta.training_goal);
  const modelo = metodo.modelos[periodizacion];
  return modelo ? { ...modelo, periodizacion } : null;
}

/**
 * Las decisiones antes de generar (tarea 5.4).
 *
 * Días por semana, cuántas semanas, con qué objetivo y con qué modelo. El
 * resto —series, repeticiones, RPE, descanso, cuándo cae la descarga— sale del
 * método de Giovanni y no se pregunta.
 *
 * Objetivo y modelo van vacíos como "según su meta" / "el que le toca": el
 * objetivo solo hay que tocarlo cuando él no ha dicho cómo se programa esa meta
 * (hoy, "Mantenimiento", que pone los descansos), y el modelo solo si el
 * entrenador quiere otro — el ondulante de hipertrofia solo sale así (7-dic).
 */
export function FormularioGenerar({
  metodo,
  atleta,
  hayPlan,
  dias,
  semanas,
  objetivo,
  periodizacion: manual,
  trabajando,
  onDias,
  onSemanas,
  onObjetivo,
  onPeriodizacion,
  onGenerar,
}: {
  metodo: Metodo;
  atleta: AtletaFormulario;
  hayPlan: boolean;
  dias: number;
  semanas: number;
  objetivo: Objetivo | "";
  periodizacion: Periodizacion | "";
  trabajando: boolean;
  onDias: (v: number) => void;
  onSemanas: (v: number) => void;
  onObjetivo: (v: Objetivo | "") => void;
  onPeriodizacion: (v: Periodizacion | "") => void;
  onGenerar: () => void;
}) {
  const objetivoEfectivo = objetivo || objetivoDeMeta(metodo, atleta.training_goal);
  const automatica = objetivoEfectivo
    ? periodizacionPara(metodo, objetivoEfectivo, atleta.experience_level, atleta.training_goal)
    : null;
  const periodizacion = manual || automatica;
  const modelo = periodizacion ? metodo.modelos[periodizacion] : undefined;
  const descargas = (modelo?.semanas ?? []).flatMap((s, i) => (s.descarga ? [`${i + 1}ª`] : []));

  // Cambiar de modelo cambia la duración: se propone la de su tabla.
  const elegirModelo = (v: Periodizacion | "") => {
    onPeriodizacion(v);
    const elegido = v || automatica;
    const largo = elegido ? metodo.modelos[elegido]?.semanas.length : undefined;
    if (largo) onSemanas(largo);
  };

  return (
    <Bloque rotulo={hayPlan ? "Volver a generar" : "Generar la rutina"}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Días por semana</span>
          <select
            value={dias}
            onChange={(e) => onDias(Number(e.target.value))}
            className="min-h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base"
          >
            {/* Solo los que él repartió. Ofrecer 6 días sería ofrecer algo que
                el generador no sabe armar. */}
            {diasDisponibles(metodo).map((d) => (
              <option key={d} value={d}>
                {d} días
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Semanas</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={modelo?.semanas.length ?? 52}
            value={semanas}
            onChange={(e) => onSemanas(Number(e.target.value))}
            className="min-h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base tabular-nums"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Objetivo</span>
          <select
            value={objetivo}
            onChange={(e) => onObjetivo(e.target.value as Objetivo | "")}
            className="min-h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base"
          >
            <option value="">Según su meta</option>
            {(Object.keys(FICHA_OBJETIVO) as Objetivo[]).map((o) => (
              <option key={o} value={o}>
                {FICHA_OBJETIVO[o]}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Modelo</span>
          <select
            value={manual}
            onChange={(e) => elegirModelo(e.target.value as Periodizacion | "")}
            className="min-h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base"
          >
            <option value="">
              {automatica ? `El que le toca (${FICHA_PERIODIZACION[automatica].nombre})` : "El que le toca"}
            </option>
            {PERIODIZACIONES.map((p) => (
              <option key={p} value={p}>
                {FICHA_PERIODIZACION[p].nombre}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Lo que va a pasar, con el modelo que le toca a ESTE atleta. Antes este
          texto hablaba siempre de la descarga del ondulante, también a un
          principiante o a un avanzado que no la llevan. */}
      {periodizacion && (
        <p className="text-xs text-muted-foreground">
          Modelo <strong>{FICHA_PERIODIZACION[periodizacion].nombre}</strong>
          {manual
            ? " elegido por ti"
            : atleta.training_goal && metodo.periodizacionPorMeta[atleta.training_goal]
            ? ` por su meta (${atleta.training_goal})`
            : atleta.experience_level && metodo.periodizacionPorNivel[atleta.experience_level]
              ? ` por ser ${atleta.experience_level.toLowerCase()}`
              : ""}
          .{" "}
          {modelo
            ? `Su mesociclo es de ${modelo.semanas.length} semanas con la progresión de Giovanni semana a semana` +
              (descargas.length > 0 ? ` y descarga en la ${descargas.join(" y ")}.` : ".") +
              (periodizacion === "atr" && metodo.periodizacionPorMeta[atleta.training_goal ?? ""] !== "atr"
                ? " Giovanni reserva el ATR para Rendimiento Deportivo."
                : "")
            : `La descarga cae en la ${metodo.descarga.cadaSemanas}ª semana y la siguiente es de ` +
              `supercompensación. Un mesociclo de ${metodo.descarga.cadaSemanas + 1} semanas trae las dos.`}
        </p>
      )}

      <Button type="button" className="min-h-11 w-full" disabled={trabajando} onClick={onGenerar}>
        <Sparkles className="size-4" aria-hidden="true" />
        {hayPlan ? "Generar de nuevo" : "Generar rutina"}
      </Button>

      {hayPlan && (
        <p className="text-xs text-muted-foreground">
          Generar de nuevo crea una rutina nueva y deja la anterior en el historial. Lo que hayas
          editado no se pierde: se queda en la de antes.
        </p>
      )}
    </Bloque>
  );
}
