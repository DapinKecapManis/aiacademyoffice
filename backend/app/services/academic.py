"""The academic pipeline: which stages a working mode runs, who owns each stage and how terminology is kept."""

from dataclasses import dataclass

from app.models.enums import TaskMode, TaskStage


@dataclass(frozen=True)
class Division:
    key: str
    name: str
    agents: tuple[str, ...]


@dataclass(frozen=True)
class StagePolicy:
    stage: TaskStage
    division: str
    skill: str | None = None
    preserves_terms: bool = False


ACADEMIC_DIVISIONS: tuple[Division, ...] = (
    Division("executive", "Executive", ("ceo", "academic_manager")),
    Division("research", "Research", ("researcher", "literature_analyst")),
    Division("writing", "Writing", ("academic_writer", "content_developer")),
    Division("language", "Language", ("humanizer", "paraphraser", "language_editor")),
    Division("document", "Document", ("document_formatter", "citation_specialist")),
    Division("quality", "Quality", ("academic_reviewer", "final_checker")),
)

STAGE_POLICY: dict[TaskStage, StagePolicy] = {
    TaskStage.PLAN: StagePolicy(TaskStage.PLAN, "executive"),
    TaskStage.RESEARCH: StagePolicy(TaskStage.RESEARCH, "research"),
    TaskStage.DRAFT: StagePolicy(TaskStage.DRAFT, "writing", skill="anti-ai-writer", preserves_terms=True),
    TaskStage.HUMANIZER: StagePolicy(TaskStage.HUMANIZER, "language", skill="humanizer", preserves_terms=True),
    TaskStage.PARAPHRASER: StagePolicy(TaskStage.PARAPHRASER, "language", skill="paraphraser", preserves_terms=True),
    TaskStage.LANGUAGE_EDITOR: StagePolicy(TaskStage.LANGUAGE_EDITOR, "language", preserves_terms=True),
    TaskStage.DOCUMENT_FORMATTER: StagePolicy(TaskStage.DOCUMENT_FORMATTER, "document"),
    TaskStage.CITATION_SPECIALIST: StagePolicy(TaskStage.CITATION_SPECIALIST, "document"),
    TaskStage.ACADEMIC_REVIEWER: StagePolicy(TaskStage.ACADEMIC_REVIEWER, "quality"),
    TaskStage.SELF_CHECK: StagePolicy(TaskStage.SELF_CHECK, "quality"),
    TaskStage.FINAL_CHECKER: StagePolicy(TaskStage.FINAL_CHECKER, "quality"),
}

MODES: dict[TaskMode, tuple[TaskStage, ...]] = {
    TaskMode.CREATE_FROM_SCRATCH: (
        TaskStage.PLAN,
        TaskStage.RESEARCH,
        TaskStage.DRAFT,
        TaskStage.HUMANIZER,
        TaskStage.PARAPHRASER,
        TaskStage.LANGUAGE_EDITOR,
        TaskStage.SELF_CHECK,
        TaskStage.FINAL_CHECKER,
    ),
    TaskMode.CREATE_FROM_MATERIALS: (
        TaskStage.DRAFT,
        TaskStage.HUMANIZER,
        TaskStage.PARAPHRASER,
        TaskStage.LANGUAGE_EDITOR,
        TaskStage.SELF_CHECK,
        TaskStage.FINAL_CHECKER,
    ),
    TaskMode.IMPROVE_DOCUMENT: (
        TaskStage.DRAFT,
        TaskStage.HUMANIZER,
        TaskStage.PARAPHRASER,
        TaskStage.LANGUAGE_EDITOR,
        TaskStage.DOCUMENT_FORMATTER,
        TaskStage.CITATION_SPECIALIST,
        TaskStage.ACADEMIC_REVIEWER,
        TaskStage.SELF_CHECK,
        TaskStage.FINAL_CHECKER,
    ),
}

SKILLS: dict[str, str] = {
    "humanizer": "skills/humanizer/SKILL.md",
    "paraphraser": "skills/paraphraser/SKILL.md",
    "anti-ai-writer": "skills/anti-ai-writer/SKILL.md",
}


def stages_for(mode: TaskMode) -> tuple[TaskStage, ...]:
    """The stage chain of a working mode (the version-dependent part lives in the task rules)."""
    return MODES[mode]


def division_of(stage: TaskStage) -> str:
    """The division that owns the stage, as shown in the director's delegation view."""
    return STAGE_POLICY[stage].division


def owns_skill(stage: TaskStage) -> str | None:
    """The Claude skill the stage runs, or None when the stage has no skill of its own."""
    return STAGE_POLICY[stage].skill


def preserves_terms(stage: TaskStage) -> bool:
    """Whether the stage may rewrite general sentences but must keep registered academic terms."""
    return STAGE_POLICY[stage].preserves_terms


def terminology_directive(terms: tuple[str, ...] | list[str]) -> str:
    """The mandatory instruction of the language stages: keep the registered academic terms, keep the
    original form when unsure."""
    cleaned = [term.strip() for term in terms if term and term.strip()]
    if not cleaned:
        return ""
    kept = "\n".join(f"- {term}" for term in cleaned)
    return (
        "# Terminology\n"
        "The following academic terms are registered for this task and must be preserved exactly as written "
        "(theory names, method names, concept names, variables, quotes, citations, years, DOIs):\n"
        f"{kept}\n"
        "A language stage may fix the general wording, but never replaces a registered term with a synonym and "
        "keeps the original form when unsure."
    )
