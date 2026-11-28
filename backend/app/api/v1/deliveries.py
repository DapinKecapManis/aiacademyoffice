from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.delivery import service
from app.schemas.delivery import DeliveryFile, DeliveryRead
from app.schemas.task import TaskRead

router = APIRouter(prefix="/deliveries", tags=["deliveries"])


@router.post("", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def submit_task(
    title: str = Form(...),
    description: str = Form(""),
    mode: str = Form("create_from_scratch"),
    terms: str = Form(""),
    files: list[UploadFile] = File(default=[]),
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    terms_list = [term.strip() for term in terms.split(",") if term.strip()]
    task = await service.submit(
        db,
        title=title,
        description=description,
        mode=mode,
        terms=terms_list,
        uploads=files,
    )
    return TaskRead.model_validate(task)


@router.get("", response_model=list[DeliveryRead], status_code=status.HTTP_200_OK)
async def list_deliveries(db: AsyncSession = Depends(get_db)) -> list[DeliveryRead]:
    rows = await service.list_deliveries(db)
    return [
        DeliveryRead(
            id=delivery.id,
            task_id=delivery.task_id,
            token=delivery.token,
            status=service.effective_status(delivery, task),
            files=[DeliveryFile(**item) for item in delivery.files],
            created_at=delivery.created_at,
            expires_at=delivery.expires_at,
            delivered_at=delivery.delivered_at,
            task_status=str(task.status) if task else "done",
            task_stage=str(task.stage) if task and task.stage else None,
            manager_task_id=delivery.task_id,
        )
        for delivery, task in rows
    ]


@router.get("/{token}/download", status_code=status.HTTP_200_OK)
async def download_delivery(
    token: str,
    file: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Response:
    result = await service.download(db, token, file)
    return Response(
        content=result.data,
        media_type=result.content_type,
        headers={"Content-Disposition": f'attachment; filename="{result.name}"'},
    )
