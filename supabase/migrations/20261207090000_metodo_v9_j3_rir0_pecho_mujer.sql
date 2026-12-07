-- ===========================================================================
-- Método v9 — J3 en todos los días, RIR 0 en J3 seguros y pecho 4–8 en mujer
-- (5.2, su "Especificación de lógica de programación" del 6-dic)
-- ===========================================================================
--
-- Lo que de ese documento no depende de las 12 semanas ni del factor 0.5:
--
-- 1. RIR 0 EN J3 (su punto 7). "Únicamente a ejercicios J3 monoarticulares de
--    bajo riesgo articular… extensiones de cuádriceps en máquina, curl femoral
--    (tumbado/sentado), elevaciones laterales (mancuerna/polea), curl de
--    bíceps, extensiones de tríceps en polea, elevación de talones (gemelos) y
--    patada / abducciones controladas." Es una marca en la ficha, editable
--    desde la biblioteca. Qué SEMANA lo lleva lo dice la fila de su modelo
--    (`rir0_j3`), que llega con las 12 semanas: hasta entonces no se aplica.
--    Quedan FUERA hasta que él lo confirme: Extensión Overhead en Polea,
--    Patada de Tríceps en Polea, Patada de Glúteo en Multipower y los curl
--    femorales con mancuerna y de pie.
--
-- 2. TRACCIÓN DE 5 DÍAS (su punto 5). "Tras los jalones y remos, añadir 1
--    ejercicio J3 de 2–3 series al cierre (ej. curl de bíceps o face pull)."
--    El día gana el patrón de aislamiento; las series de aislamiento ya son 3.
--    El Full Body de 3 días no cambia de datos: un J2 cede su sitio al J3
--    (`elegirDelDia`), sin pasar de 6 ejercicios.
--
-- 3. PECHO EN MUJER (su punto 6). "Pecho a 4–8 series semanales: aplica por
--    defecto en toda mujer con objetivo de Hipertrofia o
--    Recomposición/Estética." Recomposición ya va por hipertrofia.

-- 1. RIR 0 ---------------------------------------------------------------------

alter table public.exercise_library
  add column if not exists rir0_eligible boolean not null default false;

comment on column public.exercise_library.rir0_eligible is
  'J3 monoarticular de bajo riesgo: su última serie puede ir a RIR 0 en las semanas que el modelo lo indique (6-dic).';

update public.exercise_library
   set rir0_eligible = true
 where name in (
   'Extensión de Rodilla en Máquina',
   'Extensión de Rodilla Unilateral en Máquina',
   'Extensión de Rodilla con Leva Variable (Nautilus/Panatta)',
   'Curl Femoral Tumbado en Máquina',
   'Curl Femoral Sentado en Máquina',
   'Elevaciones Laterales con Mancuernas',
   'Elevaciones Laterales en Polea (Detrás del Cuerpo)',
   'Elevaciones Laterales Inclinado en Banco',
   'Elevaciones Laterales en Máquina',
   'Curl Araña / Spider Curl en Banco Inclinado',
   'Curl Concentrado con Mancuerna',
   'Curl de Bíceps en Polea Baja con Barra / Cuerda',
   'Curl Martillo con Mancuernas / Polea',
   'Curl Predicador / Banco Scott con Barra EZ',
   'Extensión de Tríceps en Polea Alta con Barra Recta/V',
   'Extensión de Tríceps en Polea Alta con Cuerda',
   'Extensión de Tríceps Unilateral en Polea (Catéter)',
   'Elevación de Talones Sentado en Máquina',
   'Elevación de Talones Unilateral con Mancuerna',
   'Abducción de Cadera en Máquina',
   'Abducción en Polea De Pie / Inclinado',
   'Patada de Glúteo en Polea'
 );

-- 2 y 3. Método v9 ------------------------------------------------------------
--
-- `||` mezcla por arriba y sin recursión: `repartos` se reescribe entero, con
-- el mismo contenido salvo el día de tracción del reparto general de 5 días.

update public.training_methods
   set is_active = false
 where is_active;

insert into public.training_methods (version, source, is_active, method_data)
select
  9,
  'Método v8 + J3 al cierre del día de tracción, RIR 0 en J3 seguros y pecho 4-8 en mujer (6-dic)',
  true,
  method_data
  || jsonb_build_object('repartos', (
       select jsonb_agg(
                case when r ->> 'dias' = '5' and r -> 'sexo' = 'null'::jsonb
                  then jsonb_set(r, '{plantilla}', (
                         select jsonb_agg(
                                  case when d ->> 'titulo' = 'Tracción (Pull)'
                                    then jsonb_set(d, '{patrones}', (d -> 'patrones') || '["isolation_accessory"]'::jsonb)
                                    else d end
                                  order by o)
                           from jsonb_array_elements(r -> 'plantilla') with ordinality as x(d, o)))
                  else r end
                order by i)
         from jsonb_array_elements(method_data -> 'repartos') with ordinality as y(r, i)))
  || $json$
{
 "series_semanales_por_perfil": [
  {"sexo": "femenino", "objetivos": ["hipertrofia"], "series": {"Pecho": {"min": 4, "max": 8}}}
 ]
}
$json$::jsonb
from public.training_methods
where version = 8;

-- Comprobación -----------------------------------------------------------------

do $$
begin
  if (select count(*) from public.exercise_library where rir0_eligible) <> 22 then
    raise exception 'Debían quedar 22 J3 elegibles para RIR 0 (¿cambió algún nombre?).';
  end if;

  if exists (select 1 from public.exercise_library where rir0_eligible and hierarchy_level is distinct from 3) then
    raise exception 'Solo un J3 puede ser elegible para RIR 0.';
  end if;

  if (select count(*) from public.training_methods m,
                 jsonb_array_elements(m.method_data -> 'repartos') r,
                 jsonb_array_elements(r -> 'plantilla') d
       where m.is_active and m.version = 9
         and d ->> 'titulo' = 'Tracción (Pull)'
         and d -> 'patrones' ? 'isolation_accessory') <> 1 then
    raise exception 'El día de tracción de 5 días debía ganar el patrón de aislamiento.';
  end if;

  if (select count(*) from public.training_methods
       where is_active and version = 9
         and jsonb_array_length(method_data -> 'repartos') = 5
         and method_data #>> '{techo_neural,j3_minimo}' = '1'
         and method_data #>> '{series_semanales_por_perfil,0,series,Pecho,max}' = '8') <> 1 then
    raise exception 'El método v9 debía quedar activo con sus 5 repartos y el pecho de mujer.';
  end if;
end $$;
