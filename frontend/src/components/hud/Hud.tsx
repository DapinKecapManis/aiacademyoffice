"use client";

import type { CSSProperties } from "react";
import { PANEL_WIDTH } from "@/components/panels/ui";
import { useRightPanelOpen } from "@/components/panels/RightPanel";
import { useT } from "@/lib/i18n";
import { useUiStore } from "@/store/useUiStore";
import { ApiStatus } from "./ApiStatus";
import { FloorControls, PreviewBadge } from "./Controls";
import { ListDock } from "./ListDock";
import { Metrics } from "./Metrics";
import { ModelStatus } from "./ModelStatus";
import { Notices } from "./Notices";
import { Search } from "./Search";
import { StageRibbon } from "./StageRibbon";

const GAP = 16;

function DirectorButton() {
  const t = useT();
  const select = useUiStore((s) => s.select);
  const setDirectorOpen = useUiStore((s) => s.setDirectorOpen);
  return (
    <button
      type="button"
      data-testid="open-director"
      onClick={() => {
        select({ kind: "director" });
        setDirectorOpen(true);
      }}
      className="pointer-events-auto flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium whitespace-nowrap text-paper shadow-[0_12px_40px_-18px_rgba(20,22,31,0.6)] transition hover:bg-ink/85"
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
        <path d="M2.5 6.5h11M6 9.5h4" strokeLinecap="round" />
      </svg>
      {t("hud.director")}
    </button>
  );
}

/**
 * Overlay frame: a top row (brand, metrics and floors | search | director) and a bottom row
 * (stage ribbon | list). On desktop both rows stop short of the right panel while it is open;
 * on Android they stack and the panel covers them until it is closed.
 */
export function Hud() {
  const t = useT();
  const panelOpen = useRightPanelOpen();
  const insets = {
    "--hud-left": `${GAP}px`,
    "--hud-right": `${GAP + (panelOpen ? PANEL_WIDTH + GAP : 0)}px`,
  } as CSSProperties;

  return (
    <>
      <div
        className="pointer-events-none absolute top-3 left-3 right-3 flex flex-col gap-2 md:top-4 md:left-[var(--hud-left)] md:right-[var(--hud-right)] md:flex-row md:items-start md:gap-4"
        style={insets}
      >
        <div className="order-3 flex w-full min-w-0 flex-col gap-2 md:order-none md:w-[300px] md:shrink-0 md:gap-3">
          <div className="hidden select-none px-1 md:block">
            <h1 className="text-lg font-semibold tracking-tight text-ink">{t("hud.brand")}</h1>
          </div>
          <Metrics />
          <FloorControls />
        </div>
        <div className="order-1 flex w-full min-w-0 justify-center md:order-none md:flex-1">
          <Search />
        </div>
        <div className="order-2 flex w-full min-w-0 flex-wrap items-center gap-2 md:order-none md:w-auto md:shrink-0 md:flex-col md:items-end md:gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 md:flex-nowrap">
            <PreviewBadge />
            <ApiStatus />
            <ModelStatus />
            <DirectorButton />
          </div>
          <Notices />
        </div>
      </div>

      <div
        className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-col gap-2 md:bottom-4 md:left-[var(--hud-left)] md:right-[var(--hud-right)] md:flex-row md:items-end md:justify-between md:gap-4"
        style={insets}
      >
        <div className="w-full min-w-0 md:flex-1">
          <StageRibbon />
        </div>
        <div className="w-full shrink-0 md:w-auto">
          <ListDock />
        </div>
      </div>
    </>
  );
}
