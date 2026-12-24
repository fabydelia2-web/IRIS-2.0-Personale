# Windows code signing: requirements, process and key protection

[Italiano](CODE-SIGNING.it.md)

**Current status (3.2.0):** IRIS has **no code-signing certificate**. The official `IRIS-Setup.exe` installer for release 3.2.0 and the app executable are published **unsigned** (`NotSigned`); the public repository previously contained no official binaries. Nothing in this document is a signature or a purchase; it is a technical analysis for a future signed release process. No certificate has been bought, generated or simulated.

## What code signing does and does not prove

Windows Authenticode signs a PE file (`.exe`, `.dll`, `.msi` and similar) with a certificate and a cryptographic digest. A valid signature with a trusted chain and timestamp helps users verify:

- which publisher identity signed the file;
- that the file was not changed after signing;
- that the signature existed while the certificate was valid.

It does **not** prove that the software is vulnerability-free, bug-free or safe for every use. A valid signature only shows who signed the bytes. SmartScreen reputation, publisher history and user reports are separate signals. IRIS is not claimed to be 100% secure.

For an unsigned release (such as 3.2.0), users rely on the Git commit, tag, release manifest and SHA-256 hashes. Code signing is strongly recommended for future binary releases so users can distinguish the official publisher from an arbitrary rebuild.

## Certificate options

A code-signing certificate must include the **Code Signing** extended key usage and a private key protected by hardware or a managed service. The exact identity validation depends on the certificate authority and on whether the applicant is an individual or an organization.

| Option | What it is | Advantages | Considerations |
| --- | --- | --- | --- |
| **OV code signing** | Organization/individual validated certificate, private key on a hardware token/HSM or cloud HSM | Established option; publisher identity verified by a CA | Annual subscription; SmartScreen reputation builds over time; hardware token or cloud key storage adds operational work |
| **EV code signing** | Extended-validation certificate with stricter identity checks | Stronger identity validation; may help reputation sooner | Higher cost; hardware/cloud key storage required; reputation is still not guaranteed automatically |
| **Cloud-managed signing** (for example Microsoft Azure Trusted Signing or a CA cloud signing service) | Short-lived certificate and signing API managed by the provider | Private key never leaves the service; good fit for CI via OIDC; no USB token in the build machine | Monthly subscription; eligibility, country and identity requirements must be checked with the provider before purchase |
| **Self-signed certificate** | Locally generated certificate | Free; useful to test signing commands | Not trusted by users' Windows machines; not suitable for public official releases; never present it as an official signature |

Do not buy a certificate until the owner authorizes it and checks current requirements, eligibility, price and identity documents with the CA or cloud provider.

### What is needed before signing

- A certificate issued to the project owner or legal entity, with a verified identity and a private key that cannot be copied out of a hardware token/HSM/cloud service.
- A Windows SDK with `signtool.exe` or the provider's signing tool/API.
- A timestamping service URL supplied by the CA/provider using RFC 3161.
- A documented publisher identity (legal name or organization name) to show in the release manifest and verification guide.
- A protected release process: signing occurs only on approved release builds, not on pull requests or ordinary development builds.

## Signing workflow

Sign the final binaries **before** creating ZIP archives or computing the release hashes, because signing changes the PE bytes.

1. Build from a clean checkout of the release tag and run the required tests.
2. Identify all PE files distributed by the project: the main application executable, an installer/uninstaller if one exists, and any other project-controlled executable. Third-party runtime files retain their own signatures; do not re-sign them without a documented reason.
3. Sign with SHA-256 and a timestamp. With a hardware token/HSM and Windows SDK, the command looks like:

   ```powershell
   signtool sign /fd SHA256 /tr "<RFC3161-timestamp-url>" /td SHA256 /sha1 <certificate-thumbprint> ".\IRIS 2.0 Personale.exe"
   ```

   With a cloud signing service, use its official CLI/API or GitHub Action and short-lived authentication; the private key stays in the service.
