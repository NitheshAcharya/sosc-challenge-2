# OpenSource Buddy

**SOSC Recruitment Round 2 Technical Challenge — Challenge 2 (Build with Open Source AI)**

A beginner-friendly web toolkit that makes contributing to open source easier. Built with plain HTML, CSS, and JavaScript — zero external dependencies — plus a small Node.js/Vercel backend for the optional AI Bonus feature.

> **Live site:** [https://sosc-challenge-2.vercel.app/](https://sosc-challenge-2.vercel.app/)  
> **Repository:** [https://github.com/NitheshAcharya/sosc-challenge-2](https://github.com/NitheshAcharya/sosc-challenge-2)

---

## The Problem

First-time open-source contributors often get stuck before making their first pull request because:

- **GitHub repositories and issues feel overwhelming:** technical terms, unfamiliar folder structures, long READMEs, and no clear starting point.
- **Git commands feel abstract and risky:** beginners hear terms like *staging area*, *branch*, *merge*, and *pull request* without seeing what actually moves or where commits live.
- **Starting points are hard to spot:** newcomers struggle to identify which files matter, what needs review, or how to walk from *fork* to *pull request* safely.

---

## What OpenSource Buddy Does

OpenSource Buddy brings three beginner-first tools together in one site:

### 1. Git Command Visualizer (`git-visualizer.html`)
- Step-by-step visual animations for everyday Git commands (`init`, `status`, `add`, `commit`, `push`, `pull`, `clone`, `branch`, `merge`, `log`).
- Shows files and commits moving across **Working Directory**, **Staging Area**, **Local Repository**, and **Remote Repository**.
- 100% simulated — no real Git commands are executed.

### 2. GitHub Repository Analyzer (`repository-analyzer.html`)
Paste any public GitHub repository or issue URL to explore it before contributing:

- **Universal Repository Scanning:** Uses GitHub's recursive Git Trees API (with a bounded directory-walk fallback for truncated trees) and paginated issues/labels.
- **Configurable Scan Modes:**

  | Mode | Upper Limit | Best For |
  |---|---:|---|
  | **Quick Scan** (default) | Up to 120 files | Fast first look |
  | **Standard Scan** | Up to 300 files | Medium repositories |
  | **Deep Scan** | Up to 500 files | Broadest coverage |

  *Scan limits are upper bounds, not guarantees — exclusions, file size/character limits, and download failures can reduce what is analyzed.*

- **Smart Prioritization & Skip Reporting:** Prioritizes entry points, core modules (`auth`, `routes`, `api`, `db`, `config`, etc.), manifests, and documentation; skips `node_modules`, `vendor`, `dist`, `build`, `coverage`, `.git`, generated/minified, and binary files; and lists skipped counts and sample paths by reason.
- **Multi-Language Static Checks (11 languages):** Lightweight browser-side rules for JavaScript, TypeScript, Python, Java, C, C++, HTML, CSS, PHP, Go, and Ruby — with deduplication, exact file/line evidence, secret redaction, severity (`Critical`, `High`, `Medium`, `Low`, `Informational`), confidence, beginner explanation, why it matters, suggested correction, and confirmed vs. manual-review status.
- **Interactive Filters:** Filter findings by severity, severity level, language, finding category, and file path.
- **Cross-File Architecture Map:** Identifies likely entry points, route-like definitions, module roles, local import relationships, and unresolved local references.
- **Dependency & Config Review:** Parses `package.json`, `requirements.txt`, `pyproject.toml` (including multi-line PEP 621), `pom.xml`, `Cargo.toml`, `go.mod`, `composer.json`, and `Gemfile`. Flags missing `.env.example`, possible undeclared dependencies, and redacted suspicious config patterns. *(Package registries are not queried, so outdated versions are not claimed.)*
- **Contribution Opportunity Finder:** Clearly separates real open GitHub issues (and real labels like `good first issue` / `help wanted`) from analyzer-inferred opportunities and manual-review areas.
- **Analysis Dashboard & Coverage Formula:** Displays repo metadata, branch, scan mode, duration, discovered/supported/selected/analyzed/skipped/failed counts, detected languages, findings by severity, and:
  ```text
  Coverage = Successfully analyzed files / Supported files selected for analysis × 100
  ```
  *Coverage measures file-processing coverage, not bug-detection accuracy.*
- **Export Report:** Download secret-redacted **JSON** or **Markdown** reports.
- **Retry Failed Downloads:** Re-requests only failed raw file downloads without re-spending GitHub REST API quota.

### 3. Git Learning Guide (`git-learning-guide.html`)
A five-stage interactive Git course with **10 standardized lessons** (meaning, why, when, syntax, real-world example, expected output, common mistakes, practice task), **30 exercises**, and a **final open-source contribution simulation**:

| Stage | Topic | Included |
|---|---|---|
| **Stage 1** | Git fundamentals | `git init`, `git status`, `git log` |
| **Stage 2** | Basic Git commands | `git add`, `git commit` |
| **Stage 3** | Branching & merging | `git branch`, `git merge` |
| **Stage 4** | GitHub collaboration | `git clone`, `git pull`, `git push` |
| **Stage 5** | Open-source contribution workflow | 7-step simulation (**Fork → Clone → Branch → Change → Commit → Push → Pull Request**) |

- **Animation Controls:** Play/Pause, Next, Previous, Reset, Replay, and Speed control (`0.5×`–`2×`).
- **Safe Simulated Terminal:** Enter-key input, arrow-key history, `clear`, `git help`, reset, command chaining (`&&` and `;`), typo hints, and live repository state inspector — nothing runs on your real computer.
- **Practice Challenges:** **Beginner** (10), **Intermediate** (10), and **Advanced** (10) exercises.
- **Progress Dashboard:** Tracks lessons completed, exercises completed, correct attempts, and current stage in `localStorage` with a two-click **Reset progress** button.

---

## How to Run It Locally

### Prerequisites
- **Node.js 18 or newer** (for running the optional AI Assistant backend and automated tests).
- No `npm install` is required — this project has **zero external dependencies**.

### 1. Clone the repository
```bash
git clone https://github.com/NitheshAcharya/sosc-challenge-2.git
cd sosc-challenge-2
```

### 2. Start the server
```bash
node server/server.js
```
*(Or `npm start` — on Windows PowerShell, `npm.cmd start` also works if script execution is restricted.)*

### 3. Open in your browser
- **Home:** `http://127.0.0.1:4173/`
- **Git Command Visualizer:** `http://127.0.0.1:4173/git-visualizer.html`
- **GitHub Repository Analyzer:** `http://127.0.0.1:4173/repository-analyzer.html`
- **Git Learning Guide:** `http://127.0.0.1:4173/git-learning-guide.html`

Stop the server anytime with `Ctrl + C`.

> **Without the backend:** The Git Command Visualizer, Git Learning Guide, and all deterministic Repository Analyzer checks work directly as static pages. Only the optional **AI Repository Assistant** requires the backend (`/api/assistant`).

### 4. Run tests
```bash
node --test server/server.test.js
```

---

## Bonus Challenge: Optional AI Repository Assistant

The Repository Analyzer includes an optional **AI Repository Assistant** in an adjustable right sidebar (drag the divider to resize, or click `×` / **Hide AI Assistant** to collapse). It sends a compact, secret-redacted summary of the analyzer results (facts, scan stats, architecture, dependency review, inferred opportunities, and up to 16 findings — never full source files) to **Groq Cloud** through a server-side proxy so the API key is never exposed in the browser.

### Screenshot
> *Add a screenshot of the AI Repository Assistant sidebar here before submitting, e.g. save `docs/ai-assistant.png` and uncomment the line below:*
>
> `![AI Repository Assistant](docs/ai-assistant.png)`

### Add your API key locally
1. Create a free API key in the [Groq Cloud Console](https://console.groq.com/keys).
2. Copy the safe template file to `.env`:
   - **Windows (PowerShell):**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```
3. Open `.env` and add your key:
   ```env
   GROQ_API_KEY=your_real_groq_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b
   ```
4. Restart the server (`node server/server.js`) and open `http://127.0.0.1:4173/repository-analyzer.html`.
5. **Security:** `.env` is ignored by both `.gitignore` and `.vercelignore`. **Never** commit `.env`, paste your key into frontend files, or upload `.env` using GitHub's web uploader.

### Deploy to Vercel
1. Push your repository to GitHub (confirm `.env` is **not** committed).
2. Import the repository in [Vercel](https://vercel.com/):
   - **Framework Preset:** `Other`
   - **Build Command:** *(leave empty)*
   - **Output Directory:** *(leave empty)*
3. Under **Project Settings → Environment Variables**, add:
   - `GROQ_API_KEY` = your real Groq API key
   - *(Optional)* `GROQ_MODEL` = `openai/gpt-oss-120b`
4. Click **Deploy**. Vercel serves the static pages and automatically deploys `api/assistant.js` and `api/assistant/status.js` as serverless functions.

---

## Project Structure

```text
sosc-challenge-2/
├── index.html                  # Landing page
├── git-visualizer.html         # Tool 01: Git Command Visualizer
├── repository-analyzer.html    # Tool 02: GitHub Repository Analyzer + AI sidebar
├── git-learning-guide.html     # Tool 03: 5-stage Git Learning Guide + capstone
├── style.css                   # Shared styles (responsive & accessible)
├── script.js                   # Shared navigation & UI helpers
├── git-visualizer/             # Visualizer commands & animation engine
├── repo-analyzer/              # Scanner, 11-language checks, architecture, export, AI UI
├── git-guide/                  # Lessons, simulator, 30 exercises, 7-step capstone
├── issue-explainer/            # Issue explanation helper module
├── api/                        # Vercel Serverless Functions (Groq proxy + status)
│   ├── assistant.js
│   ├── assistant/status.js
│   └── _lib/assistant.js       # Shared backend logic (private helper folder)
├── server/                     # Local Node.js dev server + automated tests
│   ├── server.js
│   └── server.test.js
├── vercel.json                 # Vercel function limits, headers, and rewrites
├── .vercelignore               # Excludes server/, .env*, and .git from Vercel uploads
├── .env.example                # Safe environment variable template (no real keys)
├── .gitignore                  # Ignores .env, keys, logs, and node_modules
├── package.json                # Node >=18 metadata and start/test scripts
├── README.md                   # Project documentation
├── AI-LOG.md                   # Author's own AI reflection log
└── ai-session.md               # Exported AI session chat
```

---

## Known Limitations & Privacy

- **Public GitHub data only:** Unauthenticated requests use GitHub's public REST API (60 requests/hour per IP). Private repositories are not supported.
- **Rule-based static checks:** Browser-side analyzers are lightweight helpers, not full compilers, linters, or security audits (tools like ESLint, Ruff, `tsc`, `javac`, `gcc`, `go vet`, RuboCop, and PHPStan are not executed).
- **No repository code execution:** Analyzed code is downloaded as text only and never executed or modified.
- **Redacted outputs:** Common secret patterns (API keys, private keys, tokens, credentials in URLs) are redacted in displayed evidence, exported reports, and optional AI requests.
- **AI is optional:** Every tool outside the AI Repository Assistant sidebar works without any API key or backend.
