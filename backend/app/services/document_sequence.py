from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ..extensions import db
from ..models import DocumentSequence


def next_document_sequence(key: str, first_candidate: int, candidate_exists) -> int:
    """Allocate a unique sequence value using an atomic database upsert.

    ``first_candidate`` preserves existing count-based numbering when upgrading an
    older database. The sequence row lock serializes allocations across workers.
    """
    dialect = db.engine.dialect.name
    insert = postgres_insert if dialect == "postgresql" else sqlite_insert
    statement = insert(DocumentSequence).values(
        key=key,
        next_value=first_candidate + 1,
    ).on_conflict_do_update(
        index_elements=[DocumentSequence.key],
        set_={"next_value": DocumentSequence.next_value + 1},
    )

    while True:
        db.session.execute(statement)
        next_value = db.session.query(DocumentSequence.next_value).filter_by(key=key).scalar()
        candidate = int(next_value) - 1
        if candidate > 0 and not candidate_exists(candidate):
            return candidate

