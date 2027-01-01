<div align="center">

<img src="static/icon.svg" alt="VisioX" width="96">

# VisioX

🌐 **Languages:** [Deutsch](README.md) · English

**The self-hosted shooting logbook with automatic target scoring.**

[![Version](https://img.shields.io/badge/version-3.0.0-1d3557)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-2a9d8f)](LICENSE)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](#-quick-start)

</div>

🎯 Take a photo of your target and let VisioX count the rings<br>
✏️ Correct hits in the editor, decimal scoring per series<br>
📒 Digital shooting logbook with **PDF export**<br>
🏆 Distinguish training, club evenings and competitions<br>
🔫 Firearms with **round counter** and cleaning reminders<br>
📦 Ammunition inventory with **automatic deduction**, lot numbers and minimum stock<br>
🔥 **Ghost target & heatmap** to reveal systematic errors<br>
📏 Group size in mm and MOA<br>
📊 Customizable dashboard<br>
📴 Offline capture with automatic sync<br>
🔐 User management, MFA, SSO (OIDC), password reset via e-mail<br>
💾 One-click backup & restore<br>
🔌 REST API with personal access tokens

<p align="center"><img src="doc/images/dashboard.png" alt="VisioX dashboard" width="900"></p>

> The user interface is currently available in German. An English UI is on the roadmap.

## 💡 Why does this project exist?

Shooting results end up on paper slips or nowhere at all, logbooks are assembled in a hurry, nobody knows how many
rounds went through a firearm since its last cleaning, and whether you are actually improving remains a gut feeling.

VisioX turns this into a simple routine: **photograph the target, check the result, done.**
Logbook, statistics, round counter and ammo stock are updated automatically. No cloud, no subscription.

## 🖥️ Hardware requirements

| | Minimum | Recommended |
|---|---|---|
| **CPU** | 1 core, 64-bit (x86_64) | 2 cores |
| **RAM for VisioX** | 384 MB | 512 MB |
| **Data storage** | 1 GB | 5 GB or more for many photos |
| **Software** | Docker Engine with Docker Compose v2 | plus reverse proxy with HTTPS |

Measured in tests (guide values): approx. 90 MB RAM idle, briefly approx. 270 MB while analysing a 12 MP photo,
approx. 1 MB of images per series. ARM64 should work but has not been tested yet.

## 📸 Screenshots

<p align="center">
  <img src="doc/images/series-editor.png" alt="Series editor" width="49%">
  <img src="doc/images/analysis.png" alt="Analysis" width="49%">
</p>
<p align="center">
  <img src="doc/images/mobile-dashboard.png" alt="Mobile" width="200">
  <img src="doc/images/mobile-training.png" alt="Mobile" width="200">
</p>

More screenshots in the [German README](README.md#-einblicke).

## 🚀 Quick start

```bash
git clone https://github.com/<OWNER>/visiox.git
cd visiox
cp .env.example .env        # set BASE_URL
docker compose up -d --build
```

Open `http://<server>:8080` and create the first administrator account.
Use HTTPS via a reverse proxy for SSO, secure cookies and PWA installation.

## ✨ Features

| Area | Highlights |
|---|---|
| **Scoring** | Detects the aiming mark, corrects perspective, finds hits · integer or decimal scoring · inner tens · manual correction · SVG export |
| **Logbook** | Training / club / competition · distance, handgun/long gun, firearm, ammunition · notes per series · PDF & CSV export |
| **Firearms** | Templates · total round count · rounds since cleaning with threshold · maintenance history |
| **Ammunition** | Stock · automatic deduction (optional) · lot numbers · low-stock warning · movement history |
| **Analysis** | Dashboard widgets · trends · ring distribution · heatmap · group size and mean radius in mm/MOA |
| **Security** | scrypt passwords · TOTP MFA · OIDC SSO · login throttling · e-mail password reset |
| **Admin** | User management · unlock · MFA reset · SMTP settings with test mail · ZIP backup & restore |

Supported targets: 10 m air rifle · 10 m air pistol · 50 m smallbore rifle · 25 m / 50 m pistol.

## 📚 Documentation

The documentation in [`doc/`](doc/) is written in German. The API is self-documented at `/api/docs` (OpenAPI).

## 🤝 Contributing · 🔒 Security · 📄 License

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the [MIT License](LICENSE).

<div align="center"><br><b>Made by Behle-Tech</b></div>
