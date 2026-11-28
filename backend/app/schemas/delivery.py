from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.common import ORMModel


class DeliveryFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    label: str


class DeliveryRead(ORMModel):
    id: int
    task_id: int
    token: str
    status: str
    files: list[DeliveryFile]
    created_at: datetime
    expires_at: datetime
    delivered_at: datetime | None
    task_status: str
    task_stage: str | None = None
    manager_task_id: int


class DeliverySubmit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    description: str = ""
    mode: str = "create_from_scratch"
    terms: list[str] = []
