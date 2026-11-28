import json
import mimetypes
import re
import shutil
import tempfile
import zipfile
from dataclasses import dataclass
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from typing import Any

from app.core.config import Settings

TEXT_SUFFIXES = frozenset({".txt", ".md", ".markdown"})
MAX_MATERIAL_CHARS = 40000


@dataclass(frozen=True)
class GeneratedFile:
    name: str
    label: str

    def as_dict(self) -> dict[str, str]:
        return {"name": self.name, "label": self.label}


def safe_name(name: str) -> str:
    base = Path(name.replace("\\", "/")).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned[:100] or "file"


class Workspace:
    def __init__(self, settings: Settings) -> None:
        root = Path(settings.delivery_root) if settings.delivery_root else Path(tempfile.gettempdir())
        self.root = (root / "ai-office-deliveries").resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.max_upload_bytes = settings.delivery_max_upload_bytes
        self.font_path = settings.delivery_font_path

    def task_dir(self, task_id: int) -> Path:
        return self.root / "tasks" / str(task_id)

    def materials_dir(self, task_id: int) -> Path:
        path = self.task_dir(task_id) / "materials"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def stage_dir(self, task_id: int, version: int, stage: str, run_id: int) -> Path:
        path = self.task_dir(task_id) / "stages" / f"v{version}" / safe_name(stage) / str(run_id)
        path.mkdir(parents=True, exist_ok=True)
        return path

    def results_dir(self, task_id: int) -> Path:
        path = self.task_dir(task_id) / "results"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def delivery_dir(self, task_id: int) -> Path:
        path = self.root / "deliveries" / str(task_id)
        path.mkdir(parents=True, exist_ok=True)
        return path

    def write_material(self, task_id: int, filename: str, data: bytes) -> str:
        if len(data) > self.max_upload_bytes:
            raise ValueError("upload_too_large")
        name = safe_name(filename)
        path = self.materials_dir(task_id) / name
        path.write_bytes(data)
        return name

    def material_text(self, task_id: int) -> str:
        directory = self.materials_dir(task_id)
        parts: list[str] = []
        for path in sorted(p for p in directory.iterdir() if p.is_file()):
            parts.append(f"## Material: {path.name}\n{_read_material(path)}")
        return "\n\n".join(parts)[:MAX_MATERIAL_CHARS]

    def write_stage(
        self,
        task_id: int,
        version: int,
        stage: str,
        run_id: int,
        text: str,
        sources: list[str] | None = None,
        jobs: dict[str, object] | None = None,
    ) -> None:
        directory = self.stage_dir(task_id, version, stage, run_id)
        (directory / "output.md").write_text(text, encoding="utf-8")
        (directory / "sources.json").write_text(json.dumps(list(sources or []), ensure_ascii=False), encoding="utf-8")
        (directory / "jobs.json").write_text(json.dumps(jobs or {}, ensure_ascii=False), encoding="utf-8")

    def read_stage_text(self, task_id: int, version: int, stage: str, run_id: int) -> str:
        path = self.stage_dir(task_id, version, stage, run_id) / "output.md"
        return path.read_text(encoding="utf-8") if path.is_file() else ""

    def read_stage_sources(self, task_id: int, version: int, stage: str, run_id: int) -> list[str]:
        data = _read_json(self.stage_dir(task_id, version, stage, run_id) / "sources.json", [])
        return list(data) if isinstance(data, list) else []

    def read_stage_jobs(self, task_id: int, version: int, stage: str, run_id: int) -> dict[str, object] | None:
        data = _read_json(self.stage_dir(task_id, version, stage, run_id) / "jobs.json", None)
        return data if isinstance(data, dict) and data else None

    def write_result(
        self,
        task_id: int,
        version: int,
        text: str,
        sources: list[str],
        jobs: dict[str, object] | None,
    ) -> None:
        self.write_stage(task_id, version, "result", -version, text, sources, jobs)
        destination = self.results_dir(task_id) / f"v{version}.json"
        destination.write_text(
            json.dumps({"version": version, "text": text, "sources": sources, "jobs": jobs}, ensure_ascii=False),
            encoding="utf-8",
        )

    def result_versions(self, task_id: int) -> list[int]:
        return sorted(
            int(match.group(1))
            for path in self.results_dir(task_id).glob("v*.json")
            if (match := re.fullmatch(r"v(\d+)\.json", path.name))
        )

    def latest_version(self, task_id: int) -> int | None:
        versions = self.result_versions(task_id)
        return max(versions) if versions else None

    def read_result(self, task_id: int, version: int | None = None) -> dict[str, Any] | None:
        chosen = version or self.latest_version(task_id)
        if chosen is None:
            return None
        data = _read_json(self.results_dir(task_id) / f"v{chosen}.json", None)
        return data if isinstance(data, dict) else None

    def generate(self, task_id: int, version: int, title: str) -> list[GeneratedFile]:
        result = self.read_result(task_id, version)
        if result is None:
            return []
        text = str(result.get("text") or "")
        sources = [str(url) for url in (result.get("sources") or [])]
        jobs = result.get("jobs")
        document = _assemble_document(title, text, sources, jobs)
        slug = safe_name(title).replace("_", "-")[:60] or "document"
        directory = self.delivery_dir(task_id)
        generated: list[GeneratedFile] = []
        markdown = directory / f"{slug}-v{version}.md"
        plain = directory / f"{slug}-v{version}.txt"
        docx = directory / f"{slug}-v{version}.docx"
        pdf = directory / f"{slug}-v{version}.pdf"
        markdown.write_text(document, encoding="utf-8")
        plain.write_text(document, encoding="utf-8")
        _write_docx(docx, title, text, sources)
        _write_pdf(pdf, document, self.font_path)
        for path in (docx, pdf, plain, markdown):
            generated.append(GeneratedFile(path.name, _label_for(path.suffix)))
        return generated

    def read_file(self, task_id: int, name: str) -> bytes | None:
        path = self.delivery_dir(task_id) / safe_name(name)
        return path.read_bytes() if path.is_file() else None

    def zip_files(self, task_id: int, names: list[str]) -> bytes:
        buffer = BytesIO()
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name in names:
                data = self.read_file(task_id, name)
                if data is not None:
                    archive.writestr(safe_name(name), data)
        return buffer.getvalue()

    def clear(self, task_id: int) -> None:
        shutil.rmtree(self.task_dir(task_id), ignore_errors=True)
        shutil.rmtree(self.delivery_dir(task_id), ignore_errors=True)

    def clear_all(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)
        self.root.mkdir(parents=True, exist_ok=True)


