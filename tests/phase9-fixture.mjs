import { readFile, readdir } from "node:fs/promises";
export async function applyPhase(db, until = 13) {
  const dir = "supabase/migrations/";
  for (const file of (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .slice(7, until))
    await db.exec(await readFile(dir + file, "utf8"));
}
export const firstInsert = `insert into public.submissions(id,kind,name,address,latitude,longitude,measured_latitude,measured_longitude,
 measured_at,measured_accuracy_m,gps_accuracy_m,photo_paths,access_instructions,operating_hours,accessibility,
 operational_status,potable_water_confirmed,free_without_purchase,business_participation_confirmed)
 values (gen_random_uuid(),'business','TEST ONLY','TEST ONLY',0,0,0,0,now(),3,3,'{}','test','unknown','unknown','working',true,true,true) returning id`;
