from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import CommentAuthor, RunProvider, RunStatus, TaskMode, TaskStage, TaskStatus
from app.schemas.common import NonEmptyStr, ORMModel
from app.schemas.delivery import DeliveryRead


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent_id: int
    title: NonEmptyStr = Field(max_length=300)
    description: str = ""
    mode: TaskMode = TaskMode.CREATE_FROM_SCRATCH
    """How the director wants the paper produced."""
    terms: list[str] = []


class CommentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: NonEmptyStr


class TaskRead(ORMModel):
    id: int
    agent_id: int
    title: str
    description: str
    status: TaskStatus
    stage: TaskStage | None
    position: int
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    mode: TaskMode = TaskMode.CREATE_FROM_SCRATCH
    terms: list[str] = []


class CommentRead(ORMModel):
    id: int
    author: CommentAuthor
    body: str
    created_at: datetime


class RunRead(ORMModel):
    id: int
    stage: TaskStage
    attempt: int
    provider: RunProvider
    model: str | None
    input_tokens: int
    output_tokens: int
    status: RunStatus
    error: str | None
    """In English; `error_code` + `error_params` let the interface show it in the chosen language."""
    error_code: str | None = None
    error_params: dict[str, object] | None = None
    output: str
    sources: list[str]
    activity: list[dict[str, object]]
    jobs: dict[str, object] | None
    tokens_per_second: float | None
    started_at: datetime
    finished_at: datetime | None


class TaskDetail(TaskRead):
    comments: list[CommentRead]
    runs: list[RunRead]
    deliveries: list[DeliveryRead]
