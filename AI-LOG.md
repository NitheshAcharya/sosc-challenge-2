# AI-LOG

## 1. Which tool and which model did you use?
- **Tool:** OpenCode desktop app
- **Model:** DeepSeek V4.1 Flash 1214
- **Hugging Face link:** [https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214)
- **Bonus Challenge API model (optional feature only):** Groq Cloud `qwen/qwen3.8-27b`

## 2. Which prompt helped you the most, and why?

```text
I am building a project called OpenSource Buddy

The problem:
Beginners struggle to understand GitHub issues
because they contain technical descriptions.

My solution:
A beginner-friendly website that accepts a
public GitHub issue URL and explains the issue.

Technologies:
HTML, CSS and JavaScript.

Requirements:
1. Keep the project beginner-friendly.
2. Use separate HTML, CSS and JS files.
3. Use the GitHub REST API to fetch public issues.
4. Display the issue title and description.
5. Display a beginner-friendly explanation.
6. Show required skills and suggested steps.
7. Handle invalid URLs and API errors.
8. Do not use paid services.
9. Do not add an AI API inside the website.
10. Explain the purpose of each file.

Create this folder structure:
sosc-challenge-2/
  index.html
  style.css
  script.js
  git-visualizer/
    visualizer.js
    commands.js
  issue-explainer/
    issue.js
  assets/
  README.md
  .gitignore

First, explain the project structure.
Do not generate all the code at once.
Build one feature at a time and explain it.
```

- **Why it helped:** It gave the whole project structure upfront and showed which files to use initially before building each feature.

## 3. When was the AI wrong? How did you find out, and what did you do?
- **What went wrong:** The AI put all features on one single page (Home, Git Visualizer, Repository Analyzer, and Git Learning Guide), and in the Git Visualizer it gave only text explanations instead of visual animations.
- **How I found out:** I spotted both issues at first glance as soon as I opened the website.
- **What I did to fix it:** I asked the AI to split the tools into separate pages and clearly described how the Git Visualizer should look and animate.

## 4. Which important decision did you make yourself, and why?
- **Decision:** I added the interactive command prompt (simulated terminal) to the Git Learning Guide, and moved the AI Assistant from the bottom of the page into a right sidebar.
- **Why:** Learning with live examples helps users remember Git commands better, and placing the AI Assistant at the bottom meant users might miss it completely.
