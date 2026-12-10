# SRDS Studio

The first SRDS milestone is a local requirements workspace for Booking and Inventory projects. Submit a brief, answer a focused policy question when prompted, edit the draft, confirm the requirements, and reopen the saved project.

## Run locally on macOS

Install Python 3.12 and Node.js 24 with npm. Open Terminal in the extracted project folder and run:

```bash
bash run-mac.sh setup
bash run-mac.sh
```

Open [SRDS Studio](http://127.0.0.1:8000/). Leave Terminal open while using the app. Press Control+C to stop it. Run setup again if dependencies or frontend code change. If Python 3.12 is installed as `python3`, use `PYTHON=python3 bash run-mac.sh setup`.

The optional enhancement key goes in the `.env` file created during setup. For **Run sandbox validation**, start [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) and run `docker pull node:24-bookworm` once. The workspace and architecture builder can start without Docker.

## Run locally on Windows

Install Python 3.12 or newer and Node.js with npm. Then double-click `run.bat` in the project folder. On first run, it installs the dependencies, builds the workspace, starts the server, and opens SRDS Studio in your browser at [http://127.0.0.1:8080](http://127.0.0.1:8080). Keep the **SRDS Studio Server** window open while using the app. Press Control+C in that window to stop it.

The launcher creates `.env` from `.env.example` if needed. Add your optional enhancement key to `.env` before using **Enhance**.

To start the development servers manually instead:

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
npm.cmd ci
```

Open two terminals in this folder and run:

```powershell
.venv/Scripts/python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
```

```powershell
npm.cmd run dev
```

Open [the workspace](http://127.0.0.1:5173). **Use example** fills the brief with example text. The Requirements Agent processes the submitted brief locally and needs no credentials. FastAPI stores LangGraph checkpoints in `srds.sqlite`. Keep the app on localhost for this milestone.

For a single-process build, run `npm.cmd run build` before starting FastAPI and open [the packaged workspace](http://127.0.0.1:8000).

## Verify

```powershell
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m ruff check server.py requirements_agent.py tests
npm.cmd run build
```

The Requirements Agent uses deterministic language rules for extraction, classification, and ambiguity detection. After confirming requirements, choose **Generate architecture** to run the offline Architect Agent. The Architecture view provides typed database columns, API inputs and responses, planned pages, searchable requirement traceability, and separate PostgreSQL, OpenAPI, and blueprint downloads. Open older saved designs and click **Build typed handoff** to upgrade them. Review open decisions before implementation.

## Optional brief enhancement

Copy `.env.example` to `.env` if the local file is missing. Fill in the enhancement API key and save it. The server reads this file on each enhancement request. Click **Enhance** to send the brief and application type to the configured external AI service. Review the rewrite, answer questions in the fields under **Questions to clarify**, and select **Add answers to brief**. Choose the features you want to include. Extraction and architecture still run locally.

The generator accepts Booking and Inventory CRUD projects on the fixed FastAPI, React, and PostgreSQL template. Enhancement preserves the client's stated decisions, asks about unresolved requirements, and gives measurable acceptance criteria for optional suggestions. Excluded additions are listed under **Outside the supported template**.

## Agreement checking and sandbox validation

- Select **Check agreement across five interpretations** before extracting, or click **Check agreement** in Review before confirming. The review action saves your draft edits and checks extracted requirements against the saved brief. Fewer than three matches sends unresolved requirements to clarification. The activity sidebar compares first-sample matching with the five-sample threshold and counts recorded answers.
- For an end-to-end sandbox run, make an Inventory project with the brief “Require a unique SKU for each product. Prevent stock adjustments below zero.” Confirm it, generate architecture, then select **Run sandbox validation**. Keep Docker Desktop running and make the `node:24-bookworm` image available locally with `docker pull node:24-bookworm`.
- The sandbox runs requirement-tagged tests against a generated business-rule module for double-booking, duplicate SKUs, and negative stock. It applies a targeted guard after each supported failure and rechecks the result. Reports include the first run, up to three repair cycles, final coverage, and generated source in the architecture JSON.

Full web application generation, deployment, accounts, and a multi-brief research benchmark are future increments.
