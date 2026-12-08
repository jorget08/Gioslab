-- ===========================================================================
-- Método v10 — los modelos de 12 semanas y a quién le toca cada uno
-- (5.2, su "Especificación" del 6-dic, su "Resumen Ejecutivo de Cierre" del
-- 7-dic y sus audios del 7-dic)
-- ===========================================================================
--
-- 1. DOCE SEMANAS, DESCARGA EN LA 12, NO EXISTE LA 13 (6-dic, 1). Cinco tablas:
--    lineal, ondulante (DUP), bloques, ATR y lineal suave (mantenimiento), más
--    el ondulante de hipertrofia, que solo se elige a mano (7-dic, 2). Se
--    quitan la supercompensación y el acortar bloques: no caben en 12 + 0.
--
-- 2. QUIÉN LLEVA CUÁL (7-dic, 2 y su texto sobre Fuerza): manda el NIVEL.
--    Principiante → lineal, Intermedio → ondulante, Avanzado → bloques. Por
--    encima, la meta: Rendimiento Deportivo → ATR ("única y exclusivamente") y
--    Mantenimiento → su tabla en cualquier nivel. Fuerza no cambia el modelo.
--    Esto revierte el "manda el objetivo, no el nivel" del 2-sep.
--
-- 3. SERIES (audios del 7-dic): "una serie de calentamiento… y luego se va con
--    tres series efectivas… en el primer ejercicio. De ahí para allá todas son
--    tres series efectivas." Por eso un "3–4" del ondulante, los bloques y el
--    ATR se carga como 3: el cuarto es la aproximación, que va en el primer
--    ejercicio del día (`calentamiento_primer_ejercicio`). El lineal va "así
--    como está en la tabla". El entrenador ajusta las aproximaciones a su gusto.
--
-- 4. RPE: un rango en la semana ("RPE 7–7.5") es primeras → última, como
--    desde el 22-sep. El ATR de realización sube el techo de J1/J2 a 9,5.
--
-- DERIVADO (no lo dijo con esas palabras; en docs/PREGUNTAS-GIOVANNI.md):
--   · El ondulante de hipertrofia no trae tabla semanal: lleva la del DUP con
--     sus sesiones de 6–8 / 10–12.
--   · El ATR "2–3 × 1–2" de la S11 se carga como 2 series (regla del punto 3).
--   · Lineal suave S6: dijo "RPE 7 (S5) → RPE 8 (S7–S8)"; la S6 va a 7,5.
--   · Mantenimiento no tiene descansos: el entrenador sigue eligiendo un
--     objetivo, que pone descansos y cadencia; la tabla pone el resto.

alter table public.workout_plans
  drop constraint if exists workout_plans_periodizacion_conocida;

alter table public.workout_plans
  add constraint workout_plans_periodizacion_conocida
  check (periodization_type is null
         or periodization_type in ('lineal', 'ondulante', 'ondulante_hipertrofia', 'bloques', 'atr', 'lineal_suave'));

comment on column public.workout_plans.periodization_type is
  'lineal | ondulante | ondulante_hipertrofia | bloques | atr | lineal_suave (7-dic).';

update public.training_methods
   set is_active = false
 where is_active;

