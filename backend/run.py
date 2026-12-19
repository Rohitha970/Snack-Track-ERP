from app import create_app
from app.seed import initialize_database
import os

app = create_app()
initialize_database(app)

if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")), debug=debug, threaded=True)
