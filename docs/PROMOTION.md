# Community and promotion kit

[Italiano](PROMOTION.it.md)

**Your PC. Your AI. Your Rules.**

This kit collects free, honest ways to introduce IRIS 2.0 Personale to open-source, local-AI and Windows communities. It never asks for paid services, ads or fake engagement. Third-party accounts are not connected to the project: posts below are ready for the maintainer or any contributor to publish from their own account when they want to.

**Official links**

- Repository: https://github.com/fabydelia2-web/IRIS-2.0-Personale
- Release v3.2.0: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0
- Installer download (unsigned): https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe
- Discussions: https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions
- Issues and good first tasks: https://github.com/fabydelia2-web/IRIS-2.0-Personale/issues
- License: [MIT](../LICENSE) · Contributing: [CONTRIBUTING.md](../CONTRIBUTING.md) · Roadmap: [ROADMAP.md](../ROADMAP.md)

## What is already in place

- Public repository, About description, topics and README badges.
- Release `v3.2.0` with unsigned Windows installer `IRIS-Setup.exe`, `SHA256SUMS.txt`, `release-manifest.json` and sources; v3.1.1 remains source-only.
- Issue templates, pull-request template, Code of Conduct, security policy, private vulnerability reporting, labels and Discussions.
- Social preview banner: [assets/social-preview.png](../assets/social-preview.png) · logo: [assets/iris.png](../assets/iris.png).
- Bilingual documentation in English and Italian.

## The honest one-paragraph pitch

IRIS 2.0 Personale is a local-first Windows AI assistant with persistent memory, voice, Ollama and OpenAI-compatible/Gemini providers, approved desktop tools, 17 agent roles, plugins and MCP. It has an Italian interface and English/Italian documentation, and it is released under the MIT license. Version 3.2.0 provides an **unsigned Windows 10/11 x64 installer** that bundles the app and Python runtime, as well as source builds; the app includes a bilingual first-run wizard. It started as a personal project built by one person with AI tools, and it is now open to contributors, forks and experiments.

## Ready-to-publish posts

### Show HN (Hacker News)

**Title:** Show HN: IRIS 2.0 Personale – open-source local-first AI assistant for Windows (Italian UI)

**Body:**
Hi HN. I built IRIS 2.0 Personale, a Windows desktop assistant that runs local Ollama models or cloud providers, keeps persistent memory, supports voice (Vosk/Piper/SAPI) and can act on the PC through permission-gated tools. It has 17 agent roles, plugins, MCP support and a self-development mode that works on an isolated copy.

It started as a personal project built with AI tools starting from IRIS AI v1.2.3 (MIT) and is now public under MIT. Version 3.2.0 has an unsigned Windows installer (no code-signing certificate) with an embedded Python runtime and first-run wizard; sources remain available to build. The UI is Italian; docs are English and Italian.

I am looking for honest feedback on architecture, Windows safety boundaries and onboarding. Known limitations and open hardening items are documented in the repo. I am not claiming it is 100% secure or finished.

Repo: https://github.com/fabydelia2-web/IRIS-2.0-Personale

### Reddit (r/LocalLLaMA, r/opensource, r/Windows or similar)

**Title:** Open-sourced my local-first Windows AI assistant (MIT, Italian UI, Ollama + cloud, voice, agents)

**Body:**
I just published IRIS 2.0 Personale 3.2.0 under the MIT license. It is a Windows desktop assistant with persistent memory, local Ollama/Qwen routing, OpenAI-compatible and Gemini providers, local speech, permission-gated desktop tools, agents, plugins and MCP.

Important: the Windows installer is **unsigned** (SmartScreen may warn), model weights are not bundled in the setup and the app interface is in Italian. It is an early public release from a solo maintainer, built with AI assistance, and I would value feedback on setup, safety and usability. Known limitations are listed in the release notes and security docs.

Repo: https://github.com/fabydelia2-web/IRIS-2.0-Personale
Release: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0

### Dev.to / Hashnode article outline

**Title:** What I learned building a local-first Windows AI assistant in the open

1. Why local-first, and why privacy is a permission problem, not only a model choice.
2. Architecture: Electron main process, sandboxed renderer, approval store, provider routing.
3. Memory, voice and desktop verification: what works and what is still hard.
4. Safety limits: plugins and MCP are not OS sandboxes; full autonomy changes the risk profile.
5. What is next: hardened IPC, signed portable builds, contributor on-ramp.
6. Call to action: try the source release, open a discussion, pick a good first issue.

Add the social preview image and link the repository and release.

### Mastodon / Bluesky

I published IRIS 2.0 Personale 3.2.0 under MIT: a local-first Windows AI assistant with persistent memory, voice, Ollama/cloud routing, approved desktop tools, agents, plugins and MCP. Italian UI, English/Italian docs. There is an unsigned Windows installer (SmartScreen may warn) and first run downloads models on request; solo maintainer using AI tools. Feedback and contributors welcome: https://github.com/fabydelia2-web/IRIS-2.0-Personale #opensource #localai #Windows #MIT

### LinkedIn

After building IRIS 2.0 Personale as a personal project with AI tools, I have published version 3.2.0 as an MIT-licensed open-source repository. It is a local-first Windows AI assistant with persistent memory, local and cloud model routing, voice, permission-gated desktop tools, agents, plugins and MCP. The interface is Italian and the documentation is English/Italian.

The Windows installer is unsigned (SmartScreen may warn), models are downloaded on first run, and the project is looking for contributors, testers and honest feedback. If you work with local AI, Electron security or Windows automation, I would appreciate your review.

https://github.com/fabydelia2-web/IRIS-2.0-Personale

## Free channels and directories

- GitHub itself: topics, Discussions, good first issues and the release page.
- Hacker News (Show HN), Reddit communities, Lobsters and other link communities.
- Dev.to, Hashnode, personal blogs and newsletters.
- Mastodon, Bluesky, LinkedIn, X and other accounts you control.
- Free open-source directories and curated lists (for example local-AI, Windows and privacy lists) after checking each list's submission rules.
- Local open-source meetups, university clubs and developer communities. Always ask permission before posting in a community channel.

## Four-week free rollout plan

1. **Week 1 — Launch on the project's own channels.** Publish the release, pin a discussion introducing the project, invite feedback in English and Italian, and share the Show HN/Reddit posts from your own account.
2. **Week 2 — Contributor on-ramp.** Label small tasks as `good first issue`, answer setup questions, improve the guides where people get stuck and thank first contributors.
3. **Week 3 — Technical story.** Publish a short Dev.to or blog post about one concrete lesson (approval model, memory or local voice) and link the repository.
4. **Week 4 — Community feedback.** Summarize issues and suggestions in a public discussion, update the roadmap and release a patch if needed.

## Guardrails

- Be honest that the 3.2.0 installer is unsigned and model weights are not bundled. Never present a local or fork build as an official binary.
- Disclose that the project was built by one person with AI tools, and that it is not claimed to be 100% secure.
- Do not buy ads, followers, reviews or engagement. Do not use fake accounts or vote manipulation.
- Ask for feedback, testing and contributions; never pressure people to star, donate or share.
- Respect each community's rules, language and self-promotion policy.
- Never publish credentials, personal profiles, logs or screenshots with private data.

## Assets

- [Social preview banner (1280×640)](../assets/social-preview.png)
- [IRIS logo PNG](../assets/iris.png) · [SVG](../assets/iris.svg) · [ICO](../assets/iris.ico)
- [Release notes](RELEASE.md) · [Official distributions and verification](DISTRIBUTION.md)