-- `modelos`, `descarga` y `series_por_ejercicio` van ENTEROS: `||` mezcla por
-- arriba y sin recursión.
insert into public.training_methods (version, source, is_active, method_data)
select
  10,
  'Método v9 + modelos de 12 semanas, modelo por nivel y 3 series efectivas (6 y 7-dic)',
  true,
  method_data || $json$
{
 "periodizacion_por_nivel": {
  "Principiante": "lineal",
  "Intermedio": "ondulante",
  "Avanzado": "bloques"
 },
 "periodizacion_por_meta": {
  "Rendimiento Deportivo": "atr",
  "Mantenimiento": "lineal_suave"
 },
 "series_por_ejercicio": {
  "minimo": 2,
  "maximo": 5,
  "compuesto": 3,
  "aislamiento": 3,
  "calentamiento_compuesto": 0,
  "calentamiento_aislamiento": 0,
  "calentamiento_primer_ejercicio": 1
 },
 "descarga": {
  "cada_semanas": 4,
  "cada_semanas_alternativa": 6,
  "reduccion_volumen_pct": 45,
  "rpe_primeras": 5,
  "rpe_ultima": 6,
  "supercompensacion_despues": false
 },
 "modelos": {
  "lineal": {
   "semanas": [
    {"series": 3, "rep_min": 12, "rep_max": 12, "rpe_primeras": 7, "rpe_ultima": 7.5},
    {"series": 3, "rep_min": 12, "rep_max": 12, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 4, "rep_min": 10, "rep_max": 12, "rpe": 8},
    {"series": 4, "rep_min": 10, "rep_max": 10, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 3, "rep_min": 8, "rep_max": 10, "rpe": 8},
    {"series": 4, "rep_min": 8, "rep_max": 10, "rpe": 8.5},
    {"series": 4, "rep_min": 8, "rep_max": 8, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 4, "rep_min": 6, "rep_max": 8, "rpe": 9},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rep_min": 6, "rep_max": 6, "rpe": 9},
    {"series": 3, "rep_min": 6, "rep_max": 6, "rpe": 9, "rir0_j3": true},
    {"series": 2, "rep_min": 8, "rep_max": 10, "rpe_primeras": 6, "rpe_ultima": 6.5, "descarga": true}
   ]
  },
  "ondulante": {
   "sesiones": {
    "A": {"nombre": "mecánica", "rep_min": 8, "rep_max": 10},
    "B": {"nombre": "metabólica", "rep_min": 12, "rep_max": 15}
   },
   "semanas": [
    {"series": 3, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 4, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 4, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 3, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 3, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 4, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 4, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 2, "rpe": 6, "descarga": true}
   ]
  },
  "ondulante_hipertrofia": {
   "sesiones": {
    "A": {"nombre": "pesada", "rep_min": 6, "rep_max": 8},
    "B": {"nombre": "estiramiento", "rep_min": 10, "rep_max": 12}
   },
   "semanas": [
    {"series": 3, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 4, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 4, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 3, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 3, "rpe_primeras": 8, "rpe_ultima": 8.5},
    {"series": 4, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 4, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 3, "rpe_primeras": 8.5, "rpe_ultima": 9},
    {"series": 2, "rpe": 6, "descarga": true}
   ]
  },
  "bloques": {
   "semanas": [
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7.5, "rpe_ultima": 8.5, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7.5, "rpe_ultima": 8.5, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7.5, "rpe_ultima": 8.5, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7.5, "rpe_ultima": 8.5, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 8, "rpe_ultima": 9, "bloque": "Transmutación"},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 8, "rpe_ultima": 9, "bloque": "Transmutación"},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 8, "rpe_ultima": 9, "bloque": "Transmutación"},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 8, "rpe_ultima": 9, "bloque": "Transmutación"},
    {"series": 3, "rep_min": 5, "rep_max": 6, "rpe_primeras": 8.5, "rpe_ultima": 9, "bloque": "Intensificación"},
    {"series": 3, "rep_min": 5, "rep_max": 6, "rpe_primeras": 8.5, "rpe_ultima": 9, "bloque": "Intensificación"},
    {"series": 3, "rep_min": 5, "rep_max": 6, "rpe_primeras": 8.5, "rpe_ultima": 9, "bloque": "Intensificación"},
    {"series": 2, "rep_min": 8, "rep_max": 10, "rpe_primeras": 6, "rpe_ultima": 6.5, "bloque": "Descarga", "descarga": true}
   ]
  },
  "atr": {
   "semanas": [
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 7.5, "rpe_ultima": 8, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 6, "rep_max": 8, "rpe_primeras": 7.5, "rpe_ultima": 8, "bloque": "Acumulación"},
    {"series": 4, "rep_min": 6, "rep_max": 6, "rpe": 8, "bloque": "Acumulación"},
    {"series": 4, "rep_min": 6, "rep_max": 6, "rpe": 8, "bloque": "Acumulación"},
    {"series": 3, "rep_min": 4, "rep_max": 5, "rpe_primeras": 8, "rpe_ultima": 8.5, "bloque": "Transformación"},
    {"series": 3, "rep_min": 4, "rep_max": 5, "rpe_primeras": 8, "rpe_ultima": 8.5, "bloque": "Transformación"},
    {"series": 4, "rep_min": 3, "rep_max": 4, "rpe": 9, "bloque": "Transformación"},
    {"series": 4, "rep_min": 3, "rep_max": 4, "rpe": 9, "bloque": "Transformación"},
    {"series": 3, "rep_min": 2, "rep_max": 3, "rpe_primeras": 9, "rpe_ultima": 9.5, "techo_rpe": 9.5, "bloque": "Realización"},
    {"series": 3, "rep_min": 2, "rep_max": 3, "rpe_primeras": 9, "rpe_ultima": 9.5, "techo_rpe": 9.5, "bloque": "Realización"},
    {"series": 2, "rep_min": 2, "rep_max": 3, "rpe": 9.5, "techo_rpe": 9.5, "bloque": "Realización",
     "por_nivel": {"Avanzado": {"rep_min": 1, "rep_max": 2}}},
    {"series": 2, "rep_min": 4, "rep_max": 5, "rpe": 6, "bloque": "Descarga", "descarga": true}
   ]
  },
  "lineal_suave": {
   "semanas": [
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7, "rpe_ultima": 7.5},
    {"series": 3, "rep_min": 10, "rep_max": 12, "rpe_primeras": 7, "rpe_ultima": 7.5},
    {"series": 3, "rep_min": 10, "rep_max": 10, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rep_min": 10, "rep_max": 10, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rep_min": 8, "rep_max": 10, "rpe": 7},
    {"series": 3, "rep_min": 8, "rep_max": 10, "rpe": 7.5},
    {"series": 3, "rep_min": 8, "rep_max": 10, "rpe": 8},
    {"series": 3, "rep_min": 8, "rep_max": 10, "rpe": 8},
    {"series": 3, "rep_min": 10, "rep_max": 10, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rep_min": 10, "rep_max": 10, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 3, "rep_min": 10, "rep_max": 10, "rpe_primeras": 7.5, "rpe_ultima": 8},
    {"series": 2, "rep_min": 10, "rep_max": 10, "rpe": 6, "descarga": true}
   ]
  }
 }
}
$json$::jsonb
from public.training_methods
where version = 9;

-- Comprobación -----------------------------------------------------------------

do $$
declare
  m jsonb;
begin
  select method_data into m from public.training_methods where is_active and version = 10;
  if m is null then
    raise exception 'El método v10 debía quedar activo.';
  end if;

  if (select count(*) from jsonb_each(m -> 'modelos') x(k, v)
       where jsonb_array_length(v -> 'semanas') = 12
         and (v -> 'semanas' -> 11 ->> 'descarga')::boolean) <> 6 then
    raise exception 'Los seis modelos debían tener 12 semanas con la descarga en la 12.';
  end if;

  if m #>> '{periodizacion_por_nivel,Intermedio}' <> 'ondulante'
     or m #>> '{periodizacion_por_meta,Mantenimiento}' <> 'lineal_suave'
     or (m #>> '{descarga,supercompensacion_despues}')::boolean
     or jsonb_array_length(m -> 'repartos') <> 5 then
    raise exception 'El método v10 no quedó como se esperaba.';
  end if;
end $$;
