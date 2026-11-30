"""Tests for changing your own name (PATCH /api/v1/users/me), without a database.

Run from the backend folder:  pytest -v
"""

from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.routers.users import update_me
from app.schemas.user import UserUpdate


class FakeSession:
    def __init__(self):
        self.commits = 0

    def commit(self):
        self.commits += 1

    def refresh(self, _obj):
        pass


def test_name_is_trimmed_and_spaces_collapsed():
    assert UserUpdate(full_name="  Hana   Moonlight ").full_name == "Hana Moonlight"


@pytest.mark.parametrize("bad", ["", "   ", "x" * 101])
def test_empty_or_too_long_names_are_refused(bad):
    with pytest.raises(ValidationError):
        UserUpdate(full_name=bad)


def test_only_the_name_can_be_changed():
    with pytest.raises(ValidationError):
        UserUpdate()  # the name is required
    assert set(UserUpdate.model_fields) == {"full_name"}  # no email or role


def test_update_me_saves_the_new_name():
    user = SimpleNamespace(id=1, email="a@example.com", full_name="Old Name", role="tourist")
    db = FakeSession()
    out = update_me(UserUpdate(full_name="New Name"), current_user=user, db=db)
    assert out is user and user.full_name == "New Name" and db.commits == 1
