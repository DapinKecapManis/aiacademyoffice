from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import CommentAuthor, RunProvider, RunStatus, TaskMode, TaskStage, TaskStatus
from app.models.types import str_enum

if TYPE_CHECKING:
    from app.models.agent import Agent
    from app.models.delivery import Delivery


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (Index("ix_tasks_agent_status_position", "agent_id", "status", "position"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    agent_id: Mapped[int] = mapped_column(ForeignKey("agents.id", ondelete="RESTRICT"))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    status: Mapped[TaskStatus] = mapped_column(
        str_enum(TaskStatus, "task_status"),
        default=TaskStatus.QUEUED,
        server_default=TaskStatus.QUEUED,
    )
    stage: Mapped[TaskStage | None] = mapped_column(str_enum(TaskStage, "task_stage"))
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    mode: Mapped[str] = mapped_column(String(32), default=TaskMode.CREATE_FROM_SCRATCH, server_default=TaskMode.CREATE_FROM_SCRATCH)
    """How the director wants the paper produced: create from scratch, from materials, or an improvement."""

    terms: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    """Terminology the language stages must preserve (Terminology Manager); `if unsure, keep the original`."""

    agent: Mapped["Agent"] = relationship(back_populates="tasks")
    comments: Mapped[list["TaskComment"]] = relationship(
        back_populates="task", order_by="TaskComment.id", passive_deletes=True
    )
    runs: Mapped[list["Run"]] = relationship(
        back_populates="task", order_by="Run.id", passive_deletes=True
    )
    deliveries: Mapped[list["Delivery"]] = relationship(
        order_by="Delivery.id", passive_deletes=True, viewonly=True
    )


class TaskComment(Base):
    __tablename__ = "task_comments"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    author: Mapped[CommentAuthor] = mapped_column(str_enum(CommentAuthor, "comment_author"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    task: Mapped[Task] = relationship(back_populates="comments")


class Run(Base):
    """One stage of one attempt; `attempt` is the result version the run works towards."""

    __tablename__ = "runs"
    __table_args__ = (Index("ix_runs_task_attempt", "task_id", "attempt"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    stage: Mapped[TaskStage] = mapped_column(str_enum(TaskStage, "run_stage"))
    provider: Mapped[RunProvider] = mapped_column(str_enum(RunProvider, "run_provider"))
    model: Mapped[str | None] = mapped_column(String(200))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    status: Mapped[RunStatus] = mapped_column(
        str_enum(RunStatus, "run_status"),
        default=RunStatus.RUNNING,
        server_default=RunStatus.RUNNING,
    )
    error: Mapped[str | None] = mapped_column(Text)
    """The failure in English (API, logs); the interface shows `error_code` with `error_params` in its language."""
    error_code: Mapped[str | None] = mapped_column(String(64))
    error_params: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    output: Mapped[str] = mapped_column(Text, default="", server_default="")
    sources: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    activity: Mapped[list[dict[str, object]]] = mapped_column(JSONB, default=list, server_default="[]")
    """Web steps of the stage (searches, pages, job searches) as shown to the director."""
    jobs: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    """Vacancies found by the job tools in this stage (`app.jobs.report`), None when they were not used."""
    tokens_per_second: Mapped[float | None] = mapped_column(Float)
    attempt: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    task: Mapped[Task] = relationship(back_populates="runs")
