"use client";

import { type FormEvent, useMemo, useState } from "react";
import { type Delivery, type FloorState, type Profile, type ProfileUpdate, type TaskMode, api, saveDownloadedFile } from "@/lib/api";
import { humanize } from "@/lib/errors";
import { type Key, useT } from "@/lib/i18n";
import { TASK_STATUS_COLOR, agentTag, deliveryTag, stageName, taskTag } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { useFetched } from "@/lib/useFetched";
import { allAgents, findAgent } from "@/lib/world";
import { useTasksStore } from "@/store/useTasksStore";
import { useUiStore } from "@/store/useUiStore";
import { useWorldStore } from "@/store/useWorldStore";
import { Button, CloseButton, ConfirmButton, Empty, ErrorNote, Eyebrow, Field, Pill, Select, card, formatDate, inputCls } from "./ui";

type Tab = "team" | "review" | "deliveries" | "profile" | "floors";

const MAX_CAPACITY = 10;

function useGoToAgent() {
  const setDirectorOpen = useUiStore((s) => s.setDirectorOpen);
  const focusOn = useUiStore((s) => s.focusOn);
  const openTask = useUiStore((s) => s.openTask);
  return (agentId: number, floorNumber: number, taskId?: number) => {
    setDirectorOpen(false);
    focusOn({ kind: "agent", id: agentId }, floorNumber);
    if (taskId !== undefined) openTask(taskId);
  };
}

/** «Release all»: everyone in the office with nothing to work on goes home, one after another. */
function ReleaseAll({ agents }: { agents: ReturnType<typeof allAgents> }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const free = agents.filter(({ agent }) => agent.release_blocked === null && !agent.leave_at).length;
  const busyOnes = agents.filter(({ agent }) => agent.release_blocked === "tasks").length;
  const hint = free
    ? busyOnes
      ? t("director.willLeaveBusy", { count: free, busy: busyOnes })
      : t("director.willLeave", { count: free })
    : busyOnes
      ? t("director.nobodyBusy")
      : t("director.nobodyHere");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span title={free ? undefined : hint}>
        <Button onClick={() => run("release-all", () => api.releaseAll())} disabled={!free} busy={busy === "release-all"} data-testid="release-all">
          {free ? t("director.releaseAllCount", { count: free }) : t("director.releaseAll")}
        </Button>
      </span>
      <span className="text-xs text-ink/55" data-testid="release-all-hint">
        {hint}
      </span>
      <ErrorNote text={error} />
    </div>
  );
}