def _read_json(path: Path, fallback: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return fallback


def _read_material(path: Path) -> str:
    suffix = path.suffix.lower()
    try:
        if suffix in TEXT_SUFFIXES:
            return path.read_text(encoding="utf-8", errors="replace")[:MAX_MATERIAL_CHARS]
        if suffix == ".docx":
            from docx import Document

            document = Document(str(path))
            lines = [p.text for p in document.paragraphs]
            for table in document.tables:
                lines.extend(" | ".join(cell.text for cell in row.cells) for row in table.rows)
            return "\n".join(lines)[:MAX_MATERIAL_CHARS]
        if suffix == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(str(path))
            return "\n".join(page.extract_text() or "" for page in reader.pages)[:MAX_MATERIAL_CHARS]
    except Exception:
        return f"[Could not read {path.name}]"
    return f"[Unsupported material: {path.name}]"


def _assemble_document(title: str, text: str, sources: list[str], jobs: dict[str, object] | None) -> str:
    parts = [f"# {title}", "", text.strip()]
    if sources:
        parts.extend(["", "## Sources", *[f"[{i}] {url}" for i, url in enumerate(sources, 1)]])
    if jobs:
        parts.extend(["", "## Job search notes", json.dumps(jobs, ensure_ascii=False, indent=2)])
    return "\n".join(parts)


def _write_docx(path: Path, title: str, text: str, sources: list[str]) -> None:
    from docx import Document

    document = Document()
    document.add_heading(title, 0)
    for raw in text.splitlines():
        line = raw.rstrip()
        if line.startswith("### "):
            document.add_heading(line[4:], 3)
        elif line.startswith("## "):
            document.add_heading(line[3:], 2)
        elif line.startswith("# "):
            document.add_heading(line[2:], 1)
        elif line.startswith(("- ", "* ")):
            document.add_paragraph(line[2:], style="List Bullet")
        else:
            document.add_paragraph(line)
    if sources:
        document.add_heading("Sources", 2)
        for i, url in enumerate(sources, 1):
            document.add_paragraph(f"[{i}] {url}")
    document.save(str(path))


def _write_pdf(path: Path, text: str, font_path: str) -> None:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen import canvas

    font = "Helvetica"
    if font_path and Path(font_path).is_file():
        try:
            pdfmetrics.registerFont(TTFont("OfficeFont", font_path))
            font = "OfficeFont"
        except Exception:
            font = "Helvetica"
    page = canvas.Canvas(str(path), pagesize=A4)
    width, height = A4
    y = height - 56
    page.setFont(font, 10)
    for raw in text.splitlines():
        line = raw.rstrip()
        wrapped = _wrap(line, font, 10, width - 80) or [""]
        for piece in wrapped:
            if y < 48:
                page.showPage()
                page.setFont(font, 10)
                y = height - 56
            page.drawString(40, y, piece)
            y -= 14
    page.save()


def _wrap(text: str, font: str, size: float, max_width: float) -> list[str]:
    from reportlab.pdfbase import pdfmetrics

    words = text.split(" ")
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and pdfmetrics.stringWidth(candidate, font, size) > max_width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def _label_for(suffix: str) -> str:
    return {
        ".docx": "Word",
        ".pdf": "PDF",
        ".txt": "Text",
        ".md": "Markdown",
    }.get(suffix, suffix.lstrip(".").upper())


def media_type(name: str) -> str:
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


@lru_cache
def get_workspace() -> Workspace:
    return Workspace(get_settings())
