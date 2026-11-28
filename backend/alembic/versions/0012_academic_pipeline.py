"""academic pipeline: task modes and the language / quality stages

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-28

Data: existing tasks keep their stage and get the default mode; the CHECK constraints of the stage enums
(tasks.task_stage, runs.run_stage) are re-created with the new values, and tasks gains a mode
(create_from_scratch | create_from_materials | improve_document).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | Sequence[str] | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TASK_STAGES: list[str] = [
    "plan",
    "research",
    "draft",
    "humanizer",
    "paraphraser",
    "language_editor",
    "document_formatter",
    "citation_specialist",
    "academic_reviewer",
    "self_check",
    "final_checker",
]


def upgrade() -> None:
    op.add_column("tasks", sa.Column("mode", sa.String(length=32), server_default="create_from_scratch", nullable=False))
    op.create_check_constraint(
        op.f("ck_tasks_task_mode"),
        "tasks",
        "mode IN ('create_from_scratch', 'create_from_materials', 'improve_document')",
    )
    op.drop_constraint(op.f("ck_tasks_task_stage"), "tasks", type_="check")
    op.create_check_constraint(
        op.f("ck_tasks_task_stage"),
        "tasks",
        "stage IN ('plan', 'research', 'draft', 'humanizer', 'paraphraser', 'language_editor', 'document_formatter', 'citation_specialist', 'academic_reviewer', 'self_check', 'final_checker')",
    )
    op.drop_constraint(op.f("ck_runs_run_stage"), "runs", type_="check")
    op.create_check_constraint(
        op.f("ck_runs_run_stage"),
        "runs",
        "stage IN ('plan', 'research', 'draft', 'humanizer', 'paraphraser', 'language_editor', 'document_formatter', 'citation_specialist', 'academic_reviewer', 'self_check', 'final_checker')",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_runs_run_stage"), "runs", type_="check")
    op.create_check_constraint(
        op.f("ck_runs_run_stage"),
        "runs",
        "stage IN ('plan', 'research', 'draft', 'self_check')",
    )
    op.drop_constraint(op.f("ck_tasks_task_stage"), "tasks", type_="check")
    op.create_check_constraint(
        op.f("ck_tasks_task_stage"),
        "tasks",
        "stage IN ('plan', 'research', 'draft', 'self_check')",
    )
    op.drop_constraint(op.f("ck_tasks_task_mode"), "tasks", type_="check")
    op.drop_column("tasks", "mode")
