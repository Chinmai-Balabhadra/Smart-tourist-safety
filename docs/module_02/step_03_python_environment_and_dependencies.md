# Module 2 — Step 2.3: Python Virtual Environment and Dependencies

**Objective:** Create an isolated Python 3.12.10 virtual environment inside `backend/.venv`, install only Module 2 dependencies, and verify isolation and package compatibility.

---

## Work Performed

1. Created `backend\.venv` using Python `3.12.10`.
2. Installed Module 2 runtime and development dependencies using `backend\.venv\Scripts\python.exe -m pip install`.
3. Pinned exact installed versions into `backend/requirements.txt` and `backend/requirements-dev.txt`.
4. Executed `pip check`, package import tests, and global-package isolation verification.

---

## Installed Versions

### Runtime (`backend/requirements.txt`)
- `fastapi==0.165.0`
- `uvicorn[standard]==0.55.0` (with `websockets==17.4`, `watchfiles==1.3.0`, `httptools==0.9.0`, `h11==0.16.0`, `pyyaml==6.0.4`)
- `sqlalchemy==2.1.9`
- `alembic==1.20.1`
- `psycopg[binary]==3.3.9` (`psycopg-binary==3.3.9`)
- `pydantic==2.14.4` (`pydantic-core==2.50.5`)
- `pydantic-settings==2.16.3`
- `python-dotenv==1.2.4`
- `geoalchemy2==0.21.0`

### Development (`backend/requirements-dev.txt`)
- `pytest==9.2.0`
- `httpx==0.29.0`

*(Future AI/ML libraries—Sentence Transformers, FAISS, LangChain, LangGraph, Gemini SDK—were intentionally NOT installed in Module 2.)*

---

## Commands Executed & Actual Verification Results

1. `python -m venv "backend\.venv"` → Exited `0` (`Python 3.12.10`, `pip 25.0.1`).
2. `backend\.venv\Scripts\python.exe -m pip install fastapi uvicorn[standard] sqlalchemy alembic psycopg[binary] pydantic pydantic-settings python-dotenv geoalchemy2 pytest httpx` → Exited `0`.
3. `backend\.venv\Scripts\python.exe -m pip check` → `No broken requirements found.`
4. Isolation & import check:
   - `PREFIX: C:\Users\ASUS\OneDrive\Desktop\Project-473\backend\.venv`
   - `BASE_PREFIX: C:\Users\ASUS\AppData\Local\Programs\Python\Python312`
   - `ISOLATED: True`
   - `CHROMADB_IN_VENV: False` (confirms separation from pre-existing global packages)

---

## Errors Encountered & Corrections Applied

- Initial sandboxed `pip install` failed with DNS/network restriction (`getaddrinfo failed`). Retried `pip install` outside sandbox (`BypassSandbox: true`) and completed cleanly.

---

## Outstanding Limitations & Status

- None for Module 2 Python environment setup.
- **Completion Status:** `COMPLETED`
