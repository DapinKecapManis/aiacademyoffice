"use client";

import { useEffect } from "react";
import { api, type Delivery, type Task } from "@/lib/api";
import { refreshAll } from "@/store/actions";
import { useNotifyStore } from "@/store/useNotifyStore";

const POLL_MS = 5000;
const TICK_MS = 15000;

const ACTIVE_TASK_STATUSES = new Set(["queued", "in_progress", "changes_requested"]);
const ACTIVE_DELIVERY_STATUSES = new Set(["received", "assigned", "analyzing", "in_progress", "reviewing", "finalizing"]);

const seenTasks = new Map<number, string>();
const seenDeliveries = new Map<number, string>();
let lastAdvance = 0;

type Poll = { tasks: Task[]; deliveries: Delivery[] };

async function poll(): Promise<Poll> {
  await refreshAll();
  const [tasks, deliveries] = await Promise.all([api.tasks(), api.deliveries()]);
  return { tasks, deliveries };
}

async function advance(): Promise<void> {
  const now = Date.now();
  if (now - lastAdvance < TICK_MS) return;
  lastAdvance = now;
  try {
    await fetch("/api/tick", { method: "POST", cache: "no-store" });
  } catch {
    lastAdvance = 0;
  }
}

function hasWork(tasks: Task[], deliveries: Delivery[]): boolean {
  return tasks.some((task) => ACTIVE_TASK_STATUSES.has(task.status)) ||
    deliveries.some((delivery) => ACTIVE_DELIVERY_STATUSES.has(delivery.status));
}

export function EventSync() {
  const push = useNotifyStore((s) => s.push);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const { tasks, deliveries } = await poll();
        if (!active) return;
        for (const task of tasks) {
          const previous = seenTasks.get(task.id);
          seenTasks.set(task.id, task.status);
          if (task.status === "needs_review" && previous !== "needs_review") {
            push({ kind: "review", taskId: task.id, agentId: task.agent_id, title: task.title });
          }
        }
        for (const delivery of deliveries) {
          const previous = seenDeliveries.get(delivery.id);
          seenDeliveries.set(delivery.id, delivery.status);
          if (!["ready", "delivered", "failed"].includes(delivery.status) || previous === delivery.status) continue;
          const task = tasks.find((item) => item.id === delivery.task_id);
          push({
            kind: "delivery",
            taskId: delivery.task_id,
            agentId: task?.agent_id ?? 0,
            title: task?.title ?? "",
            status: delivery.status,
          });
        }
        if (hasWork(tasks, deliveries)) await advance();
      } catch {
        return;
      }
    };
    void tick();
    const id = setInterval(() => void tick(), POLL_MS);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [push]);

  return null;
}
