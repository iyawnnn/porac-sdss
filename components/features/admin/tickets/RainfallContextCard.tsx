import type { RainfallContextView } from "@/lib/types/admin-tickets";
import { rainfallStateText as rowText } from "@/lib/utils/ui/rainfall";
import { RainfallRefreshButton } from "./RainfallRefreshButton";

// Ticket Detail's rainfall context (manuscript p. 72, Appendix H
// RAINFALL_CONTEXT; manuscript revision Phase 4, step 4c). Staff only and
// advisory: the current rainfall at the ticket's location, never a risk,
// urgency or score, and it changes nothing about Operational Priority,
// Hazard Information or validity.
//
// A reading of 0 is real and shows as "0 mm"; a failed fetch never does
// (lib/utils/ui/rainfall.ts). Every check below compares rainfall_mm and
// observation_at with null, never by truthiness.

const when = (iso: string) => new Date(iso).toLocaleString();

export function RainfallContextCard({ rainfall, ticketId }: { rainfall: RainfallContextView; ticketId: number }) {
  const { current, applicability } = rainfall;
  // Active, not merged-away, applicable: the API refuses a Refresh otherwise.
  const canRefresh = applicability === "applicable";
  return (
    <div className="px-4 py-3" data-testid="rainfall-context">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">Rainfall</h3>
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="rainfall-context-advisory">
            Advisory — current rainfall, not a risk score
          </p>
        </div>
        {applicability === "not_applicable" && (
          <p className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground" data-testid="rainfall-context-state">
            Not applicable
          </p>
        )}
      </div>

      {applicability === "not_applicable" ? null : (
        <div className="mt-2">
          <p className="text-xs text-muted-foreground" data-testid="rainfall-context-source">
            {rainfall.valueLabel} · {current?.source_provider ?? "OpenWeatherMap"}
          </p>
          {applicability === "closed_historical" && (
            <p className="mt-0.5 text-xs text-muted-foreground" data-testid="rainfall-context-historical">
              Historical — this ticket is closed or merged and is no longer refreshed
            </p>
          )}

          {current === null ? (
            <p className="mt-1 text-sm text-foreground" data-testid="rainfall-context-state">
              {applicability === "closed_historical" ? "No rainfall context was recorded" : "Not yet fetched"}
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm font-medium text-foreground" data-testid="rainfall-context-state">
                {rowText(current)}
              </p>
              {current.status !== "UNAVAILABLE" && current.observation_at !== null && (
                <p className="mt-0.5 text-xs text-muted-foreground" data-testid="rainfall-context-observed">
                  Observed {when(current.observation_at)} · fetched {when(current.fetched_at)}
                </p>
              )}
              {current.status === "UNAVAILABLE" && (
                <p className="mt-0.5 text-xs text-muted-foreground" data-testid="rainfall-context-observed">
                  Last tried {when(current.fetched_at)}
                </p>
              )}
              {current.status === "STALE" && (
                <p className="mt-0.5 text-xs text-foreground" data-testid="rainfall-context-stale">
                  Could not refresh
                </p>
              )}
              {current.status !== "CURRENT" && current.failure_reason && (
                <p className="mt-0.5 text-xs text-muted-foreground">Reason: {current.failure_reason}</p>
              )}
            </>
          )}

          {canRefresh && <RainfallRefreshButton ticketId={ticketId} />}
        </div>
      )}

      {rainfall.history.length > 0 && (
        <details className="mt-3" data-testid="rainfall-context-history">
          <summary className="min-h-6 cursor-pointer text-xs font-medium text-foreground">
            Earlier readings ({rainfall.history.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {rainfall.history.map((row) => (
              <li className="rounded-md border border-border p-2 text-xs" data-testid="rainfall-context-history-row" key={row.id}>
                <span className="text-foreground">{rowText(row)}</span>
                <span className="block text-muted-foreground">
                  {row.observation_at !== null ? <>Observed {when(row.observation_at)} · </> : null}
                  fetched {when(row.fetched_at)}
                  {row.superseded_at && <> · replaced {when(row.superseded_at)}</>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
