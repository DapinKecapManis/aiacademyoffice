"use client";

import type { Delivery, Run, WebStep } from "@/lib/api";
import { api, saveDownloadedFile } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { deliveryTag, stageName, stepDetail } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { Markdown } from "./Markdown";
import { Button, Empty, ErrorNote, Pill, formatDate } from "./ui";

/** Final files of a task. They live in temporary server storage and are downloaded by token. */
export function ResultView({ deliveries }: { deliveries: Delivery[] }) {
  const t = useT();
  const { busy, error, run } = useAction();
  if (!deliveries.length) return <Empty>{t("result.none")}</Empty>;

  const download = (delivery: Delivery, file?: string) =>
    run(`download-${delivery.token}-${file ?? "all"}`, () => api.downloadDelivery(delivery.token, file)).then((result) => {
      if (result.ok) saveDownloadedFile(result.value);
    });

  return (
    <div className="flex flex-col gap-2" data-testid="result">
      {deliveries.map((delivery) => {
        const tag = deliveryTag(t, delivery.status);
        const canDownload = delivery.status === "ready" && delivery.files.length > 0;
        return (
          <div key={delivery.id} className="flex flex-col gap-2 rounded-xl border border-line bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label={tag.label} color={tag.color} size="xs" />
              <span className="text-[11px] text-ink/45">{formatDate(delivery.delivered_at ?? delivery.expires_at)}</span>
              {delivery.task_stage && <span className="text-[11px] text-ink/45">{stageName(t, delivery.task_stage)}</span>}
            </div>
            {canDownload && (
              <div className="flex flex-wrap gap-2">
                <Button className="!px-2.5 !py-1 text-xs" busy={busy === `download-${delivery.token}-all`} onClick={() => download(delivery)}>
                  {t("delivery.all")}
                </Button>
                {delivery.files.map((file) => (
                  <Button
                    key={file.name}
                    variant="ghost"
                    className="!px-2.5 !py-1 text-xs"
                    busy={busy === `download-${delivery.token}-${file.name}`}
                    onClick={() => download(delivery, file.name)}
                  >
                    {t("delivery.file", { name: file.label })}
                  </Button>
                ))}
              </div>
            )}
            <ErrorNote text={error} />
          </div>
        );
      })}
    </div>
  );
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}

