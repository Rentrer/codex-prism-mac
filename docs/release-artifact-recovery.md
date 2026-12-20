# Release Artifact Integrity & Recovery Runbook

This runbook defines the immutable release and recovery rules for **Codex Prism (macOS)**.

## Core Rules

1. **One Version, One Artifact Set**: A version number (e.g. `0.3.1`) maps to exactly one ZIP archive, one `SHA256SUMS.txt`, and one signed `release-manifest.json`.
2. **Pinned Source Commit**: Always package from a clean `main` checkout (`git status --porcelain` empty). `release-tool.mjs pack` embeds the exact 40-char Git commit SHA into both `release-meta.json` and `release-manifest.json`.
3. **Monotonic Build Numbers**: Every release carries a strictly increasing integer `build` number recorded in `release-meta.json` and `release-manifest.json`. Clients reject same-version manifests whose `build` differs from the installed build.
4. **Signed Manifest & Exact Checksums**: `release-manifest.json` records exact byte `size`, `sha256`, minimum Node.js/macOS/Codex requirements, `configSchema`, `runtimeProtocol`, localized `releaseNotes`, an optional multi-version `changelog` array (up to 10 recent releases cleaned of download link chrome for cross-version aggregation), and an Ed25519 signature over the canonical JSON payload.
5. **Post-Publish Remote Verification**: After uploading artifacts to GitHub Releases (and any maintainer-controlled official mirror), CI or the maintainer re-downloads the published manifest and ZIP via `node src/tools/release-tool.mjs verify-remote --version <ver> --build <n> --commit <sha>` to confirm byte-for-byte integrity.
6. **Never Mutate a Published Version**: Once a version tag and release assets are published, never replace files in place under the same version number. Ship a higher patch version (e.g. `0.3.2`) with a higher build number instead.
7. **Restore Only from Verified Original Artifacts**: If a release needs to be republished to an official mirror or recovered after hosting outage, restore only from archived original artifacts that pass `npm run release:verify` against the pinned public key and original commit/build.
8. **Matching Release Notes & Package Version**: `package.json`, `CHANGELOG.md`, `release-meta.json`, and `release-manifest.json` must agree on the exact version before publishing.

## Maintainer Workflow

### 1. Initialize Ed25519 Release Signing Key (One-Time)

Store the private key **outside** the repository (e.g. `~/.config/codex-prism-release/signing-key.jwk` or CI secret store). Never commit private keys.

```bash
npm run release:keygen -- --private-key ~/.config/codex-prism-release/signing-key.jwk
```

This writes only the public key fingerprint and raw Ed25519 public key into `src/updates/publisher.pub`.

### 2. Package and Sign a Release

```bash
npm test
npm run test:gates
npm run release:pack -- --build 301 --private-key ~/.config/codex-prism-release/signing-key.jwk
```

Outputs under `dist/v<version>/`:
- `Codex-Prism-macOS-v<version>.zip` (contains `release-meta.json`)
- `SHA256SUMS.txt`
- `release-manifest.json` (Ed25519-signed)

### 3. Verify Local & Remote Published Artifacts

```bash
npm run release:verify -- --dir dist/v0.3.1 --version 0.3.1 --build 301
node src/tools/release-tool.mjs verify-remote --version 0.3.1 --build 301 --commit <40-char-sha>
```

### 4. Official Mirrors

Maintainer-controlled official mirrors configured in `src/updates/sources.mjs` must:
- Serve the exact same signed `release-manifest.json` signed with the pinned Ed25519 key
- Serve the exact same ZIP bytes matching the signed `size` and `sha256`
- Use clean HTTPS without public third-party GitHub proxies
- Never modify version numbers, build numbers, or archive contents
