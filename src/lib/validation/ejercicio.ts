import { z } from "zod";

import { CONDICIONES_SISTEMICAS, ZONAS_ANATOMICAS } from "@/domain/contraindicaciones";
import { PERFILES, type Jerarquia } from "@/domain/jerarquias";
import { COMPLEMENTARIOS, PATRONES } from "@/domain/patrones";

/**
 * Validación del formulario de ejercicio (tarea 4.1).
 *
 * Solo el nombre es obligatorio, y es deliberado: Giovanni va a cargar la
 * biblioteca en varias sesiones, y obligarle a completar los siete campos para
 * poder guardar uno haría que abandonara a la mitad. Lo que falta se ve después
 * en el listado, agrupado, que es donde se decide qué completar.
 *
 * El patrón es el único campo con catálogo cerrado. Los otros tres textos
 * —músculo, equipo, tipo biomecánico— siguen abiertos porque él no los ha
 * fijado; la interfaz sugiere lo ya escrito en vez de inventarles un enum.
 */
export const ejercicioSchema = z.object({
  nombre: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del ejercicio")
    .max(120, "Máximo 120 caracteres"),

  descripcion: z
    .string()
    .trim()
    .max(1000, "Máximo 1000 caracteres")
    .optional()
    .transform((v) => v || undefined),

  musculo: z.string().trim().max(80).optional().transform((v) => v || undefined),
  equipo: z.string().trim().max(80).optional().transform((v) => v || undefined),
  tipoBiomecanico: z.string().trim().max(80).optional().transform((v) => v || undefined),

  // Misma unión que en el esquema del atleta: un <select> sin elegir devuelve
  // "", y un enum a secas lo rechazaría justo en el caso normal de un campo
  // opcional. `z.preprocess` resolvería esto pero borra el tipo de entrada y
  // rompe el tipado de la llamada a la base.
  patron: z
    .union([z.enum(PATRONES), z.literal("")])
    .optional()
    .transform((v) => v || undefined),
  // Su matriz complementaria (9-nov): subcategoría dentro del patrón básico.
  complementario: z
    .union([z.enum(COMPLEMENTARIOS), z.literal("")])
    .optional()
    .transform((v) => v || undefined),

  // Las dos familias en la misma lista: para el motor son lo mismo al cruzar
  // ("¿tiene el atleta algo de esto?") y solo divergen después, al decidir si
  // excluye el ejercicio o le cambia la ejecución.
  contraindicaciones: z
    .array(z.enum([...ZONAS_ANATOMICAS, ...CONDICIONES_SISTEMICAS]))
    .default([]),

  // Jerarquía J1/J2/J3 (25-sep). Un <select> devuelve texto: se convierte
  // aquí para que a la base llegue el smallint que su CHECK espera.
  jerarquia: z
    .union([z.enum(["1", "2", "3"]), z.literal("")])
    .optional()
    .transform((v) => (v ? (Number(v) as Jerarquia) : undefined)),
  perfil: z
    .union([z.enum(PERFILES), z.literal("")])
    .optional()
    .transform((v) => v || undefined),
  guiada: z.boolean().default(false),
  // Su cadencia por defecto (16-nov). Se pasa a mayúsculas para que "30x0" valga.
  cadencia: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([0-9X]{4})?$/, "Cuatro cifras, como 3010 (X = explosiva)")
    .optional()
    .transform((v) => v || undefined),
  axial: z.boolean().default(false),
  rir0: z.boolean().default(false),

  activo: z.boolean().default(true),
});

export type EjercicioForm = z.input<typeof ejercicioSchema>;
export type EjercicioValidado = z.output<typeof ejercicioSchema>;
