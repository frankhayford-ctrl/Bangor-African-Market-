import Link from "next/link";

export function AuthCard({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <Link href="/" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
        ← Back to the market
      </Link>
      <div className="panel space-y-5">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
            Bangor African Market
          </p>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">{title}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{lede}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
    >
      {message}
    </p>
  );
}

