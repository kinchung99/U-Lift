# CodeBuddy Build Log — U-Lift

A running log of our CodeBuddy sessions for the AI NXT 2026 hackathon submission. Each entry: what was asked, and what was built/outputted.

---

## 2026-12-08 — Session 1: Repo review + prototype plan

- **Prompt:** Read the full repo (README.md, DESIGN.md, all of docs/, screen mockups and SVGs in assets/) and plan the full working prototype in a new `prototype/` folder. Requirements: full-stack web prototype with real-time live updates + offline fallback; hardware-ready backend (4 endpoints: `POST /api/rides`, `POST /api/alerts/p0`, `POST /api/heartbeat` with 30 s offline rule, `GET /api/lifts/{id}` — all guarded by `X-Device-Key` env var) for the Raspberry Pi 5 box and ESP32-S3 room light/watch; three user sides (JMB manager dashboard, technician dashboard, resident app + public QR Lift Passport in EN/BM/中文 only); a guided 6-step demo bar with REAL/SIMULATED labels; U Mobile-inspired white/orange/black design per DESIGN.md with status colours used sparingly.
- **Output:** Created this log (`CODEBUDDY_LOG.md`) and the full build plan at `prototype/SPEC.md` — architecture, database schema (rides, alerts, boxes, work_orders + supporting tables), complete API contract, AI/grading logic, page inventory, demo-bar design, and step-by-step build order. No application code written yet.
