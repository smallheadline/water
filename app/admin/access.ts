import "server-only";
import { redirect } from "next/navigation";
import { fieldSession } from "../../lib/session";
export async function administrator() {
  const user = await fieldSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/volunteer");
  return user;
}
