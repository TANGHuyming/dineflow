"use client";
import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { resolvePostLoginPath, useAuth } from "@/stores/AuthStore";

/**
 * Wraps the auth pages. If someone who is already signed in opens /login,
 * send them to their home page instead of showing the form.
 */
export default function GuestOnlyComponent({
  children,
}: {
  children: ReactNode;
}) {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      const from = new URLSearchParams(window.location.search).get("from");
      router.replace(resolvePostLoginPath(user.role, from));
      router.refresh();
    }
  }, [user, router]);

  // Render nothing while redirecting so the form doesn't flash.
  if (user) return null;

  return <>{children}</>;
}
