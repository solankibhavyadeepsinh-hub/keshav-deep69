from app.config import settings
from app.database import init_db

if __name__ == "__main__":
    init_db()
    print(f"Initialized OptiAlign SQLite database at {settings.resolved_db_file}")
