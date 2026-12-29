import { Brand } from "../ui";
import { PrivateGuard } from "../private-guard";
import { SessionButton } from "../feedback";
import { logout } from "../login/actions";
import "./admin.css";
export const metadata = {
  title: "Administration | ARWater",
  robots: { index: false, follow: false },
  referrer: "strict-origin",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-shell">
      <PrivateGuard />
      <header>
        <a className="admin-brand" href="/admin">
          <Brand subtitle="Administration · Fort Smith" />
        </a>
        <nav>
          <a href="/">Public map</a>
          <a href="/admin/applications">Applications</a>
          <a href="/admin/service">Service hours</a>
          <a href="/admin/program">Competitions</a>
          <a href="/admin/engagement">Reports & points</a>
          <a href="/volunteer/profile">Profile</a>
          <a href="/volunteer">Volunteer portal</a>
          <form action={logout}>
            <SessionButton className="about">Sign out</SessionButton>
          </form>
        </nav>
      </header>
      <div role="main" className="admin-body">
        {children}
      </div>
    </div>
  );
}
