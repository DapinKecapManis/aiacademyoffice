import { NextResponse, type NextRequest } from "next/server";
import { deliveryFileBytes } from "@/lib/server/documents";
import { loadState, mutateState } from "@/lib/server/store";
import type { TaskMode } from "@/lib/api";
import {
  addComment,
  applyAction,
  archiveAgent,
  completeDownload,
  createAgent,
  createFloor,
  createTask,
  deleteFloor,
  DomainError,
  llmStatus,
  prepareDownload,
  publicAgent,
  publicDelivery,
  publicTask,
  releaseAgent,
  releaseAll,
  serverRoom,
  submitDelivery,
  taskDetail,
  updateAgent,
  worldState,
} from "@/lib/server/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown): NextResponse {
  if (error instanceof DomainError) return json({ detail: error.message }, error.status);
  const message = error instanceof Error ? error.message : "Internal error";
  return json({ detail: message }, 500);
}

async function body(request: NextRequest): Promise<Record<string, unknown>> {
  return (await request.json().catch(() => ({}))) as Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asTerms(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);
  if (typeof value !== "string") return [];
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function asMode(value: unknown): TaskMode {
  return value === "create_from_materials" || value === "improve_document" ? value : "create_from_scratch";
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const { path } = await context.params;
  try {
    const state = await loadState();
    if (path[0] === "state") return json(worldState(state));
    if (path[0] === "tasks") {
      if (path[1] === undefined) return json(state.tasks.map(publicTask));
      if (path[2] === undefined) return json(taskDetail(state, Number(path[1])));
    }
    if (path[0] === "agents") {
      if (path[1] === undefined) return json(state.agents.filter((agent) => !agent.archived_at).map(publicAgent));
      if (path[2] === undefined) {
        const agent = state.agents.find((item) => item.id === Number(path[1]) && !item.archived_at);
        if (!agent) throw new DomainError(404, `Agent ${path[1]} not found`);
        return json(publicAgent(agent));
      }
    }
    if (path[0] === "deliveries") {
      if (path[1] === "download" && path[2]) {
        const info = prepareDownload(state, decodeURIComponent(path[2]), request.nextUrl.searchParams.get("file") ?? undefined);
        const bytes = await deliveryFileBytes(info.filename, info.title, info.result);
        await mutateState((current) => completeDownload(current, decodeURIComponent(path[2])));
        return new NextResponse(new Blob([new Uint8Array(bytes)] as BlobPart[]), {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": info.contentType,
            "Content-Disposition": `attachment; filename="${info.filename}"`,
          },
        });
      }
      if (path[1] === undefined) return json(state.deliveries.map(publicDelivery));
    }
    if (path[0] === "profile") return json(state.profile);
    if (path[0] === "llm" && path[1] === "status") return json(llmStatus());
    if (path[0] === "server-room") return json(serverRoom(state));
    if (path[0] === "events") return new NextResponse(null, { status: 204 });
    return json({ detail: "Not found" }, 404);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const { path } = await context.params;
  try {
    if (path[0] === "deliveries" && path[1] === undefined) {
      const form = await request.formData();
      const uploaded = form.getAll("files").filter((entry): entry is File => typeof entry !== "string");
      const files: { name: string; text: string }[] = [];
      for (const file of uploaded) files.push({ name: file.name, text: await file.text() });
      const input = {
        title: asString(form.get("title")),
        description: asString(form.get("description")),
        mode: asMode(form.get("mode")),
        terms: asTerms(form.get("terms")),
        files,
      };
      const task = await mutateState((state) => submitDelivery(state, input));
      return json(task, 201);
    }

    const data = await body(request);
    if (path[0] === "tasks" && path[1] === undefined) {
      const task = await mutateState((state) =>
        createTask(state, Number(data.agent_id), asString(data.title), asString(data.description), asMode(data.mode), asTerms(data.terms)),
      );
      return json(task, 201);
    }
    if (path[0] === "tasks" && path[1] !== undefined && path[2]) {
      const id = Number(path[1]);
      if (path[2] === "comments") {
        const comment = await mutateState((state) => addComment(state, id, asString(data.body)));
        return json(comment, 201);
      }
      const actions = ["approve", "request-changes", "pause", "resume", "retry", "cancel"];
      if (actions.includes(path[2])) {
        const detail = await mutateState((state) => applyAction(state, id, path[2] as Parameters<typeof applyAction>[2], asString(data.body)));
        return json(detail);
      }
    }
    if (path[0] === "agents" && path[1] === "release-all") return json(await mutateState((state) => releaseAll(state)));
    if (path[0] === "agents" && path[1] !== undefined && path[2] === "release") {
      return json(await mutateState((state) => releaseAgent(state, Number(path[1]))));
    }
    if (path[0] === "agents" && path[1] === undefined) {
      const agent = await mutateState((state) =>
        createAgent(state, {
          floor_id: Number(data.floor_id),
          desk_index: Number(data.desk_index),
          name: asString(data.name),
          role_key: asString(data.role_key),
          title: asString(data.title),
          system_prompt: asString(data.system_prompt),
        }),
      );
      return json(agent, 201);
    }
    if (path[0] === "floors" && path[1] === undefined) {
      const floor = await mutateState((state) => createFloor(state, Number(data.number), asString(data.name), Number(data.capacity)));
      return json(floor, 201);
    }
    return json({ detail: "Not found" }, 404);
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const { path } = await context.params;
  try {
    if (path[0] === "agents" && path[1] !== undefined && path[2] === undefined) {
      const data = await body(request);
      const patch = await mutateState((state) => updateAgent(state, Number(path[1]), data as Parameters<typeof updateAgent>[2]));
      return json(patch);
    }
    return json({ detail: "Not found" }, 404);
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const { path } = await context.params;
  try {
    if (path[0] === "profile" && path[1] === undefined) {
      const data = await body(request);
      const profile = await mutateState((state) => {
        state.profile = {
          name: asString(data.name),
          summary: asString(data.summary),
          goal: asString(data.goal),
          constraints: asString(data.constraints),
          notes: asString(data.notes),
          updated_at: new Date().toISOString(),
        };
        return state.profile;
      });
      return json(profile);
    }
    return json({ detail: "Not found" }, 404);
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  const { path } = await context.params;
  try {
    if (path[0] === "agents" && path[1] !== undefined && path[2] === undefined) {
      await mutateState((state) => archiveAgent(state, Number(path[1])));
      return new NextResponse(null, { status: 204 });
    }
    if (path[0] === "floors" && path[1] !== undefined && path[2] === undefined) {
      await mutateState((state) => deleteFloor(state, Number(path[1])));
      return new NextResponse(null, { status: 204 });
    }
    return json({ detail: "Not found" }, 404);
  } catch (error) {
    return failure(error);
  }
}
