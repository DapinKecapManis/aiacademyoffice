import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import UploadFile
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.delivery.workspace import Workspace, get_workspace, media_type, safe_name
from app.events import publish_delivery, publish_task
from app.models import Agent, Delivery, Task
from app.models.enums import TaskMode, TaskStatus
from app.services.errors import ConflictError, NotFoundError, ValidationFailedError

RECEIVED = "received"
ASSIGNED = "assigned"
ANALYZING = "analyzing"
IN_PROGRESS = "in_progress"
REVIEWING = "reviewing"
FINALIZING = "finalizing"
READY = "ready"
DELIVERED = "delivered"
EXPIRED = "expired"
FAILED = "failed"

TASK_STATUS_MAP: dict[str, str] = {
    TaskStatus.QUEUED: ASSIGNED,
    TaskStatus.IN_PROGRESS: IN_PROGRESS,
    TaskStatus.NEEDS_REVIEW: REVIEWING,
    TaskStatus.CHANGES_REQUESTED: IN_PROGRESS,
    TaskStatus.PAUSED: ASSIGNED,
    TaskStatus.FAILED: FAILED,
}


@dataclass(frozen=True)
class Download:
    name: str
    data: bytes
    content_type: str


def now() -> datetime:
    return datetime.now(UTC)


async def _resolve_roles(session: AsyncSession, ceo_key: str, manager_key: str) -> tuple[Agent, Agent]:
    agents = (
        await session.scalars(
            select(Agent)
            .where(Agent.archived_at.is_(None))
            .order_by(Agent.floor_id, Agent.desk_index)
        )
    ).all()
    if not agents:
        raise ValidationFailedError("no_active_agents")
    ceo = next((a for a in agents if a.role_key == ceo_key), agents[0])
    manager = next((a for a in agents if a.role_key == manager_key), None)
    if manager is None:
        manager = next((a for a in agents if a.id != ceo.id), ceo)
    return ceo, manager


async def submit(
    session: AsyncSession,
    *,
    title: str,
    description: str,
    mode: str,
    terms: list[str],
    uploads: list[UploadFile],
    workspace: Workspace | None = None,
) -> Task:
    settings = get_settings()
    store = workspace or get_workspace()
    ceo, manager = await _resolve_roles(session, settings.delivery_ceo_role_key, settings.delivery_manager_role_key)
    if len(uploads) > settings.delivery_max_files:
        raise ValidationFailedError("too_many_files")
    try:
        chosen_mode = TaskMode(mode)
    except ValueError:
        chosen_mode = TaskMode.CREATE_FROM_SCRATCH
    last = await session.scalar(select(func.max(Task.position)).where(Task.agent_id == manager.id))
    assignment = f"CEO assignment for {ceo.title} ({ceo.name}). {description}".strip()
    task = Task(
        agent_id=manager.id,
        title=title,
        description=assignment,
        status=TaskStatus.QUEUED,
        position=(last or 0) + 1,
        mode=chosen_mode,
        terms=[str(term) for term in terms],
    )
    session.add(task)
    await session.flush()
    for upload in uploads:
        data = await upload.read(settings.delivery_max_upload_bytes + 1)
        try:
            store.write_material(task.id, upload.filename or "material", data)
        except ValueError as exc:
            raise ValidationFailedError(str(exc)) from None
    await session.commit()
    await session.refresh(task)
    publish_task(task)
    publish_delivery(task.id, ceo.id, RECEIVED)
    return task


async def create_for_task(session: AsyncSession, task_id: int, workspace: Workspace | None = None) -> Delivery | None:
    settings = get_settings()
    store = workspace or get_workspace()
    existing = await session.scalar(select(Delivery).where(Delivery.task_id == task_id))
    if existing is not None:
        return existing
    version = store.latest_version(task_id)
    if version is None:
        return None
    task = await session.get(Task, task_id)
    if task is None:
        return None
    files = store.generate(task_id, version, task.title)
    if not files:
        return None
    moment = now()
    delivery = Delivery(
        task_id=task_id,
        token=secrets.token_urlsafe(32),
        status=READY,
        files=[item.as_dict() for item in files],
        created_at=moment,
        expires_at=moment + timedelta(seconds=settings.delivery_ttl_seconds),
    )
    session.add(delivery)
    await session.commit()
    await session.refresh(delivery)
    publish_delivery(task_id, task.agent_id, READY)
    return delivery


def effective_status(delivery: Delivery, task: Task | None) -> str:
    if delivery.status == READY and delivery.expires_at < now():
        return EXPIRED
    if delivery.status != READY or task is None:
        return delivery.status
    if task.status in (TaskStatus.DONE,):
        return READY
    if task.stage in ("document_formatter", "academic_reviewer", "self_check", "final_checker"):
        return FINALIZING
    return TASK_STATUS_MAP.get(task.status, delivery.status)


async def list_deliveries(session: AsyncSession) -> list[tuple[Delivery, Task | None]]:
    rows = (
        await session.scalars(select(Delivery).order_by(Delivery.id.desc()))
    ).all()
    tasks = (
        await session.scalars(select(Task).where(Task.id.in_([row.task_id for row in rows])))
    ).all() if rows else []
    by_id = {task.id: task for task in tasks}
    return [(row, by_id.get(row.task_id)) for row in rows]


async def download(
    session: AsyncSession, token: str, file_name: str | None, workspace: Workspace | None = None
) -> Download:
    store = workspace or get_workspace()
    delivery = await session.scalar(select(Delivery).where(Delivery.token == token))
    if delivery is None:
        raise NotFoundError("Delivery not found")
    if delivery.status == EXPIRED or delivery.expires_at < now():
        await discard(session, delivery.task_id, store)
        await session.commit()
        raise ConflictError("Delivery has expired")
    task = await session.get(Task, delivery.task_id)
    names = [str(item.get("name")) for item in delivery.files]
    if file_name:
        requested = safe_name(file_name)
        if requested not in names:
            raise NotFoundError("File not found")
        data = store.read_file(delivery.task_id, requested)
        name = requested
    else:
        data = store.zip_files(delivery.task_id, names)
        name = f"ai-office-delivery-{delivery.task_id}.zip"
    if data is None:
        raise NotFoundError("File not found")
    delivery.status = DELIVERED
    delivery.delivered_at = now()
    agent_id = task.agent_id if task else 0
    task_id = delivery.task_id
    await session.execute(delete(Task).where(Task.id == task_id))
    await session.commit()
    store.clear(task_id)
    publish_delivery(task_id, agent_id, DELIVERED)
    return Download(name=name, data=data, content_type=media_type(name))


async def discard(session: AsyncSession, task_id: int, workspace: Workspace | None = None) -> None:
    store = workspace or get_workspace()
    await session.execute(delete(Delivery).where(Delivery.task_id == task_id))
    store.clear(task_id)


async def sweep_expired(session: AsyncSession, workspace: Workspace | None = None) -> int:
    store = workspace or get_workspace()
    rows = (
        await session.scalars(select(Delivery).where(Delivery.status == READY, Delivery.expires_at < now()))
    ).all()
    for delivery in rows:
        task = await session.get(Task, delivery.task_id)
        delivery.status = EXPIRED
        store.clear(delivery.task_id)
        await session.execute(delete(Task).where(Task.id == delivery.task_id))
        if task is not None:
            publish_delivery(delivery.task_id, task.agent_id, EXPIRED)
    if rows:
        await session.commit()
    return len(rows)
