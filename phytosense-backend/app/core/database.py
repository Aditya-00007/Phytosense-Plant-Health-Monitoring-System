import sqlite3
from contextlib import contextmanager
from app.core.config import DB_PATH


def init_db() -> None:
    """No local farmer tables are initialized; farmer data lives in Supabase."""
    return None


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
