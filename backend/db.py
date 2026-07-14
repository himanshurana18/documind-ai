"""MongoDB client and shared collections."""
import os
from motor.motor_asyncio import AsyncIOMotorClient

mongo_url = os.environ["MONGO_URL"]
_client = AsyncIOMotorClient(mongo_url)
db = _client[os.environ["DB_NAME"]]

# Collections
users_col = db.users
sessions_col = db.user_sessions
workspaces_col = db.workspaces
members_col = db.workspace_members
documents_col = db.documents
chunks_col = db.document_chunks
chat_sessions_col = db.chat_sessions
chat_messages_col = db.chat_messages
analytics_col = db.analytics_events
