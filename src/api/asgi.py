"""Default ASGI application for servers that own the classroom runtime."""

from .app import create_app

app = create_app()
