"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { LoadingWater } from "./ui";

export function SessionButton({
  children,
  className,
  signingIn = false,
}: {
  children: React.ReactNode;
  className?: string;
  signingIn?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? (
        <LoadingWater inline>
          {signingIn ? "Signing in…" : "Signing out…"}
        </LoadingWater>
      ) : (
        children
      )}
    </button>
  );
}

// Portal links perform full document navigations. Keep native navigation,
// including the ability to open a link in another tab.
export function NavigationFeedback() {
  const [loading, setLoading] = useState(false);
  const [es, spanish] = useState(false);
  useEffect(() => {
    const clear = () => setLoading(false);
    function follow(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element && event.target.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.origin !== location.origin ||
        link.hasAttribute("download") ||
        link.hash ||
        (link.target && link.target !== "_self")
      )
        return;
      spanish(document.documentElement.lang === "es");
      setLoading(true);
    }
    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape") clear();
    }
    window.addEventListener("click", follow);
    window.addEventListener("pageshow", clear);
    window.addEventListener("keydown", cancel);
    window.navigation?.addEventListener("navigateerror", clear);
    return () => {
      window.removeEventListener("click", follow);
      window.removeEventListener("pageshow", clear);
      window.removeEventListener("keydown", cancel);
      window.navigation?.removeEventListener("navigateerror", clear);
    };
  }, []);
  return loading ? (
    <div className="navigation-feedback">
      <LoadingWater>{es ? "Cargando página…" : "Loading page…"}</LoadingWater>
    </div>
  ) : null;
}

export function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="save" disabled={pending}>
      {pending ? <LoadingWater inline>Saving...</LoadingWater> : children}
    </button>
  );
}
