"use client";
import { useEffect } from "react";
const signal = "fs-water-signout";
export function SignOutNotice() {
  useEffect(() => {
    try {
      localStorage.setItem(signal, String(Date.now()));
    } catch {}
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(signal);
      channel.postMessage("out");
      channel.close();
    }
  }, []);
  return null;
}
export function PrivateGuard() {
  useEffect(() => {
    // Hide snapshots before history capture. Restoring a frozen document always
    // requires a fresh server permission check, even without a logout event.
    function hide() {
      document.documentElement.style.visibility = "hidden";
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) {
        hide();
        location.reload();
      }
    }
    function leave() {
      hide();
      location.replace("/login");
    }
    function storage(e: StorageEvent) {
      if (e.key === signal) leave();
    }
    const channel =
      "BroadcastChannel" in window ? new BroadcastChannel(signal) : null;
    channel?.addEventListener("message", leave);
    window.addEventListener("storage", storage);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      channel?.close();
      window.removeEventListener("storage", storage);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  return null;
}
