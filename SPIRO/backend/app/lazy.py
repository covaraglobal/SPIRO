"""Import heavy libraries on first use, so sign-in pages do not wait for them."""
import importlib


class Lazy:
    def __init__(self, name):
        self._name = name

    def __getattr__(self, attr):
        return getattr(importlib.import_module(self._name), attr)
