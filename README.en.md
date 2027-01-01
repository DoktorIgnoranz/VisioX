<div align="center">

<img src="static/icon.svg" alt="VisioX" width="96">

# VisioX

🌐 **Languages:** [Deutsch](README.md) · English

**The self-hosted shooting logbook with automatic target scoring.**

[![Version](https://img.shields.io/badge/version-4.0.0-1d3557)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-2a9d8f)](LICENSE)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white)](#-quick-start)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](requirements.txt)
[![RAM](https://img.shields.io/badge/RAM-from%20384%20MB-e76f51)](#️-hardware-requirements)
[![PWA](https://img.shields.io/badge/PWA-works%20offline-5A0FC8)](doc/benutzerhandbuch.md#offline-nutzung)

</div>

🎯 Take a photo of your target and let VisioX count the rings<br>
✏️ Correct hits in the editor, decimal scoring per series<br>
📒 Digital shooting logbook with **PDF export**<br>
🏆 Distinguish training, club evenings and competitions<br>
🔫 Firearms with **round counter** and cleaning reminders<br>
📦 Ammunition inventory with **automatic deduction**, lot numbers, minimum stock, **load data** and **cost per round**<br>
🚦 **Training requirement status** (German 12/18 rule) on the dashboard<br>
📍 Shooting ranges stored once and written into the logbook automatically<br>
🔒 Encrypted **document vault** per firearm (invoice, permit scan, factory test target)<br>
🔥 **Ghost target & heatmap** to reveal systematic errors<br>
📏 Group size in mm and MOA<br>
📊 Customizable dashboard<br>
📴 Offline capture with automatic sync<br>
🔐 User management, MFA, SSO (OIDC), password reset via e-mail, sign-up with **terms acceptance**<br>
💾 Backup & restore on demand and **scheduled** (local + WebDAV)<br>
🩺 Health check and Prometheus metrics<br>
🎖️ **Disciplines**, personal **bests** and **goals** with progress<br>
👥 **Groups & teams** with coach view and ranking<br>
📅 **Calendar** with iCal subscription, **e-mail reminders**<br>
🌦️ **Weather data** for outdoor ranges, performance by wind/temperature<br>
⚖️ **Comparison view** (e.g. load A vs. B), **sight log**<br>
🧠 Hit detection **learns from your corrections**, multi-target photos are split automatically<br>
🔑 **Passkeys**, audit log, **data export** and self-service account deletion (GDPR), encrypted backups<br>
🇬🇧 User interface in German or English<br>
🔌 REST API with personal access tokens

<p align="center"><img src="doc/images/dashboard-en.png" alt="VisioX dashboard" width="900"></p>

> [!NOTE]
> The user interface is available in German and English (Account → Language). PDFs, e-mails and legal texts are German.

## 💡 Why does this project exist?

Shooting results end up on paper slips or nowhere at all, logbooks are assembled in a hurry, nobody knows how many
rounds went through a firearm since its last cleaning, and whether you are actually improving remains a gut feeling.

VisioX turns this into a simple routine: **photograph the target, check the result, done.**
Logbook, statistics, round counter and ammo stock are updated automatically. No cloud, no subscription.

## 👥 Who is VisioX for?

- **Sport shooters who want to improve:** trends, ring distribution, heatmaps and group sizes per firearm, ammunition or load.
- **Firearm owners in Germany:** a clean logbook as PDF/CSV and a traffic light showing whether the 12/18 rule is met.
- **Self-hosters & clubs:** one small container, SQLite, SSO, MFA and backups – runs on a NAS, Proxmox or a Raspberry Pi.

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="doc/images/series-editor.png" alt="Series editor"><br><sub><b>Series editor:</b> detected hits, scoring, group size and notes</sub></td>
    <td width="50%"><img src="doc/images/analysis.png" alt="Analysis"><br><sub><b>Ghost target & heatmap:</b> all hits of a firearm on top of each other</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/dashboard-need.png" alt="Requirement status"><br><sub><b>Requirement status:</b> training days and months of the last 12 months, handgun/long gun</sub></td>
    <td><img src="doc/images/weapon.png" alt="Firearm"><br><sub><b>Firearm:</b> matching ammo, round counter and cleaning interval</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/goals.png" alt="Goals"><br><sub><b>Goals & bests</b> (German UI)</sub></td>
    <td><img src="doc/images/compare.png" alt="Comparison"><br><sub><b>Comparison</b> of two periods, firearms or loads</sub></td>
  </tr>
  <tr>
    <td><img src="doc/images/ammo-reload.png" alt="Load data"><br><sub><b>Reloader mode:</b> powder, charge, primer, OAL and price per round</sub></td>
    <td><img src="doc/images/logbook-pdf.png" alt="Logbook PDF"><br><sub><b>Logbook export:</b> PDF with monthly overview and signature field</sub></td>
  </tr>
</table>

<p align="center">
  <img src="doc/images/mobile-dashboard.png" alt="Mobile dashboard" width="230">
  <img src="doc/images/mobile-training.png" alt="Mobile training" width="230">
  <img src="doc/images/mobile-register.png" alt="Mobile sign-up" width="230">
</p>

More screenshots in the [German README](README.md#-einblicke). All screenshots show a demo installation with sample data.

## ✨ Features

| Area | What VisioX does |
|---|---|
| **Target scoring** | Automatic detection of bull, perspective and hits · whole rings or decimal · inner tens · manual correction · digitised target as SVG |
| **Logbook** | Training / club evening / competition with event name · distance, handgun/long gun, firearm, ammo, range · notes per series · PDF & CSV export |
| **Firearms** | Templates for new sessions · total round counter · rounds since cleaning with threshold · care history · serial number, purchase date, optics, accessories · encrypted document vault |
| **Ammunition** | Stock · automatic deduction (can be disabled for club ammo) · lot number · minimum stock warning · booking history · price per round · load data for reloaders |
| **Disciplines & goals** | 8 presets + custom · bests per discipline/firearm · goals with deadline |
| **Groups** | Teams with consent-based invitations · ranking · coach sees members' results |
| **Calendar & reminders** | Events · iCal feed · daily e-mail for cleaning, low stock, requirement status, upcoming events |
| **Weather** | Open-Meteo via range coordinates (no API key) · manual wind/temperature · performance by weather |
| **Ranges** | Name, address, range ID, max. distance · selectable per session · written into the logbook |
| **Analysis** | Requirement status (12/18 rule) · ammo costs per month/year · customizable dashboard · trend · ring distribution · heatmap · group size in mm/MOA |
| **Legal** | Optional self sign-up (with admin approval) · terms acceptance stored with version and timestamp · templates for terms, privacy notice and imprint (German law) |
| **Security** | Passkeys (WebAuthn) · audit log · data export & self-deletion · local accounts (scrypt) · TOTP MFA with recovery codes · SSO via OIDC · login throttling · password reset via e-mail |
| **Administration** | User management · unlock · reset MFA · SMTP settings with test mail · backup & restore · scheduled backups with rotation and WebDAV upload |
| **Tech** | One container · SQLite · PWA with offline queue · REST API + OpenAPI · API tokens with expiry · `/healthz` · `/metrics` (Prometheus) · amd64 and arm64 images |

Supported targets: **air rifle 10 m · air pistol 10 m · small-bore rifle 50 m · pistol 25 m / 50 m**.

## 🖥️ Hardware requirements

| | Minimum | Recommended |
|---|---|---|
| **CPU** | 1 core, 64-bit (x86_64 or ARM64) | 2 cores |
| **RAM for VisioX** | 384 MB | 512 MB |
| **Data storage** | 1 GB | 5 GB or more for many photos |
| **Software** | Docker Engine with Docker Compose v2 | plus reverse proxy with HTTPS |
| **Client** | current browser (desktop or smartphone) | smartphone with camera |

Measured in tests (guide values, no guarantee): approx. 90 MB RAM idle, briefly approx. 270 MB while analysing a
12 MP photo, approx. 1 MB of images per series (about 1 GB per 1,000 series).

> [!TIP]
> Suitable platforms: a mini PC, a NAS with Docker support, a small VM or LXC container on Proxmox.
> Images are built for **amd64 and arm64** (e.g. Raspberry Pi 4/5 with a 64-bit OS); a real-world test on the Pi is still pending – feedback welcome.
> Reserve free space equal to your data size for backups.

## 🚀 Quick start

```bash
git clone https://github.com/DoktorIgnoranz/visiox.git
cd visiox
cp .env.example .env        # set BASE_URL
docker compose up -d --build
```

Open `http://localhost:8080` (or your server's IP) and create the first administrator account.
Then add your address and e-mail under **Admin → Rechtliches & Registrierung** (used in terms, privacy notice and imprint).

> [!IMPORTANT]
> Complete the initial setup before exposing VisioX to the internet.
> Use HTTPS via a reverse proxy for SSO, secure cookies and PWA installation.

Or use the prebuilt image from the GitHub Container Registry:

```yaml
services:
  visiox:
    image: ghcr.io/doktorignoranz/visiox:latest
    restart: unless-stopped
    env_file: .env
    ports: ["8080:8080"]
    volumes: ["./data:/data"]
```

## 📚 Documentation (German)

| Topic | |
|---|---|
| [Installation & operation](doc/installation.md) | Docker, reverse proxy, updates, resources, monitoring |
| [Configuration](doc/konfiguration.md) | Environment variables, SSO, MFA, e-mail, vault key, metrics |
| [User guide](doc/benutzerhandbuch.md) | Sessions, scoring, firearms, ammo, ranges, export, offline |
| [API](doc/api.md) | Tokens, endpoints, examples |
| [Backup & restore](doc/backup.md) | ZIP backup, schedule, WebDAV, restore |
| [Changelog](CHANGELOG.md) | Changes per version |

## 🧭 Roadmap

- [ ] Native mobile app using the existing API
- [ ] More targets (e.g. BDS, running target)
- [ ] Push notifications
- [ ] Import from electronic scoring systems
- [ ] S3 as an additional backup target

Ideas and requests are welcome as an [issue](../../issues/new/choose).

## 🤝 Contributing · 🔒 Security

Contributions are welcome – please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md).
Please report security issues **privately** as described in [SECURITY.md](SECURITY.md), not as a public issue.

## ⚠️ Disclaimer

VisioX does not replace official or sport-governing scoring. Automatic hit detection is an aid and should be checked.
Whether an exported logbook is accepted as proof is decided by your club, federation or authority.
The requirement status (12/18 rule) is for orientation only and is not legal advice.
The bundled terms, privacy notice and imprint are templates under German law – have them reviewed before production use.

## 📄 License

Released under the [MIT License](LICENSE).

<div align="center">
<br>
<b>Made by Behle-Tech</b> · Hendrik Behle
</div>
