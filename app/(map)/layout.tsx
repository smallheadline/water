import Finder from "../finder";
import { PublicLanguage } from "../language";
import { Website } from "../structured";

// Keep the map, selection and transient position mounted across language changes.
export default function MapLayout({ children }: { children: React.ReactNode }) {
  return (
    <PublicLanguage>
      <Website />
      <Finder />
      {children}
    </PublicLanguage>
  );
}
