-- ===========================================================================
-- Método v11 — volumen efectivo (0,5), topes 22/16/10 y mínimos por perfil
-- (5.2, su "Especificación" del 6-dic, puntos 3, 4, 6 y 8, y su "Resumen" del
-- 7-dic, punto 5)
-- ===========================================================================
--
-- 1. FACTOR 0,5 (6-dic, 3). Un J1/J2 suma 1 a su músculo y 0,5 a los
--    sinergistas de su patrón; un J3, 1 solo a su músculo. Sus sinergistas:
--    empuje horizontal → tríceps y deltoides; vertical → tríceps; tracciones →
--    bíceps y deltoides; rodilla → glúteo; cadera → glúteo. La biblioteca no
--    separa deltoides anterior y posterior: los dos son "Deltoides".
--
-- 2. TOPES (6-dic, 4; 7-dic, 5). 22 en S1–S4, 16 en S5–S8, 10 en S9–S11, en
--    series efectivas por músculo grande; la S12 es la descarga. × 0,70,
--    redondeado, si es Principiante, Pérdida de grasa o Mantenimiento.
--    Lo que se pase se recorta J3 → J2 → J1, sin bajar de 2 series.
--
-- 3. MÍNIMOS Y MÁXIMOS POR PERFIL (6-dic, 6 y 8). Mujer: cuádriceps 8–16,
--    isquiosurales 6–14, glúteo 10–18; pecho 4–8 en hipertrofia (ya estaba
--    para el modelo sin tabla, v9; ahora vale también con tabla).
--    Mantenimiento: 8–12 por músculo grande. Al mínimo se llega añadiendo un
--    ejercicio, no subiendo series.
--
-- DERIVADO (preguntado el 8-dic, docs/PREGUNTAS-GIOVANNI.md):
--   · "Músculo grande" = pectoral, dorsal, cuádriceps, isquiosurales y glúteo.
--     El deltoides no: con el 0,5 de presses y remos llega a 15–21 efectivas
--     con 6 directas, y su tope recortaría todo el torso.
--   · Un hip thrust (cadera, músculo glúteo) no le suma 0,5 a isquiosurales.
--   · De sus rangos: el mínimo bajo (8, 6, 10) y el máximo alto (16, 14); el
--     glúteo a 18, porque 22 es "si es prioridad" y no hay cómo marcarla.
--   · Mantenimiento en S9–S11: 10 × 0,70 = 7, por debajo de su 8–12. Manda el
--     tope ("dentro del tope general").

update public.training_methods
   set is_active = false
 where is_active;

insert into public.training_methods (version, source, is_active, method_data)
select
  11,
  'Método v10 + factor 0,5, topes 22/16/10 con recorte 0,70 y mínimos por perfil (6 y 7-dic)',
  true,
  method_data || $json$
{
 "volumen_efectivo": {
  "sinergistas_por_patron": {
   "horizontal_push": ["Tríceps", "Deltoides"],
   "vertical_push": ["Tríceps"],
   "horizontal_pull": ["Bíceps", "Deltoides"],
   "vertical_pull": ["Bíceps", "Deltoides"],
   "squat_dominante_rodilla": ["Glúteo"],
   "hip_hinge_dominante_cadera": ["Glúteo"]
  },
  "musculos_grandes": ["Pectoral", "Dorsal", "Cuádriceps", "Isquiosurales", "Glúteo"],
  "topes_por_semana": [22, 22, 22, 22, 16, 16, 16, 16, 10, 10, 10, null],
  "recorte": {
   "factor": 0.7,
   "niveles": ["Principiante"],
   "objetivos": ["perdida_grasa"],
   "metas": ["Mantenimiento"]
  },
  "por_perfil": [
   {"sexo": "femenino", "musculos": {
     "Cuádriceps": {"min": 8, "max": 16},
     "Isquiosurales": {"min": 6, "max": 14},
     "Glúteo": {"min": 10, "max": 18}}},
   {"sexo": "femenino", "objetivos": ["hipertrofia"], "musculos": {
     "Pectoral": {"min": 4, "max": 8}}},
   {"metas": ["Mantenimiento"], "musculos": {
     "Pectoral": {"min": 8, "max": 12},
     "Dorsal": {"min": 8, "max": 12},
     "Cuádriceps": {"min": 8, "max": 12},
     "Isquiosurales": {"min": 8, "max": 12},
     "Glúteo": {"min": 8, "max": 12}}}
  ]
 }
}
$json$::jsonb
from public.training_methods
where version = 10;

do $$
declare
  m jsonb;
begin
  select method_data into m from public.training_methods where is_active and version = 11;
  if m is null
     or jsonb_array_length(m #> '{volumen_efectivo,topes_por_semana}') <> 12
     or (m #>> '{volumen_efectivo,recorte,factor}')::numeric <> 0.7
     or jsonb_array_length(m -> 'repartos') <> 5
     or jsonb_array_length(m #> '{modelos,lineal,semanas}') <> 12 then
    raise exception 'El método v11 no quedó como se esperaba.';
  end if;
end $$;
