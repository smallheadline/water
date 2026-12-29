import { Brand } from "../ui";
import { PrivateGuard } from "../private-guard";
import { SessionButton } from "../feedback";
import { logout } from "../login/actions";
import "./admin.css";
export const metadata = {
  title: "Administration | Fort Smith Water Access",
  robots: { index: false, follow: false },
  referrer: "strict-origin",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-shell">
      <PrivateGuard />
      <header>
        <a className="admin-brand" href="/admin">
          <Brand subtitle="FSSP | Administration" />
        </a>
        <nav>
          <a href="/">Public map</a>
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
