import { createElement } from "react";

export function GoogleAuthLink({
  next,
  enabled,
}: {
  next: string;
  enabled: boolean;
}) {
  if (!enabled) return null;
  return createElement(
    "a",
    {
      href: `/api/auth/google?next=${encodeURIComponent(next)}`,
      className: "btn-secondary w-full",
    },
    "Sign in with Google",
  );
}
