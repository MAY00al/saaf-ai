from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

Role = Literal["farmer", "collector"]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=120)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]


class User(BaseModel):
    model_config = ConfigDict(frozen=True)

    user_id: str
    name: str
    identifier: str
    role: Role
    organization: str | None = None
    created_at: datetime