/** Numbered sources of a result; the numbers match the [n] marks in the text. */
export function SourceList({ urls }: { urls: string[] }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1" data-testid="sources">
      <span className="text-[11px] font-medium text-ink/55">{t("result.sources")}</span>
      <ol className="flex flex-col gap-0.5 text-xs">
        {urls.map((url, i) => (
          <li key={url} className="flex gap-2">
            <span className="w-6 shrink-0 font-mono text-ink/40">[{i + 1}]</span>
            <a href={url} target="_blank" rel="noopener noreferrer" className="truncate text-accent underline-offset-2 hover:underline" title={url}>
              {shortUrl(url)}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What the agent searched and read on the web, step by step. */
export function WebSteps({ steps }: { steps: WebStep[] }) {
  const t = useT();
  if (!steps.length) return null;
  return (
    <ul className="flex flex-col gap-1" data-testid="web-steps">
      {steps.map((s) => {
        const failed = s.status === "failed";
        const blocked = s.status === "blocked";
        const running = s.status === "running";
        const verb = blocked
          ? s.kind === "search" ? t("steps.searchBlocked") : t("steps.openBlocked")
          : failed ? (s.kind === "search" ? t("steps.searchFailed") : t("steps.openFailed"))
          : s.kind === "search" ? (running ? t("steps.searching") : t("steps.searched")) : running ? t("steps.reading") : t("steps.read");
        const detail = stepDetail(t, s);
        const row = `flex items-start gap-2 rounded-md px-2 py-1 text-xs ${
          blocked ? "bg-accent/10 text-ink/75" : failed ? "bg-signal-down/8 text-ink/70" : running ? "bg-[#2a9fd6]/10" : "bg-white/70"
        }`;
        if (s.kind === "jobs" || s.kind === "job") return <JobStep key={s.id} step={s} className={row} />;
        return (
          <li key={s.id} className={row} data-status={s.status} data-kind={s.kind}>
            <span aria-hidden>{s.kind === "search" ? "🔎" : "📄"}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium text-ink">{verb}: </span>
              {s.kind === "fetch" && s.status === "done" && s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline" title={s.url}>
                  {detail || s.url}
                </a>
              ) : (
                <span className="break-all text-ink/80">{s.kind === "fetch" ? s.target : t("common.quoted", { text: s.target })}</span>
              )}
              {s.source !== undefined && <span className="ml-1 font-mono text-ink/45">[{s.source}]</span>}
              {detail && s.kind === "search" && <span className="text-ink/50"> · {detail}</span>}
              {(failed || blocked) && s.kind === "fetch" && detail && <span className="block text-ink/50">{detail}</span>}
              {s.kind === "fetch" && s.status === "done" && s.url && detail && <span className="block break-all font-mono text-[11px] text-ink/45">{s.url}</span>}
            </span>
            {running && <span className="ml-auto shrink-0 animate-pulse text-[#2a9fd6]">…</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** A job search ("found 18, excluded 2") or the reading of one job advert. */
function JobStep({ step: s, className }: { step: WebStep; className: string }) {
  const t = useT();
  const detail = stepDetail(t, s);
  const running = s.status === "running";
  const failed = s.status === "failed";
  const search = s.kind === "jobs";
  const verb = search
    ? running ? t("steps.searchingJobs") : s.status === "blocked" ? t("steps.jobSearchBlocked") : failed ? t("steps.jobSearchFailed") : t("steps.searchedJobs")
    : running ? t("steps.readingJob") : failed ? t("steps.jobUnread") : t("steps.readJob");
  const block = failed || s.detail_code === "job_not_eligible" || s.detail_code === "job_closed";
  return (
    <li className={className} data-status={s.status} data-kind={s.kind}>
      <span aria-hidden>{search ? "💼" : "📋"}</span>
      <span className="min-w-0 flex-1">
        <span className="font-medium text-ink">{verb}: </span>
        {!search && s.url ? (
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline" title={s.url}>
            {s.target}
          </a>
        ) : (
          <span className="break-all text-ink/80">{search ? t("common.quoted", { text: s.target }) : s.target}</span>
        )}
        {detail && (
          <span className={block ? "block text-ink/55" : "text-ink/50"}>
            {" "}
            · {detail}
          </span>
        )}
      </span>
      {running && <span className="ml-auto shrink-0 animate-pulse text-[#2a9fd6]">…</span>}
    </li>
  );
}

/** The stage being worked on right now, with the text as it is being written. */
export function LiveRun({ run }: { run: Run }) {
  const t = useT();
  const waiting = run.status === "waiting";
  const step = run.activity.at(-1);
  const onWeb = step?.status === "running";
  const onJobs = onWeb && (step?.kind === "jobs" || step?.kind === "job");
  const ollamaDown = waiting && run.error_code === "model_unavailable";
  const note = ollamaDown
    ? t("steps.ollamaDown", { url: String(run.error_params?.url ?? "") })
    : waiting ? t("steps.waitingQueue") : onJobs ? t("steps.searchingJobsNow") : onWeb ? t("steps.searchingWebNow") : run.output ? t("steps.writing") : t("steps.thinking");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent/30 bg-accent/5 p-3" data-testid="live-run" data-status={run.status}>
      <div className="flex items-center gap-2 text-xs">
        <span className="relative flex h-2 w-2">
          {!waiting && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${ollamaDown ? "bg-signal-down" : waiting ? "bg-[#6f9bc6]" : "bg-accent"}`} />
        </span>
        <span className="font-medium text-ink">{t("steps.liveStage", { stage: stageName(t, run.stage) })}</span>
        <span className="text-ink/55">· {note}</span>
        {run.model && <span className="ml-auto font-mono text-[10px] text-ink/40">{run.model}</span>}
      </div>
      <WebSteps steps={run.activity} />
      {run.output && (
        <div className="max-h-64 overflow-auto rounded-lg bg-white/80 p-3" data-testid="live-text">
          <Markdown text={run.output} />
        </div>
      )}
    </div>
  );
}
