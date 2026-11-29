import pytest
import backend.services.security as security_module


@pytest.fixture(autouse=True)
def fast_pbkdf2_iterations(request, monkeypatch):
    """
    Use 1,000 PBKDF2 iterations in routine API/DB tests so password creation and
    login checks run fast, while preserving full 260,000-iteration coverage for
    test_password_hashing.
    """
    if request.node.name == "test_password_hashing":
        yield
        return

    monkeypatch.setattr(security_module, "HASH_ITERATIONS", 1000)
    yield
