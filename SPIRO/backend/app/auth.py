"""Verify Firebase ID tokens against Google's public certificates."""
import time

import jwt
import requests
from cryptography.x509 import load_pem_x509_certificate

from . import config

CERT_URL = ("https://www.googleapis.com/robot/v1/metadata/x509/"
            "securetoken@system.gserviceaccount.com")
_cache = {"keys": {}, "expires": 0.0}


class AuthError(Exception):
    pass


def _public_keys():
    if time.time() >= _cache["expires"]:
        res = requests.get(CERT_URL, timeout=10)
        res.raise_for_status()
        _cache["keys"] = {
            kid: load_pem_x509_certificate(pem.encode()).public_key()
            for kid, pem in res.json().items()
        }
        _cache["expires"] = time.time() + 3600
    return _cache["keys"]


def verify_firebase_token(token):
    project = config.env("FIREBASE_PROJECT_ID")
    if not project:
        raise AuthError("Firebase is not configured on the server")
    try:
        kid = jwt.get_unverified_header(token).get("kid")
        key = _public_keys().get(kid)
        if key is None:
            raise AuthError("Unknown signing key")
        claims = jwt.decode(
            token, key, algorithms=["RS256"], audience=project,
            issuer=f"https://securetoken.google.com/{project}",
            options={"require": ["exp", "iat", "sub"]})
    except (jwt.PyJWTError, requests.RequestException) as exc:
        raise AuthError("Invalid or expired sign-in") from exc
    if not claims.get("sub"):
        raise AuthError("Invalid sign-in")
    return {"uid": claims["sub"], "email": claims.get("email", "").lower(),
            "email_verified": bool(claims.get("email_verified")),
            "name": claims.get("name") or claims.get("email", "").split("@")[0], "photo": claims.get("picture", ""),
            "provider": claims.get("firebase", {}).get("sign_in_provider", "unknown")}


def identify(token, client_host):
    """Dev tokens ('dev:email') work only with DEV_AUTH=1 and from this machine."""
    if token.startswith("dev:"):
        if config.env("DEV_AUTH") != "1" or client_host not in ("127.0.0.1", "::1"):
            raise AuthError("Demo sign-in is disabled")
        email = token[4:].strip().lower()
        return {"uid": "dev-" + email, "email": email, "email_verified": True,
                "name": email.split("@")[0].title(), "photo": "", "provider": "demo"}
    return verify_firebase_token(token)


def is_admin(identity):
    return identity["email_verified"] and identity["email"] in config.admin_emails()
