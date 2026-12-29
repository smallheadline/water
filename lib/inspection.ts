import { z } from "zod";
const text = (n: number) => z.string().trim().min(1).max(n);
export const measurement = z.object({
  measured_latitude: z.number().min(-90).max(90),
  measured_longitude: z.number().min(-180).max(180),
  measured_accuracy_m: z.number().min(0.001).max(999999),
  measured_at: z.iso.datetime(),
});
export const inspection = measurement
  .extend({
    id: z.uuidv4(),
    reinspection_of: z.uuid().optional(),
    kind: z.enum(["business", "fountain"]),
    name: text(150),
    address: text(300),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    access_instructions: text(1500),
    operating_hours: text(500),
    accessibility: text(1000),
    operational_status: z.enum([
      "unknown",
      "working",
      "broken",
      "seasonal_unavailable",
    ]),
    potable_water_confirmed: z.boolean(),
    free_without_purchase: z.boolean(),
    business_participation_confirmed: z.boolean(),
    inspection_notes: z.string().trim().max(3000),
    photos: z.array(z.uuidv4()).max(3),
  })
  .strict()
  .refine((v) =>
    v.kind === "business"
      ? v.business_participation_confirmed
      : !v.business_participation_confirmed && v.photos.length > 0,
  );
export type Measurement = z.infer<typeof measurement>;
export type Pin = { latitude: number; longitude: number };
export const bucket = "field-evidence";
export const maxSource = 12 * 1024 * 1024;
export const maxPhoto = 5 * 1024 * 1024;
