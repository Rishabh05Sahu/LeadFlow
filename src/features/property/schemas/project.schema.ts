import { ProjectStatus } from "@prisma/client";
import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();

export const projectBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the project name.")
    .max(160, "Name must be at most 160 characters."),
  builder: optionalText(120),
  location: optionalText(200),
  city: optionalText(100),
  status: z.nativeEnum(ProjectStatus),
  launchDate: z.date().optional(),
  possessionDate: z.date().optional(),
  description: optionalText(5000),
});

export const createProjectSchema = projectBaseSchema;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = projectBaseSchema.extend({
  id: z.string().uuid(),
});
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const deleteProjectSchema = z.object({ id: z.string().uuid() });
