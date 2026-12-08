# PeerChat security (P2P)

## Threat model

- Compromised peer / stolen SQLite must not reveal **other users’** plaintext without keys (messages remain E2E).
- LAN attacker must not read/forge chats without breaking TLS pin + message E2E.
- No central admin dump of all messages (there is no central DB).

Corporate LAN / firewall deployments treat the main risks as: bad installers, rubber-stamped Trust, and machines off the internal network (guest Wi‑Fi). Internet-facing exposure is out of scope when the app stays on corp VLAN/VPN.

## Controls

- [x] X25519 wraps + Ed25519 signatures + AES-256-GCM (**messages** / group keys)
- [x] Per-peer TLS TOFU (SHA-256 fingerprint pin) — encrypts all peer HTTP including file bytes in transit
- [x] Inbound `/v1/deliver` rejects signed messages that fail Ed25519 against known peer keys (active or pending)
- [x] Identity private keys in Tauri store (not uploaded)
- [x] **Files:** plaintext staging (`file_crypto_v` ≥ 3) — no AES-to-disk (corp LAN; reduces AV ransomware false positives). Legacy AES file transfers (`file_crypto_v` 1–2) can still be opened.
- [x] Outbox holds message ciphertext only

## Corporate deployment (necessary)

1. **Trusted installer channel** — distribute `PeerChat-Setup-*` / `.deb` only from an internal share or approved IT package. Do not pull installers from random links (Windows builds may be unsigned → SmartScreen warnings are expected).
2. **Fingerprint Trust** — on first contact (and on “New keys”), users should compare TLS (and identity) fingerprints out of band (desk / phone) before Accept. Settings → Cryptographic Fingerprints shows your values.
3. **Stay on corp LAN/VPN** — keep UDP 41234 and TCP 9876+ on the internal network; avoid guest/public Wi‑Fi. Settings warns if the detected address does not look private.

## SOC / AV allowlist (false-positive notes)

PeerChat is a LAN messenger. **New file transfers do not AES-encrypt user files on disk**; chunks under AppData `staging\` are plaintext copies for peer pull. Transport privacy is **peer TLS**. Behavioral AV may still watch bulk file copy + network serve — allowlist by path/hash if needed.

It is **not** ransomware: originals are not overwritten, user folders are not mass-encrypted, and there is no ransom demand.

### Expected process / network

| Item | Value |
|------|--------|
| Process | `PeerChat.exe` (install under `%LOCALAPPDATA%\Programs\PeerChat\` or NSIS dir) |
| Discovery | UDP **41234** |
| Peer TLS API | TCP **9876–9899** (default 9876; per-user configurable) |
| Firewall helper | Shipped `Configure-PeerChat-Firewall.ps1` next to the exe (or under `resources/`). Elevates only on user consent. **Does not** write generated scripts into `%TEMP%`. |
| Firewall profiles | **domain + private only** (not public) |

Prefer IT-managed GPO/Intune firewall rules when possible; the helper is for per-user installs.

### Expected AppData paths

Under the Tauri app data dir (typically `%LOCALAPPDATA%\com.peerchat.app\`):

| Path | Purpose |
|------|---------|
| `staging\<file_id>\` | Outbound file chunks (`.chunk` / `.nonce=plain`) — plaintext for `file_crypto_v` ≥ 3 |
| `incoming\*.peerchat-download` | Partial inbound downloads before rename into Downloads |
| `staging\PURPOSE.txt` / `incoming\PURPOSE.txt` | Human-readable “this is PeerChat transfer data” marker |
| `captures\` | Screenshot & Annotate temps |

Sender **reads** the user’s source file and writes staging copies only under `staging\`. `delete_local_file_copy` only removes files under PeerChat-owned roots (downloads / app data), never arbitrary Documents paths.

### Allowlist guidance

1. Allowlist by install path and/or file hash from your trusted distribution channel.
2. Allow outbound/inbound for the ports above on domain/private profiles.
3. Treat AppData `staging` / `incoming` + TLS file pull as **known LAN file-share behavior**, not ransomware.
4. Unsigned builds lower reputation scores — code signing (when available) further reduces SmartScreen/AV noise; until then, distribute only from the internal share.

## Limits

- File contents on disk in staging are readable to anyone with access to that AppData (rely on OS ACLs + corp disk encryption).
- Metadata visible to peers you chat with (who, when).
- Malicious peers can refuse delivery or serve bad chunks — verify fingerprints out-of-band.
- Distribute installers from a trusted channel.
- Optional hardenings (mTLS on file pulls, encrypted AppData, server-enforced announcement roles) are deferred for typical firewalled intranet use.
