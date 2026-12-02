# Dependency and service inventory

Review date: 2026-08-13

Direct build/runtime dependencies and test tooling are listed here. Transitive libraries are resolved by Gradle, pip or npm and retain their upstream terms. No third-party model weights are committed or packaged by this repository. Test dependency and service inventory updated 2026-12-01.

| Component | Version/range | How obtained | Governing source/terms |
|---|---:|---|---|
| Android Gradle Plugin | 8.5.2 | Gradle plugin repositories | Android SDK and tool licenses presented by Google |
| Gradle Wrapper | 8.7 | Tracked wrapper JAR and upstream download | Apache License 2.0; the JAR contains `META-INF/LICENSE` |
| Google ML Kit face detection | 16.1.7 | Google Maven at build time | [ML Kit Terms of Service](https://developers.google.com/ml-kit/terms) and incorporated Google API terms |
| pyserial | `>=3.5,<4` | PyPI, user-installed for laptop bridge | BSD license; [upstream project](https://github.com/pyserial/pyserial) |
| websockets | `>=16,<17` | PyPI, user-installed for laptop bridge | BSD-3-Clause; [upstream project](https://github.com/python-websockets/websockets) |
| GitHub Actions checkout/setup-java | pinned major versions in workflow | GitHub Actions service | Used only for CI; not shipped in OwlBot |
| JUnit | 4.13.2 | Maven Central, unit tests only | Eclipse Public License 1.0; [upstream](https://github.com/junit-team/junit4) |
| JSON-java | 20240303 | Maven Central, unit tests only | Public domain; [upstream](https://github.com/stleary/JSON-java) |
| @napi-rs/canvas | 0.1.100 | npm, locked in package-lock.json | MIT; [upstream](https://github.com/Brooooooklyn/canvas); development-only expression rendering tests, not packaged in Android |

External endpoints—including OpenAI, Ollama/compatible model providers, Open-Meteo, search/news providers, Android speech services, and the GrowBot relay—are integrations rather than vendored dependencies. Their availability and terms are controlled by their operators. Users supply their own credentials where required.

OpenAI Codex was used as a development tool to assist with implementation, audits, documentation, testing, and repository publication. It is not a runtime dependency of the OwlBot application, and no OpenAI credential is included in this repository.

OpenAI integration uses `auth.openai.com` for browser authorization, token exchange, signing keys and revocation; `api.openai.com/v1` for model discovery and Responses; and `chatgpt.com/settings/usage` for account management. No OpenAI SDK or model weights are vendored. Account availability, billing and service terms are controlled by OpenAI: [terms and policies](https://openai.com/policies/). The application stores user-issued credentials only on the device.

Before adding a dependency, service, media asset, model, or generated artifact, document its exact version/source, license or terms URL, whether it is redistributed, and any required notices. Noncommercial compatibility with OwlBot's root license is required.