4. If there is an installer, sign the application executable first and then the installer (if the installer embeds it, follow the installer tool's documented order). Do not modify a signed PE afterwards.
5. Create archives after signing, then compute byte size and SHA-256 on the final files.
6. Publish the signer subject and, if useful, certificate thumbprint, timestamp and signature status in `release-manifest.json` and the release notes.

Optionally sign the manifest or `SHA256SUMS.txt` with a detached signature (or commit it in the tagged release metadata) so its integrity is tied to the release. A signed manifest still depends on the protection of the same signing key; it does not replace repository access controls.

## Verify a signature

On Windows PowerShell:

```powershell
$file = '.\IRIS 2.0 Personale.exe'
Get-AuthenticodeSignature -LiteralPath $file |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
(Get-Item -LiteralPath $file).VersionInfo |
  Format-List FileVersion, ProductVersion, CompanyName, ProductName
Get-FileHash -Algorithm SHA256 -LiteralPath $file
```

What to check:

- `Status` is `Valid` (not `NotSigned`, `HashMismatch`, `UnknownError` or `NotTrusted`);
- `SignerCertificate.Subject` matches the publisher declared in the official release manifest;
- a timestamp certificate is present and the signature uses SHA-256;
- the SHA-256 and byte size match the release manifest;
- the version metadata matches the release version and tag.

With Windows SDK installed:

```powershell
signtool verify /pa /v ".\IRIS 2.0 Personale.exe"
```

Users should not disable SmartScreen, Defender or UAC to bypass a warning. If a file is unsigned or has an unexpected signer, stop and verify it against [official distributions](DISTRIBUTION.md). Official unsigned source builds remain possible, but they must be clearly labeled unsigned and verified by commit/hash.

## Protecting the private key and release credentials

The private key is the project's signing identity. If it leaks, an attacker can sign files that appear to come from the project.

- Never commit a `.pfx`, `.pem`, private key, certificate password, API token or signing secret to Git, issues, pull requests, logs or chat. Never paste secrets into an AI tool.
- Prefer a cloud-managed signing service with OIDC/short-lived credentials, or a hardware token/HSM with a non-exportable key.
- In GitHub Actions:
  - do not expose signing secrets to workflows triggered by pull requests from forks;
  - use a protected environment (for example `release`) with required manual approval and restricted branches/tags;
  - use minimum `permissions` and pin actions to full commit SHAs;
  - keep release signing in a separate job/workflow from ordinary pull request checks;
  - never echo secrets or enable diagnostic logging that could print tokens.
- Protect tags and release permissions; limit who can push tags or publish releases.
- Keep revocation and recovery instructions: if a key or account is compromised, revoke the certificate at the CA/cloud provider, publish a security advisory, remove the affected release assets and sign a new verified release.
- If a physical token is used, store it securely and define a recovery plan for a single-maintainer project; a lost token can delay signing but must not lead to using an unprotected key copy.
- Audit signing logs and release changes; rotate credentials when access changes.

## Costs and recommended path

Costs are indicative only, vary by CA, country, identity type, subscription term and taxes, and must be checked with providers before any purchase:

| Path | Indicative cost | Notes |
| --- | --- | --- |
| Unsigned release (sources or 3.2.0 installer) | €0 for signing | Users verify commit and hashes; no publisher signature; Windows SmartScreen may warn |
| Self-signed certificate | €0 | Not trusted publicly; development/testing only |
| OV code-signing certificate | Generally hundreds of euros per year | Plus possible hardware token/cloud HSM costs; identity validation required |
| EV code-signing certificate | Generally more than OV, often several hundred euros per year | Stricter validation and key protection; reputation benefits are not guaranteed |
| Cloud-managed signing | Generally tens of euros/dollars per month plus possible usage/validation fees | Check eligibility for an individual or organization in Italy/your country; convenient for CI |
| Timestamping | Usually included/free from the signing provider | Required to keep signatures verifiable after certificate expiry |
| GitHub Actions | Standard runners are free for public repositories; private repositories use included minutes/paid overage | Release builds should run on clean runners with protected environment |

**Recommendation for a single maintainer:**

1. Release 3.2.0 is explicitly published as **unsigned**, with manifest, checksums, commit verification and documented SmartScreen warning. Anyone distributing or promoting it must state that it is unsigned.
2. Before a future signed release, choose a cloud-managed signing service if the owner/identity is eligible and CI signing is preferred; otherwise obtain an OV certificate with hardware/HSM key protection (EV optional based on cost/benefit). No purchase was made for 3.2.0.
3. Integrate signing into the protected release workflow from [build verification](BUILD-VERIFICATION.md), sign the app executable first and then the installer, add the signer identity to the manifest and teach users the verification command above.
4. Always publish the exact signature status: `signed` with subject and timestamp, or `unsigned`. Never describe a test/self-signed file as signed for users.
