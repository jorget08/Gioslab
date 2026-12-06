-- ===========================================================================
-- Fuera los tres lesivos y la jerarquía suya de los 8 sustitutos (4.1, 5-dic)
-- ===========================================================================
--
-- 1. "Desabilité… el press militar tras nuca, el buenos días y el jalón tras
--    nuca… hay que eliminarlos de la biblioteca." Se ARCHIVAN, no se borran:
--    los planes ya firmados que los nombran tienen que seguir abriendo (§3.5)
--    y el motor solo lee ejercicios activos, así que no se proponen más.
--    El jalón tras nuca no está en ninguna migración (lo creó él desde la
--    pantalla); por eso se busca por nombre y no por la lista exacta.
--
--    La regla `flexion-hombro-restringida` sigue EXCLUYENDO el press tras nuca.
--    Excluir lo archivado no hace nada, y si alguien lo desarchiva, la regla
--    sigue protegiendo al atleta. No se toca.
--
-- 2. Los 8 que tenían jerarquía "por analogía" (16-nov) ya tienen la suya:
--      J1  Low Bar, Safety Bar, Heels-Elevated (carga axial), RDL desde bloque
--      J2  Hack Libre, Prensa Inclinada, Press Inclinado 60°, Glute Bridge
--    Cambian dos: Hack Libre y Glute Bridge bajan de J1 a J2. El Hack Libre
--    tenía la cadencia de J1 (3010) por la misma analogía y pasa a la de J2
--    (3110). El Glute Bridge conserva 2011, la de los J2 en acortamiento de
--    su matriz (Hip Thrust en Máquina / Polea).

-- 1. Archivar ------------------------------------------------------------------

update public.exercise_library
   set is_active = false
 where is_active
   and (name ilike '%tras nuca%' or name ilike 'buenos d_as%');

-- 2. Jerarquía de los 8 -------------------------------------------------------

update public.exercise_library e
   set hierarchy_level = v.jerarquia,
       default_cadence = v.cadencia
  from (values
    ('Sentadilla Libre Trasera (Low Bar)', 1::smallint, '2010'),
    ('Sentadilla con Safety Bar',          1::smallint, '2010'),
    ('Sentadilla Heels-Elevated',          1::smallint, '2010'),
    ('Peso Muerto Rumano desde Bloque',    1::smallint, '3010'),
    ('Hack Libre',                         2::smallint, '3110'),
    ('Prensa Inclinada de Piernas',        2::smallint, '3110'),
    ('Press Inclinado a 60°',              2::smallint, '3110'),
    ('Glute Bridge con Barra / Disco',     2::smallint, '2011')
  ) as v(nombre, jerarquia, cadencia)
 where e.name = v.nombre;

-- 3. Comprobación ---------------------------------------------------------------

do $$
begin
  if exists (select 1 from public.exercise_library
              where is_active and (name ilike '%tras nuca%' or name ilike 'buenos d_as%')) then
    raise exception 'Quedó activo un ejercicio tras nuca o un buenos días.';
  end if;

  if (select count(*) from public.exercise_library
       where is_active
         and ((name in ('Hack Libre', 'Glute Bridge con Barra / Disco') and hierarchy_level = 2)
           or (name = 'Sentadilla Heels-Elevated' and hierarchy_level = 1 and axial_load))) <> 3 then
    raise exception 'Hack Libre y Glute Bridge debían quedar en J2 y el Heels-Elevated en J1 con carga axial.';
  end if;

  -- Ninguna regla puede proponer lo que se acaba de archivar.
  if exists (select 1 from public.rules r,
                    jsonb_array_elements_text(
                      coalesce(r.actions -> 'priorizar', '[]') || coalesce(r.actions -> 'sustituir_por', '[]')) as n
              where r.is_active
                and not exists (select 1 from public.exercise_library e where e.name = n and e.is_active)) then
    raise exception 'Una regla activa propone un ejercicio archivado.';
  end if;
end $$;
