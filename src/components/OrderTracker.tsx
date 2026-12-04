import { formatWhen, statusLabel } from "@/lib/format";
import type { OrderTrackerModel, TrackerStep } from "@/lib/tracker";

function stepTime(step: TrackerStep): string | null {
  if (!step.reachedAt) return null;
  const when = formatWhen(step.reachedAt);
  if (step.status === "pending") return `Placed ${when}`;
  return `Updated ${when}`;
}

function stepClass(state: TrackerStep["state"]): string {
  if (state === "current") {
    return "bg-[var(--brand-soft)] text-[var(--brand-deep)] ring-2 ring-[var(--brand)]";
  }
  if (state === "complete") {
    return "bg-[var(--brand-soft)] text-[var(--brand-deep)]";
  }
  return "bg-[var(--wash)] text-[var(--muted)]";
}

export function OrderTracker({ model }: { model: OrderTrackerModel }) {
  const path = model.fulfillment === "pickup" ? "Pickup" : "Delivery";

  return (
    <div data-order-tracker="" data-fulfillment={model.fulfillment}>
      <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
        {path}
      </p>

      {model.cancelled ? (
        <div
          className="mt-3 rounded-xl bg-rose-100 px-3 py-3 text-rose-950"
          aria-current="step"
          data-tracker-step="cancelled"
          data-tracker-state="current"
        >
          <p className="text-[10px] uppercase tracking-[0.16em]">Stopped</p>
          <p className="mt-1 font-semibold">{statusLabel("cancelled")}</p>
          <p className="mt-1 break-words text-sm" data-reject-reason="">
            {model.cancelledDetail}
          </p>
          {model.cancelledAt ? (
            <p className="mt-1 text-xs">Updated {formatWhen(model.cancelledAt)}</p>
          ) : null}
        </div>
      ) : null}

      {model.cancelled ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          These steps will not continue.
        </p>
      ) : null}

      <ol
        className={`grid grid-cols-1 gap-2 ${model.cancelled ? "mt-3" : "mt-4"} sm:grid-cols-2 lg:grid-cols-5`}
        aria-label={`${path} progress`}
      >
        {model.steps.map((step, index) => {
          const when = stepTime(step);
          return (
            <li
              key={step.status}
              data-tracker-step={step.status}
              data-tracker-state={step.state}
              aria-current={step.state === "current" ? "step" : undefined}
              className={`min-w-0 rounded-xl px-3 py-3 text-sm ${stepClass(step.state)}`}
            >
              <p className="text-[10px] uppercase tracking-[0.16em]">
                {step.state === "current" ? "Now" : `Step ${index + 1}`}
              </p>
              <p className="mt-1 font-medium">{step.label}</p>
              {when ? (
                <p className="mt-1 text-xs">{when}</p>
              ) : step.state === "complete" ? (
                <p className="mt-1 text-xs">Done</p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
