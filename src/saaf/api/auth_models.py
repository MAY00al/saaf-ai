"""Request and response contracts for accounts, real farms and the collector workflow."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from saaf.accounts import Role, User
from saaf.accounts.models import Identifier, Name, Password
from saaf.collection.models import CollectionRequest

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class RegisterInput(Strict):
    name: Name
    identifier: Identifier  # phone or email; stored lower-cased without spaces
    password: Password
    role: Role = "farmer"
    organization: Text | None = None


class LoginInput(Strict):
    identifier: Identifier
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class AuthResult(BaseModel):
    token: str
    user: User


class RealFarmInput(Strict):
    """Owner-declared farm. The server assigns the ID and computes the residue estimate."""

    region: Text
    lat: Annotated[float, Field(ge=-90, le=90)]
    lon: Annotated[float, Field(ge=-180, le=180)]
    area_ha: Annotated[float, Field(gt=0)]
    palm_count: Annotated[int, Field(ge=0, le=10_000_000)]
    soil_sand_pct: Annotated[float, Field(ge=0, le=100)] | None = None
    soil_ph: Annotated[float, Field(ge=0, le=14)] | None = None
    irrigation_system: Text | None = None
    irrigation_water_saline: bool | None = None
    current_disposal: Text | None = None


class WeighInput(Strict):
    weight_kg: Annotated[int, Field(gt=0, le=10_000_000)]


class CollectorRequest(BaseModel):
    request: CollectionRequest
    region: str
    lat: float
    lon: float
    farm_simulated: bool
