-- ===========================================================================
-- Método v8 — techo neural, tope por perfil, RIR 1 en multiarticulares y el
-- ondulante en déficit (5.2, respuestas del 19-nov)
-- ===========================================================================
--
-- Sus respuestas a las 8 preguntas del motor. Lo que entra aquí:
--
-- 1. TECHO NEURAL. "Máximo 1×J1 en pierna y máximo 2×J1 en torso (empuje +
--    tracción), completando siempre con J2 y al menos 1–2×J3 (nunca 3×J1 ni
--    0×J3)." Pierna = sentadilla y bisagra; torso = empujes y tracciones. El
--    mínimo de J3 es 1: el "1–2" lo completa el relleno cuando hay sitio.
-- 2. PERFIL. "Máximo 2 ejercicios del mismo perfil de resistencia por sesión
--    (evitando 3 de acortamiento o 3 de estiramiento)."
-- 3. RIR 1 EN MULTIARTICULARES. "Aplica RIR 1 (RPE 9) como regla general en
--    J1 y J2." Es un techo: baja la última serie del objetivo fuerza (9,5) y la
--    S6 de la Realización del ATR (9,5) a 9 en J1 y J2. El RIR 0 "en la última
--    serie de J3 seleccionados" queda para cuando diga cuáles.
-- 4. ONDULANTE EN DÉFICIT. "8–10 (día A) y 12–15 (día B)" en pérdida de grasa.
--    Hipertrofia y recomposición (que va por hipertrofia) siguen en 6–8 / 10–12.
--
-- Confirmadas sin cambio: la concéntrica explosiva de la v7 ("déjalo tal
-- cual", ya no está por confirmar) y el J1 libre antes que el guiado.

update public.training_methods
   set is_active = false
 where is_active;

insert into public.training_methods (version, source, is_active, method_data)
select
  8,
  'Método v7 + techo neural (1×J1 pierna, 2×J1 torso, ≥1 J3), máximo 2 por perfil, RPE 9 en J1/J2 y ondulante 8-10/12-15 en déficit (19-nov)',
  true,
  method_data || $json$
{
 "techo_neural": {"pierna": 1, "torso": 2, "j3_minimo": 1},
 "maximo_por_perfil": 2,
 "rpe_maximo_por_jerarquia": {"1": 9, "2": 9},
 "ondulante_por_objetivo": {
  "perdida_grasa": {"A": {"rep_min": 8, "rep_max": 10}, "B": {"rep_min": 12, "rep_max": 15}}
 }
}
$json$::jsonb
from public.training_methods
where version = 7;

do $$
begin
  if (select count(*) from public.training_methods
       where is_active and version = 8
         and method_data #>> '{techo_neural,pierna}' = '1'
         and method_data #>> '{techo_neural,torso}' = '2'
         and method_data #>> '{maximo_por_perfil}' = '2'
         and method_data #>> '{rpe_maximo_por_jerarquia,1}' = '9'
         and method_data #>> '{ondulante_por_objetivo,perdida_grasa,B,rep_max}' = '15'
         and method_data #>> '{ondulante_diario,A,cadencia}' = '2010') <> 1 then
    raise exception 'El método v8 debía quedar activo con su techo neural y el ondulante en déficit.';
  end if;
end $$;
