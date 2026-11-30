# Module 2 — Step 2.1: Environment and Workspace Verification

**Objective:** Reverify local Windows 11 development runtimes, hardware capacity, PostgreSQL 17.12 / PostGIS 3.6.2 availability, and existing Module 1 documentation prior to creating project scaffolding.

---

## Work Performed

1. Read all nine approved Module 1 documentation files in `docs/module_01/` and recorded SHA-256 hashes.
2. Verified Python 3.12.10, `pip` 25.0.1, `venv`, Node.js `v24.19.0`, `npm.cmd` `11.17.0`, and Git `2.55.0.windows.5`.
3. Verified `postgresql-x64-17` Windows service status, `psql.exe` (`PostgreSQL 17.12`), and TCP port `5432` acceptance (`pg_isready`).
4. Recorded available physical RAM, free SSD storage on `C:\`, and workspace Git status.

---

## Files Created or Modified

- **Created:** `docs/module_02/step_01_environment_verification.md`
- **Module 1 Files:** Preserved completely unchanged.

---

## Commands Executed & Actual Results

1. `python --version; python -c "import sys, ctypes, shutil, socket; ..."`
   - Python: `3.12.10` (`C:\Users\ASUS\AppData\Local\Programs\Python\Python312\python.exe`)
   - RAM: `15.63 GB` total physical RAM, `5.71 GB` available at inspection time
   - Storage (`C:\`): `140.36 GB` free
2. `node --version; npm.cmd --version; git --version`
   - Node.js: `v24.19.0`
   - npm (`npm.cmd`): `11.17.0`
   - Git: `git version 2.55.0.windows.5` (`git status` confirmed no `.git` repository initialized yet)
3. `Test-Path "C:\Program Files\PostgreSQL\17\bin\psql.exe"; & "C:\Program Files\PostgreSQL\17\bin\psql.exe" --version`
   - `psql (PostgreSQL) 17.12` present at `C:\Program Files\PostgreSQL\17\bin\psql.exe`
4. `Get-Service postgresql-x64-17; & "C:\Program Files\PostgreSQL\17\bin\pg_isready.exe" -h localhost -p 5432` *(executed with host service access)*
   - Service `postgresql-x64-17`: `Running` (`StartType: Automatic`)
   - `pg_isready`: `localhost:5432 - accepting connections`
5. `Get-FileHash "docs\module_01\*.md" -Algorithm SHA256`
   - Recorded baseline hashes for all nine Module 1 documents (`step_01` through `step_09`).

---

## Verification Results

| Check | Status | Details |
| :--- | :--- | :--- |
| Python 3.12.10 + `pip` + `venv` | `PASS` | `3.12.10`, `pip 25.0.1` |
| Node.js + `npm.cmd` | `PASS` | `v24.19.0` / `11.17.0` (`npm.cmd` used in PowerShell) |
| Git | `PASS` | `2.55.0.windows.5` (repo not yet initialized) |
| PostgreSQL 17.12 Service & CLI | `PASS` | `postgresql-x64-17` Running; `psql 17.12` verified |
| Port `5432` Connectivity | `PASS` | `localhost:5432 - accepting connections` |
| Database Auth & PostGIS in `smart_tourist_safety` | `PENDING` | Deferred to Steps 2.5 and 2.6 (local admin auth required) |
| RAM & Disk Space | `PASS` | `15.63 GB` total RAM (`5.71 GB` free), `140.36 GB` free on `C:\` |

---

## Errors Encountered & Corrections Applied

- **Sandbox Loopback/SCM Restriction:** Initial sandboxed `pg_isready` returned `localhost:5432 - no response` because sandbox blocks loopback host services. Re-running with host access (`BypassSandbox: true`) confirmed `postgresql-x64-17` is running and accepting connections on `localhost:5432`.

---

## Outstanding Limitations & Status

- Workspace remains inside `OneDrive\Desktop\Project-473` (accepted warning; monitor sync conflicts on `.venv` and `node_modules`).
- Database authentication and PostGIS extension enablement require local PostgreSQL credentials in Steps 2.5–2.6.

**Completion Status:** `COMPLETED`
