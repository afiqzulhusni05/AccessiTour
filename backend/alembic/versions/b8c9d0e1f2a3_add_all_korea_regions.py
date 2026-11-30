"""add the rest of Korea's provinces and metropolitan cities to the region enum

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-11-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = 'b8c9d0e1f2a3'
down_revision: Union[str, Sequence[str], None] = 'a7b8c9d0e1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_REGIONS = (
    "DAEGU", "INCHEON", "GWANGJU", "DAEJEON", "ULSAN", "SEJONG", "GYEONGGI", "GANGWON",
    "CHUNGBUK", "CHUNGNAM", "JEONBUK", "JEONNAM", "GYEONGBUK", "GYEONGNAM",
)


def upgrade() -> None:
    """Upgrade schema."""
    # ALTER TYPE ... ADD VALUE can't run inside a transaction block on older PostgreSQL.
    with op.get_context().autocommit_block():
        for value in NEW_REGIONS:
            op.execute(f"ALTER TYPE region ADD VALUE IF NOT EXISTS '{value}'")


def downgrade() -> None:
    """PostgreSQL can't drop a value from an enum type; the extra values are left in place (they do no harm)."""
