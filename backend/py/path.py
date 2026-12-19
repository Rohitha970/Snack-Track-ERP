# Minimal stub for the 'py' library used by pytest
# Provides a 'local' attribute referenced in _pytest.compat

def local(*args, **kwargs):
    """Return a dummy placeholder for py.path.local.
    The actual implementation is only needed for pytest's compatibility layer;
    returning None is sufficient for the import to succeed.
    """
    return None
