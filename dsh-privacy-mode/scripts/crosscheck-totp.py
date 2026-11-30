"""Independent cross-check for the authenticator-app (TOTP) support.

The plugin computes codes with node:crypto; this script recomputes the same vectors with
Python's own HMAC, base32 and truncation, so a mistake in either implementation shows up
as a mismatch instead of agreeing with itself.

    python scripts/crosscheck-totp.py [path/to/totp-vectors.json]

Exit code 0 means every vector matched.
"""
import base64
import hashlib
import hmac
import json
import os
import struct
import sys

ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'


def b32decode(text: str) -> bytes:
    """RFC 4648 base32: case-insensitive, spaces and '=' padding tolerated."""
    text = ''.join(text.split()).upper().rstrip('=')
    bits = 0
    value = 0
    out = bytearray()
    for char in text:
        index = ALPHABET.index(char)
        value = (value << 5) | index
        bits += 5
        if bits >= 8:
            bits -= 8
            out.append((value >> bits) & 0xFF)
    return bytes(out)


def code_for(secret: str, counter: int, digits: int) -> str:
    """RFC 4226 HOTP: HMAC-SHA1, dynamic truncation, zero padded."""
    digest = hmac.new(b32decode(secret), struct.pack('>Q', counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    binary = struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(binary % (10 ** digits)).zfill(digits)


def main(argv: list[str]) -> int:
    path = argv[1] if len(argv) > 1 else os.path.join(os.path.dirname(__file__), 'totp-vectors.json')
    with open(path, encoding='utf-8') as handle:
        vectors = json.load(handle)

    mismatches = []
    for item in vectors:
        step = item['atSeconds'] // item['stepSeconds']
        expected = code_for(item['secret'], step, item['digits'])
        if expected != item['code']:
            mismatches.append((item, expected))

    print(f'vectors: {len(vectors)}')
    if mismatches:
        print(f'MISMATCH: {len(mismatches)}')
        for item, expected in mismatches[:5]:
            print(f"  secret={item['secret']} t={item['atSeconds']} node={item['code']} python={expected}")
        return 1
    print('MATCH: an independent HMAC-SHA1 implementation produces every code')
    return 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv))
