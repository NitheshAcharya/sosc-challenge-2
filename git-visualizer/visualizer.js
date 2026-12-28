"use strict";

/*
  OpenSource Buddy — Git Command Visualizer
  -----------------------------------------
  Reads the lesson data from commands.js and turns the four-area picture into
  a small animated lesson. Nothing here runs Git: it only updates the page to
  show a safe, pretend repository.

  The module exposes one global function: window.GitVisualizer.init().
  script.js calls it once the page has loaded.
*/

(function () {
  const STATUS_LABELS = {
    modified: "modified",
    untracked: "new file",
    staged: "ready to save",
    clean: "up to date",
    updated: "updated",
    old: "old version",
    "not-tracked": "not tracked",
  };

  const AREA_NAMES = ["working", "staging", "local", "remote"];
  const BASE_MOVE_DURATION = 900;
  const BASE_STEP_READING = 1250;

  const TOKEN_ICONS = {
    file:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4"/></svg>',
    commit:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.4"/><path d="M12 3v5.6"/><path d="M12 15.4V21"/></svg>',
    badge:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-10Z"/></svg>',
    packet:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"/></svg>',
    branch:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.5" cy="5.5" r="2.2"/><circle cx="6.5" cy="18.5" r="2.2"/><circle cx="17.5" cy="8.5" r="2.2"/><path d="M6.5 7.7v8.6"/><path d="M6.5 15.5c0-3.2 2.2-5 5.4-5h3.4"/></svg>',
  };

  let commands = [];
  let activeCommand = null;
  let stepIndex = 0;
  let renderedFrame = null;
  let initialized = false;

  let playback = "idle"; // "idle" | "playing" | "paused"
  let playSession = 0;
  let stepTimer = null;
  let transitionSeq = 0;
  let activeTransition = null;
  let speed = 1;

  let elements = {};
  let areaCards = {};
  let flowConnectors = {};

  /* ----------------------------------------------------------------------
     Small DOM helpers
     ---------------------------------------------------------------------- */
  function createElement(tagName, className, text) {
    const element = document.createElement(tagName);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function emptyItem(message) {
    return createElement("li", "area-empty", message);
  }

  function retriggerClass(element, className) {
    if (!element) {
      return;
    }

    element.classList.remove(className);
    // Reading offsetWidth restarts the CSS animation.
    void element.offsetWidth;
    element.classList.add(className);
  }

  function findItemElements(key) {
    if (!key) {
      return [];
    }

    return Array.from(document.querySelectorAll("[data-item-key]")).filter(
      (element) => element.dataset.itemKey === key
    );
  }

  function isRenderedElement(element) {
    if (!element) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  }

  function itemsInArea(areaName) {
    const card = areaCards[areaName];

    if (!card) {
      return [];
    }

    return Array.from(card.querySelectorAll("[data-item-key]"));
  }

  /* ----------------------------------------------------------------------
     Reading the command data
     ---------------------------------------------------------------------- */
  function getCommand(commandId) {
    return commands.find((command) => command.id === commandId) || commands[0];
  }

  function getSpeedFromSelect() {
    const value = elements.speedSelect ? parseFloat(elements.speedSelect.value) : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  function getMoveDuration() {
    return Math.max(420, Math.round(BASE_MOVE_DURATION / speed));
  }

  function applySpeedVariable() {
    if (elements.simulator) {
      elements.simulator.style.setProperty(
        "--git-flow-duration",
        `${(0.85 / speed).toFixed(2)}s`
      );
    }
  }

  function renderCommandOptions() {
    elements.select.replaceChildren();

    commands.forEach((command) => {
      const option = document.createElement("option");
      option.value = command.id;
      option.textContent = command.command;
      elements.select.appendChild(option);
    });
  }

  function renderCommandDetails() {
    elements.heading.textContent = activeCommand.command;
    elements.badge.textContent = activeCommand.category;
    elements.syntax.textContent = activeCommand.syntax;
    elements.summary.textContent = activeCommand.meaning || activeCommand.summary || "";
    elements.why.textContent = activeCommand.why || "";
    elements.when.textContent = activeCommand.when || "";
    elements.realLife.textContent = activeCommand.realLife || "";
    elements.example.textContent = activeCommand.example;
    elements.exampleNote.textContent = activeCommand.exampleNote;
    elements.beforeText.textContent = activeCommand.before;
    elements.afterText.textContent = activeCommand.after;

    elements.mistakesList.replaceChildren();

    const mistakes =
      Array.isArray(activeCommand.mistakes) && activeCommand.mistakes.length > 0
        ? activeCommand.mistakes
        : [activeCommand.mistake].filter(Boolean);

    mistakes.forEach((mistake) => {
      elements.mistakesList.appendChild(createElement("li", "", mistake));
    });
  }

  /* ----------------------------------------------------------------------
     Rendering the four Git areas
     ---------------------------------------------------------------------- */
  function renderFileList(listElement, areaName, files, emptyMessage) {
    listElement.replaceChildren();

    if (files.length === 0) {
      listElement.appendChild(emptyItem(emptyMessage));
      return;
    }

    files.forEach((file) => {
      const statusKey = STATUS_LABELS[file.status] ? file.status : "untracked";
      const statusLabel = STATUS_LABELS[file.status] || file.status;

      const item = createElement("li", `file-chip file-chip--${statusKey}`);
      item.dataset.itemKey = `${areaName}:file:${file.name}`;

      const icon = createElement("span", "chip-icon", "");
      icon.setAttribute("aria-hidden", "true");

      const body = createElement("span", "file-body");
      const name = createElement("span", "file-name", file.name);
      const status = createElement(
        "span",
        `file-status file-status--${statusKey}`,
        statusLabel
      );

      body.append(name, status);
      item.append(icon, body);
      listElement.appendChild(item);
    });
  }

  function renderCommitList(listElement, areaName, commits, emptyMessage) {
    listElement.replaceChildren();

    if (commits.length === 0) {
      listElement.appendChild(emptyItem(emptyMessage));
      return;
    }

    commits.forEach((commit) => {
      const item = createElement(
        "li",
        `commit-chip${commit.kind === "merge" ? " commit-chip--merge" : ""}`
      );
      item.dataset.itemKey = `${areaName}:commit:${commit.hash}`;

      const mark = createElement("span", "commit-mark");
      mark.setAttribute("aria-hidden", "true");

      const body = createElement("div", "commit-body");
      const message = createElement("span", "commit-message", commit.message);
      const meta = createElement("span", "commit-meta");
      const hash = createElement("code", "commit-hash", commit.hash);

      meta.appendChild(hash);

      if (commit.kind) {
        const kindLabel = commit.kind === "merge" ? "merge commit" : commit.kind;
        meta.appendChild(createElement("span", "commit-kind", kindLabel));
      }

      body.append(message, meta);
      item.append(mark, body);
      listElement.appendChild(item);
    });
  }

  function renderCountTag(element, text) {
    element.replaceChildren();

    if (text) {
      element.appendChild(createElement("span", "area-tag", text));
    }
  }

  function renderBranchMeta(state) {
    elements.localMeta.replaceChildren();

    if (!state.repo) {
      return;
    }

    const repoBadge = createElement("span", "repo-badge", "Git project (.git)");
    repoBadge.dataset.itemKey = "local:repo";
    elements.localMeta.appendChild(repoBadge);

    state.branches.forEach((branch) => {
      const isCurrent = branch === state.branch;
      const chip = createElement(
        "span",
        `branch-chip${isCurrent ? " branch-chip--head" : ""}`,
        isCurrent ? `${branch} (you are here)` : branch
      );
      chip.dataset.itemKey = `local:branch:${branch}`;
      elements.localMeta.appendChild(chip);
    });
  }

  function renderRemoteMeta(state) {
    elements.remoteMeta.replaceChildren();

    if (state.hasRemote) {
      elements.remoteMeta.appendChild(
        createElement("span", "connection-chip connection-chip--on", "Connected to GitHub (origin)")
      );
    } else if (state.remote.length > 0) {
      elements.remoteMeta.appendChild(
        createElement("span", "connection-chip", "Lives on GitHub")
      );
    }
  }

  /* ----------------------------------------------------------------------
     Extra visual panels: status report, branches, history timeline
     ---------------------------------------------------------------------- */
  function hidePanel(panel) {
    panel.hidden = true;
    panel.classList.remove("is-revealing");
    panel.replaceChildren();
  }

  function renderStatusReport(frame) {
    const panel = elements.statusPanel;

    if (!frame.showStatusReport) {
      hidePanel(panel);
      return;
    }

    panel.hidden = false;
    panel.replaceChildren();

    const state = frame.state;
    const staged = state.staging.map((item) => item.name);
    const modified = state.working
      .filter((item) => item.status === "modified" || item.status === "old")
      .map((item) => item.name);
    const untracked = state.working
      .filter((item) => item.status === "untracked" || item.status === "not-tracked")
      .map((item) => item.name);

    const head = createElement("div", "workspace-extra-head");
    head.append(
      createElement("p", "workspace-extra-title", "Git's simple report"),
      createElement(
        "p",
        "workspace-extra-note",
        "git status only looks and tells you what it sees. Nothing moved or was saved."
      )
    );
    panel.appendChild(head);

    const groups = createElement("div", "status-groups");
    const groupConfig = [
      {
        key: "staged",
        title: "Ready to save",
        note: "Already in Staging Area",
        files: staged,
      },
      {
        key: "modified",
        title: "Edited, not ready yet",
        note: "Changed in Working Directory",
        files: modified,
      },
      {
        key: "untracked",
        title: "New file",
        note: "Git has not seen this file before",
        files: untracked,
      },
    ];

    groupConfig.forEach((group, index) => {
      if (group.files.length === 0) {
        return;
      }

      const groupEl = createElement("div", `status-group status-group--${group.key}`);
      groupEl.style.setProperty("--item-index", String(index));

      const title = createElement("span", "status-group-title", group.title);
      const note = createElement("span", "status-group-note", group.note);
      const files = createElement("span", "status-group-files");

      group.files.forEach((fileName) => {
        files.appendChild(createElement("span", "status-file", fileName));
      });

      groupEl.append(title, note, files);
      groups.appendChild(groupEl);
    });

    panel.appendChild(groups);
  }

  function renderBranchPanel(frame) {
    const panel = elements.branchPanel;

    if (!frame.branchMap || !Array.isArray(frame.branchMap.lanes)) {
      hidePanel(panel);
      return;
    }

    panel.hidden = false;
    panel.replaceChildren();

    const lanes = frame.branchMap.lanes;

    const head = createElement("div", "workspace-extra-head");
    head.append(
      createElement("p", "workspace-extra-title", "Branches in your project"),
      createElement(
        "p",
        "workspace-extra-note",
        "A branch is a separate line of work. Each dot below is a saved version (commit)."
      )
    );
    panel.appendChild(head);

    const map = createElement("div", "branch-map");

    lanes.forEach((lane) => {
      const laneClasses = ["branch-lane"];
      if (lane.current) {
        laneClasses.push("is-current");
      }
      if (lane.merged) {
        laneClasses.push("is-merged");
      }
      if (lane.name !== "main") {
        laneClasses.push("is-feature");
      }

      const laneEl = createElement("div", laneClasses.join(" "));
      laneEl.dataset.itemKey = `local:branch:${lane.name}`;

      const laneHead = createElement("div", "branch-lane-head");
      laneHead.appendChild(createElement("span", "branch-name", lane.name));

      if (lane.current) {
        laneHead.appendChild(createElement("span", "head-tag", "you are here"));
      }
      if (lane.merged) {
        laneHead.appendChild(createElement("span", "merged-tag", "joined into main"));
      }

      const track = createElement("div", "branch-track");

      lane.commits.forEach((commit) => {
        const node = createElement(
          "span",
          `branch-node${commit.kind === "merge" ? " branch-node--merge" : ""}`
        );
        node.dataset.itemKey = `local:commit:${commit.hash}`;
        node.title = `${commit.hash} — ${commit.message}`;

        const dot = createElement("span", "branch-node-dot");
        dot.setAttribute("aria-hidden", "true");
        const label = createElement("span", "branch-node-label", commit.message);

        node.append(dot, label);
        track.appendChild(node);
      });

      laneEl.append(laneHead, track);
      map.appendChild(laneEl);
    });

    panel.appendChild(map);

    const hasFeature = lanes.some((lane) => lane.name !== "main");
    const isMerged = lanes.some((lane) => lane.merged);
    let noteText = "Only main exists so far. It points at the latest saved version.";

    if (isMerged) {
      noteText =
        "The feature work has joined main through a merge commit. The feature branch still exists.";
    } else if (hasFeature) {
      noteText =
        "Both branches point at the same saved version. You are still on main until you switch.";
    }

    panel.appendChild(createElement("p", "branch-note", noteText));
  }

  function renderTimelinePanel(frame) {
    const panel = elements.timelinePanel;

    if (!frame.showTimeline) {
      hidePanel(panel);
      return;
    }

    panel.hidden = false;
    panel.replaceChildren();

    const commits = frame.state.local.slice().reverse();

    const head = createElement("div", "workspace-extra-head");
    head.append(
      createElement("p", "workspace-extra-title", "Saved versions in Local Repository"),
      createElement(
        "p",
        "workspace-extra-note",
        "Newest is at the top. git log only reads history, so nothing on your computer changes."
      )
    );
    panel.appendChild(head);

    const list = createElement("ol", "timeline-list");

    commits.forEach((commit, index) => {
      const item = createElement("li", "timeline-item");
      item.style.setProperty("--item-index", String(index));

      const marker = createElement("span", "timeline-marker");
      marker.setAttribute("aria-hidden", "true");

      const body = createElement("div", "timeline-body");
      const messageRow = createElement("div", "timeline-message-row");
      messageRow.appendChild(createElement("span", "timeline-message", commit.message));

      if (index === 0) {
        messageRow.appendChild(createElement("span", "timeline-newest", "newest"));
      }

      const meta = createElement("div", "timeline-meta");
      meta.appendChild(createElement("code", "timeline-hash", commit.hash));

      if (commit.kind === "merge") {
        meta.appendChild(createElement("span", "commit-kind", "merge commit"));
      }

      body.append(messageRow, meta);
      item.append(marker, body);
      list.appendChild(item);
    });

    panel.appendChild(list);
  }

  /* ----------------------------------------------------------------------
     Rendering a frame
     ---------------------------------------------------------------------- */
  function renderState(frame) {
    const state = frame.state;

    AREA_NAMES.forEach((areaName) => {
      const card = areaCards[areaName];
      const isHighlighted = Array.isArray(frame.highlight)
        ? frame.highlight.includes(areaName)
        : false;

      card.classList.toggle("is-active", !frame.inspect && isHighlighted);
      card.classList.toggle("is-inspecting", Boolean(frame.inspect) && isHighlighted);
    });

    Object.keys(flowConnectors).forEach((connectorNumber) => {
      const connector = flowConnectors[connectorNumber];
      const motion = Array.isArray(frame.flow)
        ? frame.flow.find((item) => String(item.connector) === String(connectorNumber))
        : null;

      connector.classList.toggle("is-flowing", Boolean(motion));
      connector.classList.toggle(
        "is-backward",
        Boolean(motion && motion.direction === "backward")
      );
    });

    renderCountTag(
      elements.workingMeta,
      state.repo ? "" : "Plain folder — Git is not watching yet"
    );
    renderCountTag(
      elements.stagingMeta,
      state.staging.length > 0 ? `${state.staging.length} ready to save` : ""
    );

    renderFileList(
      elements.workingItems,
      "working",
      state.working,
      state.repo ? "No files here yet." : "No files in this folder."
    );
    renderFileList(elements.stagingItems, "staging", state.staging, "Nothing here yet.");

    renderBranchMeta(state);
    renderCommitList(
      elements.localItems,
      "local",
      state.local,
      state.repo ? "No saved versions yet." : "No local project yet."
    );

    renderRemoteMeta(state);
    renderCommitList(
      elements.remoteItems,
      "remote",
      state.remote,
      state.hasRemote ? "Nothing sent to GitHub yet." : "Not connected yet."
    );

    renderStatusReport(frame);
    renderBranchPanel(frame);
    renderTimelinePanel(frame);
  }

  function revealPanel(kind) {
    let panel = null;

    if (kind === "status") {
      panel = elements.statusPanel;
    } else if (kind === "timeline") {
      panel = elements.timelinePanel;
    } else if (kind === "branch") {
      panel = elements.branchPanel;
    }

    if (panel && !panel.hidden) {
      retriggerClass(panel, "is-revealing");
    }
  }

  /* ----------------------------------------------------------------------
     Animated moves between areas
     ---------------------------------------------------------------------- */
  function collectStateKeys(state) {
    const keys = new Set();

    if (!state) {
      return keys;
    }

    state.working.forEach((item) => keys.add(`working:file:${item.name}`));
    state.staging.forEach((item) => keys.add(`staging:file:${item.name}`));
    state.local.forEach((item) => keys.add(`local:commit:${item.hash}`));
    state.remote.forEach((item) => keys.add(`remote:commit:${item.hash}`));

    if (state.repo) {
      keys.add("local:repo");
      state.branches.forEach((branch) => keys.add(`local:branch:${branch}`));
    }

    return keys;
  }

  function reverseMoves(moves) {
    return moves
      .slice()
      .reverse()
      .map((move) => ({
        fromKey: move.toKey || null,
        fromArea: move.toArea || null,
        toKey: move.fromKey || null,
        toArea: move.fromArea || null,
        kind: move.kind,
        label: move.label,
      }));
  }

  function captureSourceRects(moves) {
    return moves.map((move) => {
      let sourceElement = null;

      if (move.fromKey) {
        sourceElement = findItemElements(move.fromKey).find(isRenderedElement) || null;
      }

      if (!sourceElement && move.fromArea && areaCards[move.fromArea]) {
        sourceElement = areaCards[move.fromArea];
      }

      if (!sourceElement) {
        return null;
      }

      const rect = sourceElement.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    });
  }

  function markIncoming(moves, oldKeys) {
    const incoming = [];
    const seen = new Set();

    function mark(element) {
      if (!element || seen.has(element)) {
        return;
      }

      seen.add(element);
      element.classList.add("is-incoming");
      incoming.push(element);
    }

    moves.forEach((move) => {
      if (move.toKey) {
        findItemElements(move.toKey).forEach(mark);
        return;
      }

      if (move.toArea) {
        itemsInArea(move.toArea).forEach((element) => {
          if (!oldKeys.has(element.dataset.itemKey)) {
            mark(element);
          }
        });
      }
    });

    return incoming;
  }

  function destinationElements(move) {
    if (move.toKey) {
      const matches = findItemElements(move.toKey);
      if (matches.length > 0) {
        return matches;
      }
    }

    if (move.toArea) {
      const inArea = itemsInArea(move.toArea).filter((element) =>
        element.classList.contains("is-incoming")
      );
      if (inArea.length > 0) {
        return inArea;
      }
    }

    return [];
  }

  function revealElements(list) {
    list.forEach((element) => {
      if (!element) {
        return;
      }

      element.classList.remove("is-incoming");
      element.classList.remove("is-arrived");
      // Reading offsetWidth restarts the arrival pop animation.
      void element.offsetWidth;
      element.classList.add("is-arrived");

      window.setTimeout(() => {
        element.classList.remove("is-arrived");
      }, Math.max(420, Math.round(760 / speed)));
    });
  }

  function cancelActiveTransition() {
    transitionSeq += 1;

    if (!activeTransition) {
      return;
    }

    const previous = activeTransition;
    activeTransition = null;

    previous.timers.forEach((timer) => window.clearTimeout(timer));
    previous.tokens.forEach((record) => {
      if (record.anim) {
        try {
          record.anim.cancel();
        } catch (error) {
          // Ignore animations that already finished.
        }
      }
      record.el.remove();
    });
    previous.incoming.forEach((element) => element.classList.remove("is-incoming"));
  }

  function pauseActiveAnimations() {
    if (!activeTransition) {
      return;
    }

    activeTransition.tokens.forEach((record) => {
      if (record.anim && record.anim.playState === "running") {
        record.anim.pause();
      }
    });
  }

  function resumeActiveAnimations() {
    if (!activeTransition) {
      return;
    }

    activeTransition.tokens.forEach((record) => {
      if (record.anim && record.anim.playState === "paused") {
        record.anim.play();
      }
    });
  }

  function createToken(move) {
    const kind = move.kind || "file";
    const token = createElement("div", `git-fly-token git-fly-token--${kind}`);

    const icon = createElement("span", "git-fly-token-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = TOKEN_ICONS[kind] || TOKEN_ICONS.file;
    token.appendChild(icon);

    const label = createElement("span", "git-fly-token-label", move.label || "Moving");
    token.appendChild(label);

    return token;
  }

  function startMoveAnimation(moves, sources, oldKeys) {
    if (!moves || moves.length === 0) {
      return;
    }

    cancelActiveTransition();

    const seq = ++transitionSeq;
    const incoming = markIncoming(moves, oldKeys);
    const layerRect = elements.animationLayer.getBoundingClientRect();
    const duration = getMoveDuration();
    const stagger = Math.round(170 / speed);
    const transition = {
      seq,
      tokens: [],
      incoming,
      timers: [],
    };
    activeTransition = transition;

    let remaining = moves.length;

    moves.forEach((move, index) => {
      const destEls = destinationElements(move);
      const targetArea = move.toArea ? areaCards[move.toArea] : null;
      let targetRect =
        destEls.length > 0 && isRenderedElement(destEls[0])
          ? destEls[0].getBoundingClientRect()
          : targetArea
          ? targetArea.getBoundingClientRect()
          : layerRect;

      if (!targetRect || (targetRect.width === 0 && targetRect.height === 0)) {
        targetRect = targetArea ? targetArea.getBoundingClientRect() : layerRect;
      }

      const source = sources[index];
      const startX = source ? source.x - layerRect.left : layerRect.width / 2;
      const startY = source ? source.y - layerRect.top : layerRect.height / 2;
      const endX = targetRect.left + targetRect.width / 2 - layerRect.left;
      const endY = targetRect.top + targetRect.height / 2 - layerRect.top;
      const midX = startX + (endX - startX) * 0.5;
      const midY =
        startY +
        (endY - startY) * 0.5 -
        Math.min(42, Math.abs(endX - startX) * 0.12 + 18);

      const token = createToken(move);
      elements.animationLayer.appendChild(token);

      let anim = null;

      if (typeof token.animate === "function") {
        try {
          anim = token.animate(
            [
              {
                transform: `translate(${startX}px, ${startY}px) translate(-50%, -50%) scale(0.86)`,
                opacity: 0.72,
              },
              {
                transform: `translate(${midX}px, ${midY}px) translate(-50%, -50%) scale(1.08)`,
                opacity: 1,
                offset: 0.56,
              },
              {
                transform: `translate(${endX}px, ${endY}px) translate(-50%, -50%) scale(1)`,
                opacity: 1,
              },
            ],
            {
              duration,
              delay: index * stagger,
              easing: "cubic-bezier(0.22, 0.8, 0.3, 1)",
              fill: "both",
            }
          );
        } catch (error) {
          anim = null;
        }
      }

      const record = { el: token, anim, destEls };
      transition.tokens.push(record);

      const complete = () => {
        token.remove();
        transition.tokens = transition.tokens.filter((item) => item !== record);
        revealElements(destEls);
        remaining -= 1;

        if (remaining <= 0 && transitionSeq === seq) {
          revealElements(incoming);
          activeTransition = null;
        }
      };

      if (anim) {
        anim.finished
          .then(() => {
            if (transitionSeq === seq) {
              complete();
            }
          })
          .catch(() => {
            // Cancelled because the learner moved on; cleanup already happened.
          });
      } else {
        token.style.transform = `translate(${startX}px, ${startY}px) translate(-50%, -50%)`;
        token.style.transition = `transform ${duration}ms ease, opacity ${duration}ms ease`;
        window.requestAnimationFrame(() => {
          token.style.transform = `translate(${endX}px, ${endY}px) translate(-50%, -50%)`;
        });
        const timer = window.setTimeout(
          () => {
            if (transitionSeq === seq) {
              complete();
            }
          },
          duration + index * stagger
        );
        transition.timers.push(timer);
      }
    });
  }

  /* ----------------------------------------------------------------------
     Controls, progress, announcements, and playback
     ---------------------------------------------------------------------- */
  function updateControls() {
    const totalSteps = activeCommand.frames.length;

    elements.prevBtn.disabled = stepIndex === 0;
    elements.nextBtn.disabled = stepIndex === totalSteps - 1;
    elements.stepCounter.textContent = `Step ${stepIndex + 1} of ${totalSteps}`;

    elements.stepDots.replaceChildren();

    for (let index = 0; index < totalSteps; index += 1) {
      const dot = createElement("span", "step-dot");

      if (index === stepIndex) {
        dot.classList.add("is-current");
      } else if (index < stepIndex) {
        dot.classList.add("is-done");
      }

      elements.stepDots.appendChild(dot);
    }

    if (elements.stepProgressFill) {
      elements.stepProgressFill.style.width = `${Math.round(
        ((stepIndex + 1) / totalSteps) * 100
      )}%`;
    }

    elements.playBtn.disabled = playback === "playing";
    elements.pauseBtn.disabled = playback !== "playing";

    let statusText = "Ready to watch";

    if (playback === "playing") {
      statusText = "Playing animation...";
    } else if (playback === "paused") {
      statusText = "Paused — press Play Animation to continue.";
    } else if (stepIndex === totalSteps - 1 && totalSteps > 1) {
      statusText = "Last step reached — press Replay to watch again.";
    }

    elements.playbackStatus.textContent = statusText;
  }

  function renderStep(options = {}) {
    const frame = activeCommand.frames[stepIndex];
    const prevFrame = renderedFrame;
    const hasMoves = Boolean(
      options.animate && options.moves && options.moves.length > 0
    );

    cancelActiveTransition();

    const sources = hasMoves ? captureSourceRects(options.moves) : null;
    const oldKeys = prevFrame ? collectStateKeys(prevFrame.state) : new Set();

    elements.flowTitle.textContent = frame.title;
    elements.flowDescription.textContent = frame.description;
    elements.flowChangeText.textContent = frame.change || frame.description;

    retriggerClass(elements.stepCopy, "is-entering");
    retriggerClass(elements.changeCallout, "is-entering");

    renderState(frame);
    renderedFrame = frame;

    if (hasMoves) {
      startMoveAnimation(options.moves, sources, oldKeys);
    } else if (options.reveal) {
      revealPanel(options.reveal);
    }

    updateControls();

    if (options.announce) {
      const prefix = options.prefix ? `${options.prefix} ` : "";
      const totalSteps = activeCommand.frames.length;

      elements.liveRegion.textContent = `${prefix}Step ${stepIndex + 1} of ${totalSteps}. ${frame.title}. ${frame.description}`;
    }
  }

  function clearPlaybackTimer() {
    if (stepTimer) {
      window.clearTimeout(stepTimer);
      stepTimer = null;
    }
  }

  function stopPlayback() {
    playSession += 1;
    clearPlaybackTimer();
    playback = "idle";
  }

  function pausePlayback() {
    if (playback !== "playing") {
      return;
    }

    playSession += 1;
    clearPlaybackTimer();
    playback = "paused";
    pauseActiveAnimations();
    updateControls();
  }

  function finishPlayback() {
    playSession += 1;
    clearPlaybackTimer();
    playback = "idle";
    updateControls();
    elements.playbackStatus.textContent =
      "Animation finished — press Replay to watch again.";
  }

  function advanceToNextStep(options = {}) {
    const totalSteps = activeCommand.frames.length;

    if (stepIndex >= totalSteps - 1) {
      return false;
    }

    // Each frame stores the transition that plays when moving INTO it.
    const nextFrame = activeCommand.frames[stepIndex + 1];
    const transition = nextFrame.transition || {};
    const moves = Array.isArray(transition.moves) ? transition.moves : [];

    stepIndex += 1;

    renderStep({
      animate: moves.length > 0,
      moves,
      reveal: transition.reveal || null,
      announce: options.announce !== false,
    });

    return true;
  }

  function runPlaybackLoop(session, isFirstWait) {
    clearPlaybackTimer();

    if (session !== playSession || playback !== "playing") {
      return;
    }

    const totalSteps = activeCommand.frames.length;
    const moveDuration = getMoveDuration();

    if (stepIndex >= totalSteps - 1) {
      const waitBeforeFinish = moveDuration + Math.round(480 / speed);

      stepTimer = window.setTimeout(() => {
        if (session !== playSession || playback !== "playing") {
          return;
        }
        finishPlayback();
      }, waitBeforeFinish);
      return;
    }

    const readingTime = Math.round(BASE_STEP_READING / speed);
    const wait = isFirstWait
      ? moveDuration
      : moveDuration + readingTime;

    stepTimer = window.setTimeout(() => {
      if (session !== playSession || playback !== "playing") {
        return;
      }

      advanceToNextStep({ announce: true });
      runPlaybackLoop(session, false);
    }, wait);
  }

  function startPlayback() {
    if (playback === "playing") {
      return;
    }

    if (playback === "paused") {
      const session = ++playSession;
      playback = "playing";
      resumeActiveAnimations();
      updateControls();
      runPlaybackLoop(session, false);
      return;
    }

    if (stepIndex >= activeCommand.frames.length - 1) {
      stepIndex = 0;
      renderStep({ announce: true, prefix: "Starting from the beginning." });
    }

    const session = ++playSession;
    playback = "playing";
    updateControls();
    runPlaybackLoop(session, true);
  }

  function handleReplay() {
    stopPlayback();
    stepIndex = 0;
    renderStep({ announce: true, prefix: "Replay." });

    const session = ++playSession;
    playback = "playing";
    updateControls();
    runPlaybackLoop(session, true);
  }

  /* ----------------------------------------------------------------------
     Selecting a command and moving through its steps
     ---------------------------------------------------------------------- */
  function selectCommand(commandId, announce) {
    stopPlayback();
    activeCommand = getCommand(commandId);
    stepIndex = 0;
    elements.select.value = activeCommand.id;

    renderCommandDetails();
    renderStep({
      announce,
      prefix: announce ? `Selected ${activeCommand.command}.` : "",
    });
  }

  function goToPreviousStep() {
    stopPlayback();

    if (stepIndex === 0) {
      return;
    }

    const leavingFrame = activeCommand.frames[stepIndex];
    const transition = leavingFrame.transition || {};
    const moves = reverseMoves(
      Array.isArray(transition.moves) ? transition.moves : []
    );

    stepIndex -= 1;

    renderStep({
      animate: moves.length > 0,
      moves,
      announce: true,
    });
  }

  function goToNextStep() {
    stopPlayback();

    if (stepIndex >= activeCommand.frames.length - 1) {
      return;
    }

    advanceToNextStep({ announce: true });
  }

  function resetSimulation() {
    stopPlayback();
    stepIndex = 0;
    renderStep({ announce: true, prefix: "Reset." });
  }

  function handleSelectChange() {
    selectCommand(elements.select.value, true);
  }

  function handleSpeedChange() {
    speed = getSpeedFromSelect();
    applySpeedVariable();

    if (playback === "playing") {
      clearPlaybackTimer();
      runPlaybackLoop(playSession, false);
    }
  }

  /* ----------------------------------------------------------------------
     Setup
     ---------------------------------------------------------------------- */
  function init() {
    if (initialized) {
      return;
    }

    commands = Array.isArray(window.GIT_COMMANDS) ? window.GIT_COMMANDS : [];

    if (commands.length === 0) {
      return;
    }

    elements = {
      simulator: document.getElementById("git-simulator"),
      select: document.getElementById("git-command-select"),
      heading: document.getElementById("git-command-heading"),
      badge: document.getElementById("git-command-badge"),
      syntax: document.getElementById("git-command-syntax"),
      summary: document.getElementById("git-command-summary"),
      why: document.getElementById("git-command-why"),
      when: document.getElementById("git-command-when"),
      realLife: document.getElementById("git-command-reallife"),
      example: document.getElementById("git-command-example"),
      exampleNote: document.getElementById("git-command-example-note"),
      flowTitle: document.getElementById("git-flow-title"),
      flowDescription: document.getElementById("git-flow-description"),
      flowChangeText: document.getElementById("git-flow-change-text"),
      stepCopy: document.querySelector(".flow-step-copy"),
      changeCallout: document.getElementById("git-flow-change"),
      workingMeta: document.getElementById("git-working-meta"),
      workingItems: document.getElementById("git-working-items"),
      stagingMeta: document.getElementById("git-staging-meta"),
      stagingItems: document.getElementById("git-staging-items"),
      localMeta: document.getElementById("git-local-meta"),
      localItems: document.getElementById("git-local-items"),
      remoteMeta: document.getElementById("git-remote-meta"),
      remoteItems: document.getElementById("git-remote-items"),
      animationLayer: document.getElementById("git-animation-layer"),
      statusPanel: document.getElementById("git-status-report"),
      branchPanel: document.getElementById("git-branch-panel"),
      timelinePanel: document.getElementById("git-timeline-panel"),
      beforeText: document.getElementById("git-before-text"),
      afterText: document.getElementById("git-after-text"),
      mistakesList: document.getElementById("git-mistakes-list"),
      prevBtn: document.getElementById("git-prev"),
      nextBtn: document.getElementById("git-next"),
      resetBtn: document.getElementById("git-reset"),
      playBtn: document.getElementById("git-play"),
      pauseBtn: document.getElementById("git-pause"),
      replayBtn: document.getElementById("git-replay"),
      speedSelect: document.getElementById("git-speed"),
      playbackStatus: document.getElementById("git-playback-status"),
      stepCounter: document.getElementById("git-step-counter"),
      stepProgressFill: document.getElementById("git-step-progress-fill"),
      stepDots: document.getElementById("git-step-dots"),
      liveRegion: document.getElementById("git-live-region"),
    };

    const requiredElements = [
      "simulator", "select", "heading", "badge", "syntax", "summary", "why",
      "when", "realLife", "example", "exampleNote", "flowTitle",
      "flowDescription", "flowChangeText", "stepCopy", "changeCallout",
      "workingMeta", "workingItems", "stagingMeta", "stagingItems", "localMeta",
      "localItems", "remoteMeta", "remoteItems", "animationLayer", "statusPanel",
      "branchPanel", "timelinePanel", "beforeText", "afterText", "mistakesList",
      "prevBtn", "nextBtn", "resetBtn", "playBtn", "pauseBtn", "replayBtn",
      "speedSelect", "playbackStatus", "stepCounter", "stepProgressFill",
      "stepDots", "liveRegion",
    ];

    if (requiredElements.some((key) => !elements[key])) {
      return;
    }

    document.querySelectorAll(".area-card").forEach((card) => {
      areaCards[card.dataset.area] = card;
    });

    document.querySelectorAll(".flow-connector").forEach((connector) => {
      flowConnectors[connector.dataset.connector] = connector;
    });

    speed = getSpeedFromSelect();
    applySpeedVariable();

    renderCommandOptions();

    elements.select.addEventListener("change", handleSelectChange);
    elements.prevBtn.addEventListener("click", goToPreviousStep);
    elements.nextBtn.addEventListener("click", goToNextStep);
    elements.resetBtn.addEventListener("click", resetSimulation);
    elements.playBtn.addEventListener("click", startPlayback);
    elements.pauseBtn.addEventListener("click", pausePlayback);
    elements.replayBtn.addEventListener("click", handleReplay);
    elements.speedSelect.addEventListener("change", handleSpeedChange);

    initialized = true;

    // Show the first command in its "Before" state.
    selectCommand(commands[0].id, false);
  }

  window.GitVisualizer = Object.freeze({ init });
})();
