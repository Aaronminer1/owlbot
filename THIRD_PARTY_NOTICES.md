# Third-party notices

This inventory documents the principal upstream projects currently referenced by OwlBot. It does not replace their full license texts or constitute legal advice.

## GrowBot

- Project: GrowBot
- Website: https://growbot.dev/
- Source: https://github.com/britcruise9/GrowBot
- Software license: PolyForm Noncommercial License 1.0.0
- License text: https://github.com/britcruise9/GrowBot/blob/main/LICENSE
- Preserved license copy: `LICENSES/GrowBot-PolyForm-Noncommercial-1.0.0.txt`
- Hardware and documentation license: CC BY-NC 4.0
- Hardware license notice: https://github.com/britcruise9/GrowBot/blob/main/hardware/LICENSE.md

GrowBot software may be used, changed, and shared for permitted noncommercial purposes. Distribution of GrowBot software or derived GrowBot software must provide the PolyForm terms or their official URL. Commercial use requires a separate license from the GrowBot owners. The preserved copy was retrieved from upstream commit `48c592ac6393341aefbcea363b7614c14426d150` and has SHA-256 `c0ea4a896d2c8c394b29f9427589996db826cd501c512279ff0ed3ef48fabbe5`.

## YouCanBuildDog body

- Project: YouCanBuildDog
- Creator: James Bruton / XRobots
- Source: https://github.com/XRobots/YouCanBuildDog
- Demonstration/build video: https://www.youtube.com/watch?v=2eKb_2N0SBI&t=1s
- License: MIT License
- License text: https://github.com/XRobots/YouCanBuildDog/blob/main/LICENSE
- Copyright: Copyright (c) 2026 James Bruton
- Variant used by OwlBot: smaller 9 g servo body, `CAD/dog02_9g.stp`
- Variant not used: standard-servo body, `CAD/dog02_large.stp`

The MIT License permits use, copying, modification, merging, publication, distribution, sublicensing, and sale, provided the copyright and permission notice are included in copies or substantial portions. The OwlBot prototype is based on the smaller 9 g mechanical body while substituting its own phone, controller, experimental control stack, and additional actuation; the pictured assembly has eight servos.

## Newly included Pico adaptation and media

The `firmware/pico` source adapts GrowBot's relay/driver protocol and OwlBot's
body sequencing. It is not official GrowBot firmware. The existing GrowBot
PolyForm license/credit and James Bruton's MIT notice are retained; no upstream
policy weights, MicroPython binary, private calibration or credentials are shipped.

Für Elise uses the public-domain typesetting by Stelios Samelis, Mutopia ID 931,
based on Breitkopf & Härtel (1888). Source and dedication:
https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931 .
The included LilyPond source retains attribution; MIDI unfolds written repeats.

The story library contains selected complete historical texts and separately
labeled OwlBot retellings. Edition/author/credit links and the Project Gutenberg
license are in `app/src/main/assets/stories`; each library entry includes its
source, edition and content note. Project Gutenberg identifies the source
editions as public domain in the USA; check local law elsewhere. No illustrations,
modern copyrighted translations, recorded voices or recordings are included.

## Android and model dependencies

Android Gradle tooling, Google ML Kit, model providers, Android speech engines, and other services retain their respective licenses and service terms. Build dependencies are resolved from upstream repositories and are not vendored here. LiteRT-LM, Gemma weights, and the unofficial Microsoft Edge Read Aloud transport are intentionally absent from the community edition.

## OwlBot status

### Development-only Canvas tests

`@napi-rs/canvas` 0.1.100 is resolved from npm for the expression rendering tests.
Its package declares the MIT license; source and license are maintained at
https://github.com/Brooooooklyn/canvas . Its native dependencies retain their
upstream notices. Neither node_modules nor these test binaries are committed or
packaged in the Android app.

OwlBot is a public, experimental work in progress distributed for noncommercial purposes under the root PolyForm Noncommercial 1.0.0 `LICENSE`. No API keys, Wi-Fi credentials, tokens, private identifiers, or user data belong in this repository.

## OpenAI and Java test dependencies (7.75)

OpenAI authorization and model APIs are external services, not redistributed SDKs or weights. Users authorize their own accounts or provide their own API keys; service availability and terms remain OpenAI's. See `DEPENDENCIES.md` for endpoints and policy links.

JUnit 4.13.2 (Eclipse Public License 1.0) and JSON-java 20240303 (public domain) are resolved for unit tests only. Their source/terms are maintained at https://github.com/junit-team/junit4 and https://github.com/stleary/JSON-java. Neither is included in the application runtime.
