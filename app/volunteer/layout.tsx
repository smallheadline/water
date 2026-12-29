import { PrivateGuard } from "../private-guard";
export const metadata = { robots: { index: false, follow: false } };
export default function VolunteerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PrivateGuard />
      {children}
    </>
  );
}
