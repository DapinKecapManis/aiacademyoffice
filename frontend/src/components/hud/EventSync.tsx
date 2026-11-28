"use client";

import { useEffect } from "react";
import { api, type Delivery, type Task } from "@/lib/api";
import { refreshAll } from "@/store/actions";
import { useNotifyStore } from "@/store/useNotifyStore";

const POLL_MS = 5000;

const seenTasks = new Map<number, string>();
const seenDeliveries = new Map<number, string>();

type Poll = { tasks: Task[]; deliveries: Delivery[] };

async function poll(): Promise<Poll> {
  await refreshAll();
  const [tasks, deliveries] = await Promise.all([api.tasks(), api.deliveries()]);
  return { tasks, deliveries };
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
