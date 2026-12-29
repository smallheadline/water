import { ArrowLeft } from "lucide-react";
import { VolunteerTools } from "./volunteer/summary";
import { Brand } from "./ui";
import { SessionButton } from "./feedback";
import { redirect } from "next/navigation";
import { roleFor, sessionToken, type Role } from "../lib/session";
import { logout } from "./login/actions";

export function AccessCard({
  title,
  children,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="access" role="main">
      <section aria-labelledby="access-title">
        <Brand />
        <h1 id="access-title">{title}</h1>
        {children}
        <a href="/">
          <ArrowLeft size={17} />
          Public water map
        </a>
      </section>
    </div>
  );
}

export async function Portal({ required }: { required: Role }) {
  const role = await roleFor(await sessionToken());
  if (!role) redirect("/login");
  if (required === "admin" && role !== "admin") redirect("/volunteer");
  return (
    <AccessCard
      title={required === "admin" ? "Administrator portal" : "Volunteer portal"}
    >
      <p>
        Signed in as {role === "admin" ? "an administrator" : "a volunteer"}.
      </p>
      <VolunteerTools admin={role === "admin"} />
      <form action={logout}>
        <SessionButton>Sign out</SessionButton>
      </form>
    </AccessCard>
  );
}
