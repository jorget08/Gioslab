import { esAislamiento } from "@/domain/metodo";
import type { Plan, SemanaPlan } from "@/domain/plan";
import { limitesDeLaSemana, volumenPorMusculo } from "@/domain/volumen-efectivo";
import type { CargaMotor } from "@/lib/motor-atleta";

/**
 * Series directas y efectivas por músculo de la semana que se está viendo (v11).
 *
 * Él lo pidió así el 6-dic: "el motor debe reportar tanto series directas como
 * series efectivas (con factor 0.5)". Se calcula sobre el plan tal como está
 * —con lo que el entrenador haya editado—, no sobre el generado, porque lo que
 * importa es lo que va a hacer el atleta. Al lado, su rango de esa semana.
 */
export function VolumenSemana({ carga, plan, semana }: { carga: CargaMotor; plan: Plan; semana: SemanaPlan }) {
  const ve = carga.metodo?.volumenEfectivo;
  if (!ve || !carga.atleta) return null;

  const ficha = new Map(carga.ejercicios.map((e) => [e.name, e]));
  const ejercicios = semana.dias.flatMap((d) =>
    d.central.ejercicios.flatMap((e) => {
      const f = ficha.get(e.ejercicio);
      if (!f?.movement_pattern) return [];
      const candidato = {
        musculo: f.target_muscle,
        patron: f.movement_pattern,
        jerarquia: e.jerarquia ?? null,
        aislamiento: esAislamiento(f.movement_pattern),
      };
      return [{ candidato, series: e.seriesEfectivas }];
    }),
  );
  const volumen = [...volumenPorMusculo(ejercicios, ve).entries()].sort(([a], [b]) => a.localeCompare(b, "es"));
  const limites = limitesDeLaSemana(
    ve,
    { sexo: carga.atleta.sex, nivel: carga.atleta.experience_level, meta: carga.atleta.training_goal, objetivo: plan.objetivo },
    semana.semana,
  );
  const rango = (m: string) => {
    const l = limites[m];
    if (!l) return "—";
    if (l.min !== undefined && l.max !== undefined) return `${l.min}–${l.max}`;
    return l.max !== undefined ? `hasta ${l.max}` : `desde ${l.min}`;
  };
  const fuera = (m: string, efectivas: number) => {
    const l = limites[m];
    return !!l && ((l.max !== undefined && efectivas > l.max) || (l.min !== undefined && efectivas < l.min));
  };

  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="min-h-11 cursor-pointer select-none content-center font-medium">
        Volumen de la semana {semana.semana} por músculo
      </summary>
      <p className="mt-1 text-xs text-muted-foreground">
        Efectivas: un multiarticular suma 1 a su músculo y 0,5 a sus sinergistas; un aislamiento, 1
        solo a su músculo. El rango es el de esta semana para este atleta.
      </p>
      <table className="mt-2 w-full text-left text-xs tabular-nums">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-1 font-normal">Músculo</th>
            <th className="py-1 text-right font-normal">Directas</th>
            <th className="py-1 text-right font-normal">Efectivas</th>
            <th className="py-1 text-right font-normal">Rango</th>
          </tr>
        </thead>
        <tbody>
          {volumen.map(([m, x]) => (
            <tr key={m} className={fuera(m, x.efectivas) ? "text-[color:var(--gl-alerta)]" : undefined}>
              <td className="py-1">{m}</td>
              <td className="py-1 text-right">{x.directas}</td>
              <td className="py-1 text-right">{x.efectivas.toLocaleString("es")}</td>
              <td className="py-1 text-right">{rango(m)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
