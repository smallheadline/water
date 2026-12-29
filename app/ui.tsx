import { Droplet, Waves } from "lucide-react";

export function Brand({ subtitle = "Fort Smith, Arkansas" }) {
  return (
    <div className="brand">
      <span className="logo" aria-hidden="true">
        <Droplet size={31} fill="white" />
        <Waves size={17} />
      </span>
      <div>
        <strong>
          <span>AR</span>Water
        </strong>
        <small>{subtitle}</small>
      </div>
    </div>
  );
}

export function LoadingWater({
  children,
  inline = false,
}: {
  children: React.ReactNode;
  inline?: boolean;
}) {
  return (
    <span
      className="water-loading"
      role={inline ? undefined : "status"}
      aria-live="polite"
    >
      <Droplet aria-hidden="true" fill="currentColor" size={20} />
      {children}
    </span>
  );
}

export function Skeleton() {
  return (
    <div aria-hidden="true" className="skeleton">
      <span />
      <span />
      <span />
    </div>
  );
}
