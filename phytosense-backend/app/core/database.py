import sqlite3
from contextlib import contextmanager
from app.core.config import DB_PATH


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                farm_location TEXT NOT NULL DEFAULT '',
                farm_size TEXT NOT NULL DEFAULT '',
                farming_type TEXT NOT NULL DEFAULT 'Conventional',
                irrigation TEXT NOT NULL DEFAULT 'Drip',
                water_availability TEXT NOT NULL DEFAULT 'Medium',
                income TEXT NOT NULL DEFAULT '',
                primary_crops TEXT NOT NULL DEFAULT 'Tomato',
                secondary_crops TEXT NOT NULL DEFAULT '',
                receive_weather_alerts INTEGER NOT NULL DEFAULT 1,
                preferred_language TEXT NOT NULL DEFAULT 'English',
                last_updated TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS community_posts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                author TEXT NOT NULL,
                crop TEXT NOT NULL DEFAULT 'Tomato',
                text TEXT NOT NULL,
                likes INTEGER NOT NULL DEFAULT 0,
                comments INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS soil_profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT 'default',
                name TEXT NOT NULL,
                moisture REAL NOT NULL DEFAULT 50.0,
                color_index REAL NOT NULL DEFAULT 0.3,
                soil_type TEXT NOT NULL DEFAULT 'Loamy',
                sand_percent REAL NOT NULL DEFAULT 40.0,
                soil_age_days INTEGER NOT NULL DEFAULT 30,
                ph REAL,
                compost_last_used TEXT NOT NULL DEFAULT '1-3 months ago',
                location TEXT NOT NULL DEFAULT '',
                is_implicit INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scan_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT 'default',
                crop TEXT NOT NULL,
                disease TEXT NOT NULL,
                pest TEXT NOT NULL DEFAULT 'Healthy',
                nutrient TEXT NOT NULL DEFAULT 'Healthy',
                overall_status TEXT NOT NULL,
                soil_profile_id INTEGER,
                language TEXT NOT NULL DEFAULT 'en',
                summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        cols = {row[1] for row in conn.execute("PRAGMA table_info(soil_profiles)").fetchall()}
        if "compost_last_used" not in cols:
            conn.execute("ALTER TABLE soil_profiles ADD COLUMN compost_last_used TEXT NOT NULL DEFAULT '1-3 months ago'")

        post_count = conn.execute("SELECT COUNT(*) FROM community_posts").fetchone()[0]
        if post_count == 0:
            import time

            now_ms = int(time.time() * 1000)
            conn.executemany(
                "INSERT INTO community_posts (author, crop, text, likes, comments, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                [
                    ("Farmer123", "Tomato", "Has anyone faced Early Blight on tomato plants? Mancozeb + removing lower leaves helped.", 12, 5, now_ms - 7200_000),
                    ("GreenFields", "Tomato", "Keep proper spacing and water at the base in the morning to reduce fungal infections.", 8, 1, now_ms - 86400_000),
                ],
            )


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()