function Team() {
  const t = useT();
  const world = useWorldStore((s) => s.world);
  const go = useGoToAgent();
  const rows = allAgents(world);
  if (!rows.length) return <Empty>{t("director.nobodyYet")}</Empty>;
  const th = "px-4 py-2.5 font-medium";
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full min-w-[720px] text-sm" data-testid="team-table">
        <thead className="bg-paper/70 text-left text-xs text-ink/50">
          <tr>
            <th className={th}>{t("director.colAgent")}</th>
            <th className={th}>{t("director.colFloor")}</th>
            <th className={th}>{t("director.colStatus")}</th>
            <th className={th}>{t("director.colTask")}</th>
            <th className={th}>{t("director.colStage")}</th>
            <th className={th}>{t("task.mode")}</th>
            <th className={`${th} text-right`}>{t("director.colQueue")}</th>
            <th className={`${th} text-right`}>{t("director.colReview")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ agent, floor }) => {
            const s = agentTag(t, agent);
            const task = agent.current_task;
            const ts = task ? taskTag(t, task.status) : null;
            return (
              <tr key={agent.id} onClick={() => go(agent.id, floor.number)} className="cursor-pointer border-t border-line transition hover:bg-accent/5">
                <td className="px-4 py-2.5">
                  <div className="font-medium text-ink">{agent.title}</div>
                  <div className="text-xs text-ink/50">{agent.name}</div>
                </td>
                <td className="px-4 py-2.5 text-ink/70">
                  {floor.number} · {floor.name}
                </td>
                <td className="px-4 py-2.5">
                  <Pill label={s.label} color={s.color} size="xs" />
                </td>
                <td className="max-w-72 px-4 py-2.5">
                  {task && ts ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="truncate text-ink">{task.title}</span>
                      <span className="text-xs" style={{ color: ts.color }}>
                        {ts.label}
                      </span>
                    </div>
                  ) : (
                    <span className="text-ink/35">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-ink/70">{task?.stage ? stageName(t, task.stage) : "—"}</td>
                <td className="px-4 py-2.5 text-ink/70">{task?.mode ? t(`taskMode.${task.mode}`) : task?.mode}</td>
                <td className="px-4 py-2.5 text-right font-mono">{agent.queue_length}</td>
                <td className={`px-4 py-2.5 text-right font-mono ${agent.awaiting_review ? "font-semibold text-[#6b4fd6]" : ""}`}>{agent.awaiting_review}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Review() {
  const t = useT();
  const world = useWorldStore((s) => s.world);
  const tasks = useTasksStore((s) => s.tasks);
  const go = useGoToAgent();
  const waiting = tasks.filter((task) => task.status === "needs_review").flatMap((task) => {
    const located = findAgent(world, task.agent_id);
    return located ? [{ task, ...located }] : [];
  });
  if (!waiting.length) return <Empty>{t("director.nothingToReview")}</Empty>;
  return (
    <ul className="flex flex-col gap-2" data-testid="review-list">
      {waiting.map(({ task, agent, floor }) => (
        <li key={task.id}>
          <button
            type="button"
            onClick={() => go(agent.id, floor.number, task.id)}
            className="flex w-full items-start gap-3 rounded-xl border border-line bg-white px-3 py-3 text-left transition hover:border-accent md:items-center md:gap-4 md:px-4"
          >
            <span className="h-9 w-1 rounded-full" style={{ backgroundColor: TASK_STATUS_COLOR.needs_review }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">{task.title}</span>
              <span className="text-xs text-ink/50">{t("director.reviewFloor", { title: agent.title, name: agent.name, floor: floor.number })}</span>
            </span>
            <span className="hidden text-xs text-ink/45 sm:block">{formatDate(task.created_at)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const DELIVERY_MODES: TaskMode[] = ["create_from_scratch", "create_from_materials", "improve_document"];

function DeliveryRequestForm() {
  const t = useT();
  const { busy, error, run } = useAction();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<TaskMode>("create_from_scratch");
  const [terms, setTerms] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileKey, setFileKey] = useState(0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await run("submit", () =>
      api.submitDelivery({
        title: title.trim(),
        description: description.trim(),
        mode,
        terms: terms.split(",").map((term) => term.trim()).filter(Boolean),
        files,
      }),
    );
    if (result.ok) {
      setTitle("");
      setDescription("");
      setTerms("");
      setFiles([]);
      setFileKey((n) => n + 1);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4" aria-label={t("delivery.form")}>
      <h3 className="text-sm font-semibold text-ink">{t("delivery.form")}</h3>
      <Field label={t("delivery.topic")}>
        <input className={inputCls} name="delivery-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </Field>
      <Field label={t("delivery.brief")} hint={t("delivery.briefHint")}>
        <textarea className={`${inputCls} resize-y`} name="delivery-description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
      </Field>
      <Field label={t("delivery.mode")}>
        <Select name="delivery-mode" value={mode} onChange={(e) => setMode(e.target.value as TaskMode)}>
          {DELIVERY_MODES.map((item) => (
            <option key={item} value={item}>
              {t(`taskMode.${item}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("delivery.terms")} hint={t("delivery.termsHint")}>
        <input className={inputCls} name="delivery-terms" value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={1000} />
      </Field>
      <Field label={t("delivery.files")} hint={t("delivery.filesHint")}>
        <input
          key={fileKey}
          className={inputCls}
          name="delivery-files"
          type="file"
          multiple
          accept=".txt,.md,.markdown,.docx,.pdf"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
      </Field>
      <ErrorNote text={error} />
      <Button type="submit" variant="primary" busy={busy === "submit"} disabled={!title.trim()}>
        {t("delivery.submit")}
      </Button>
    </form>
  );
}

function DeliveryList() {
  const t = useT();
  const revision = useTasksStore((s) => s.revision);
  const { data, error, loading } = useFetched((signal) => api.deliveries(signal), [revision]);
  const { busy, error: actionError, run } = useAction();
  if (error) return <ErrorNote text={humanize(t, error)} />;
  if (loading && !data) return <p className="text-sm text-ink/50">{t("common.loading")}</p>;
  if (!data?.length) return <Empty>{t("delivery.empty")}</Empty>;

  const download = (delivery: Delivery, file?: string) =>
    run(`download-${delivery.token}-${file ?? "all"}`, () => api.downloadDelivery(delivery.token, file)).then((result) => {
      if (result.ok) saveDownloadedFile(result.value);
    });

  return (
    <ul className="flex flex-col gap-2" data-testid="delivery-list">
      {data.map((delivery) => {
        const tag = deliveryTag(t, delivery.status);
        const canDownload = delivery.status === "ready" && delivery.files.length > 0;
        return (
          <li key={delivery.id} className="flex flex-col gap-2 rounded-xl border border-line bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <Pill label={tag.label} color={tag.color} />
              <span className="font-medium text-ink">{t("delivery.request", { id: delivery.task_id })}</span>
              <span className="text-xs text-ink/45">
                {t(`taskStatus.${delivery.task_status}`)}
                {delivery.task_stage ? ` · ${stageName(t, delivery.task_stage)}` : ""}
              </span>
              <span className="text-xs text-ink/45">{formatDate(delivery.delivered_at ?? delivery.expires_at)}</span>
            </div>
            {canDownload && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => download(delivery)} busy={busy === `download-${delivery.token}-all`}>
                  {t("delivery.all")}
                </Button>
                {delivery.files.map((file) => (
                  <Button
                    key={file.name}
                    variant="ghost"
                    onClick={() => download(delivery, file.name)}
                    busy={busy === `download-${delivery.token}-${file.name}`}
                  >
                    {t("delivery.file", { name: file.label })}
                  </Button>
                ))}
              </div>
            )}
            <ErrorNote text={actionError} />
          </li>
        );
      })}
    </ul>
  );
}

function Deliveries() {
  const t = useT();
  return (
    <div className="grid max-w-6xl grid-cols-1 gap-4 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] md:gap-6">
      <DeliveryRequestForm />
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="text-sm font-semibold text-ink">{t("delivery.title")}</h3>
        <DeliveryList />
      </div>
    </div>
  );
}

const PROFILE_FIELDS: { key: keyof ProfileUpdate; label: Key; hint: Key; rows: number }[] = [
  { key: "summary", label: "director.summary", hint: "director.summaryHint", rows: 4 },
  { key: "goal", label: "director.goal", hint: "director.goalHint", rows: 3 },
  { key: "constraints", label: "director.constraints", hint: "director.constraintsHint", rows: 3 },
  { key: "notes", label: "director.notes", hint: "director.notesHint", rows: 4 },
];

function ProfileForm({ initial }: { initial: Profile }) {
  const t = useT();
  const [form, setForm] = useState<ProfileUpdate>(() => {
    const { name, summary, goal, constraints, notes } = initial;
    return { name, summary, goal, constraints, notes };
  });
  const [base, setBase] = useState<Profile>(initial);
  const { busy, error, run } = useAction();
  const dirty = form.name !== base.name || PROFILE_FIELDS.some((f) => form[f.key] !== base[f.key]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run("save", () => api.saveProfile(form));
    if (r.ok) setBase(r.value);
  };

  return (
    <form onSubmit={submit} className="flex max-w-3xl flex-col gap-4" aria-label={t("director.profileForm")}>
      <Field label={t("director.name")}>
        <input className={inputCls} name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={200} />
      </Field>
      {PROFILE_FIELDS.map((f) => (
        <Field key={f.key} label={t(f.label)} hint={t(f.hint)}>
          <textarea className={`${inputCls} resize-y`} name={f.key} rows={f.rows} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
        </Field>
      ))}
      <ErrorNote text={error} />
      <div className="flex items-center justify-end gap-3">
        <span className="text-xs text-ink/45" data-testid="profile-saved">
          {dirty ? t("director.unsaved") : t("director.saved", { date: formatDate(base.updated_at) })}
        </span>
        <Button type="submit" variant="primary" busy={busy === "save"} disabled={!dirty}>
          {t("director.saveProfile")}
        </Button>
      </div>
    </form>
  );
}

function ProfileTab() {
  const t = useT();
  const { data, error } = useFetched((signal) => api.profile(signal), []);
  if (error) return <ErrorNote text={humanize(t, error)} />;
  if (!data) return <p className="text-sm text-ink/50">{t("common.loading")}</p>;
  return <ProfileForm initial={data} />;
}

function FloorRow({ floor }: { floor: FloorState }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const deletable = floor.kind === "office" && floor.agents.length === 0 && !floor.has_director_office;
  const why =
    floor.kind === "reception" ? t("director.reception") : floor.has_director_office ? t("director.directorOffice") : floor.agents.length ? t("director.hasAgents") : null;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-line bg-white px-4 py-3" data-floor={floor.number}>
      <div className="flex flex-wrap items-start gap-3 md:flex-nowrap md:items-center md:gap-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink font-mono text-sm font-semibold text-paper">{floor.number}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-ink">{floor.name}</div>
          <div className="text-xs text-ink/50">
            {floor.kind === "reception" ? t("director.receptionNoDesks") : t("director.desks", { capacity: floor.capacity, taken: floor.agents.length })}
          </div>
        </div>
        {deletable ? (
          <ConfirmButton
            label={t("director.delete")}
            question={t("director.deleteQuestion", { number: floor.number })}
            busy={busy === "delete"}
            onConfirm={() => run("delete", () => api.deleteFloor(floor.id))}
          />
        ) : (
          <span className="text-xs text-ink/35">{why}</span>
        )}
      </div>
      <ErrorNote text={error} />
    </li>
  );
}

function Floors() {
  const t = useT();
  const floors = useWorldStore((s) => s.world?.floors ?? []);
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState(5);
  const { busy, error, run } = useAction();
  const next = useMemo(() => Math.max(0, ...floors.map((f) => f.number)) + 1, [floors]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run("add", () => api.createFloor(next, name.trim(), capacity));
    if (r.ok) setName("");
  };

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-6">
      <ul className="flex flex-col gap-2" data-testid="floor-list">
        {[...floors].reverse().map((f) => (
          <FloorRow key={f.id} floor={f} />
        ))}
      </ul>
      <form onSubmit={submit} className="flex h-fit flex-col gap-3 rounded-xl border border-line bg-white p-4" aria-label={t("director.addFloorForm")}>
        <h3 className="text-sm font-semibold text-ink">{t("director.newFloor", { number: next })}</h3>
        <Field label={t("director.floorName")}>
          <input className={inputCls} name="floor-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder={t("director.floorNamePlaceholder")} />
        </Field>
        <Field label={t("director.capacity")} hint={t("director.capacityHint", { max: MAX_CAPACITY })}>
          <input
            className={`${inputCls} font-mono`}
            name="capacity"
            type="number"
            min={1}
            max={MAX_CAPACITY}
            value={capacity}
            onChange={(e) => setCapacity(Math.min(MAX_CAPACITY, Math.max(1, Number(e.target.value) || 1)))}
          />
        </Field>
        <ErrorNote text={error} />
        <Button type="submit" variant="primary" busy={busy === "add"} disabled={!name.trim()}>
          {t("director.addFloor")}
        </Button>
      </form>
    </div>
  );
}

const TABS: { id: Tab; label: Key }[] = [
  { id: "deliveries", label: "director.deliveries" },
  { id: "team", label: "director.team" },
  { id: "review", label: "director.review" },
  { id: "profile", label: "director.profile" },
  { id: "floors", label: "director.floors" },
];

export function DirectorPanel() {
  const open = useUiStore((s) => s.directorOpen);
  return open ? <DirectorView /> : null;
}

function DirectorView() {
  const t = useT();
  const back = useUiStore((s) => s.back);
  const world = useWorldStore((s) => s.world);
  const reviewCount = useTasksStore((s) => s.tasks.filter((task) => task.status === "needs_review" && findAgent(world, task.agent_id)).length);
  const [tab, setTab] = useState<Tab>("deliveries");
  const agents = allAgents(world);

  return (
    <div className="absolute inset-0 z-30 bg-ink/15 p-2 backdrop-blur-[2px] md:p-4" onClick={back}>
      <section
        data-testid="director-panel"
        className={`${card} flex h-full flex-col overflow-hidden bg-paper/97`}
        onClick={(e) => e.stopPropagation()}
        aria-label={t("director.eyebrow")}
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 md:gap-6 md:px-6 md:py-4">
          <div className="min-w-0">
            <Eyebrow>{t("director.eyebrow")}</Eyebrow>
            <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-ink">{t("director.title")}</h2>
          </div>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto rounded-full border border-line bg-white p-1 md:order-none md:w-auto" role="tablist">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition ${tab === item.id ? "bg-ink text-paper" : "text-ink/65 hover:bg-ink/5"}`}
              >
                {t(item.label)}
                {item.id === "review" && reviewCount > 0 && <span className="rounded-full bg-[#8b6cf0] px-1.5 font-mono text-[10px] text-white">{reviewCount}</span>}
                {item.id === "team" && <span className="font-mono text-[11px] opacity-50">{agents.length}</span>}
              </button>
            ))}
          </nav>
          <div className="flex-1" />
          <CloseButton onClick={back} />
        </header>
        <div className="flex-1 overflow-y-auto px-3 py-3 md:px-6 md:py-5">
          {tab === "deliveries" && <Deliveries />}
          {tab === "team" && (
            <div className="flex flex-col gap-3">
              {agents.length > 0 && <ReleaseAll agents={agents} />}
              <Team />
            </div>
          )}
          {tab === "review" && <Review />}
          {tab === "profile" && <ProfileTab />}
          {tab === "floors" && <Floors />}
        </div>
      </section>
    </div>
  );
}
