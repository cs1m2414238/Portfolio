window.openPopup = function() {
  const popup = document.getElementById("terminalPopup");
  const scrim = document.getElementById("popupScrim");
  const historyEl = document.getElementById("terminalHistory");
  const input = document.getElementById("terminalInput");
  const terminalBody = document.getElementById("terminalBody");
  const windowEl = popup?.querySelector(".terminal-window");
  if (!popup || !scrim || !historyEl || !input || !terminalBody || !windowEl) return;

  // Start each session centered, with the default window size.
  for (const property of ["left", "top", "transform", "margin"]) {
    popup.style[property] = "";
  }
  windowEl.style.width = "";
  windowEl.style.height = "";
  terminalBody.style.maxHeight = "";
  terminalBody.scrollTop = 0;
  historyEl.innerHTML = '<div class="terminal-row">Terminal ready. Type <span class="info">help</span> for commands.</div>';
  input.value = "";

  document.body.style.overflow = "hidden";
  popup.classList.add("is-open");
  scrim.classList.add("is-open");
  popup.inert = false;
  popup.setAttribute("aria-hidden", "false");
  input.focus({ preventScroll: true });
};

window.closePopup = function() {
  const popup = document.getElementById("terminalPopup");
  const scrim = document.getElementById("popupScrim");
  if (!popup || !scrim) return;
  document.body.style.overflow = "";   // to prevent scroll of main page 
  popup.classList.remove("is-open");
  scrim.classList.remove("is-open");
  popup.inert = true;
  popup.setAttribute("aria-hidden", "true");
};

document.addEventListener("DOMContentLoaded", () => {
  const popup = document.getElementById("terminalPopup");
  const windowEl = popup?.querySelector(".terminal-window");
  const handle = popup?.querySelector(".terminal-resize-handle");
  const header = windowEl?.querySelector(".terminal-header");

  if (!popup || !windowEl || !handle || !header) return;

  // Terminal dragging and positioning
  let isDragging = false;
  let isResizing = false;
  let dragStartX = 0, dragStartY = 0;
  let initialLeft = 0, initialTop = 0;
  let startWidth = 0, startHeight = 0;
  let startX = 0, startY = 0;

  // Capture centered layout coordinates and apply as absolute pixels
  function pinPosition() {
    if (!popup.style.left || popup.style.left === "50%") {
      const rect = popup.getBoundingClientRect();
      popup.style.left = `${rect.left}px`;
      popup.style.top = `${rect.top}px`;
      popup.style.transform = "none";
      popup.style.margin = "0";
    }
  }

  // Drag Handlers
  header.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return; // Left click only
    if (e.target.closest(".terminal-dots")) return; // Don't drag on close/buttons
    if (isResizing) return;

    startDrag(e.clientX, e.clientY);
    e.preventDefault();
  });

  header.addEventListener("touchstart", (e) => {
    if (e.target.closest(".terminal-dots")) return;
    if (isResizing) return;

    const touch = e.touches[0];
    startDrag(touch.clientX, touch.clientY);
    e.preventDefault();
  });

  function startDrag(clientX, clientY) {
    isDragging = true;
    popup.classList.add("is-dragging");
    pinPosition();

    const rect = popup.getBoundingClientRect();
    initialLeft = rect.left;
    initialTop = rect.top;

    dragStartX = clientX;
    dragStartY = clientY;
  }

  function updateDrag(clientX, clientY) {
    if (!isDragging) return;

    const dx = clientX - dragStartX;
    const dy = clientY - dragStartY;

    let left = initialLeft + dx;
    let top = initialTop + dy;

    // Bounds check to keep header inside viewport
    const headerHeight = header.offsetHeight;
    const popupWidth = popup.offsetWidth;

    left = Math.max(-popupWidth + 100, Math.min(left, window.innerWidth - 100));
    top = Math.max(0, Math.min(top, window.innerHeight - headerHeight));

    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  }

  function stopDrag() {
    if (isDragging) {
      isDragging = false;
      popup.classList.remove("is-dragging");
    }
  }

  // Resize Handlers
  function startResize(clientX, clientY) {
    isResizing = true;
    popup.classList.add("is-dragging");
    pinPosition();

    startWidth = windowEl.offsetWidth;
    startHeight = windowEl.offsetHeight;
    startX = clientX;
    startY = clientY;

    document.body.style.userSelect = "none";
  }

  function updateSize(clientX, clientY) {
    if (!isResizing) return;

    const width = startWidth + (clientX - startX);
    const height = startHeight + (clientY - startY);

    const maxWidth = window.innerWidth * 0.95;
    const maxHeight = window.innerHeight * 0.85;

    const newWidth = Math.min(maxWidth, Math.max(320, width));
    const newHeight = Math.max(200, Math.min(height, maxHeight));

    windowEl.style.width = `${newWidth}px`;
    windowEl.style.height = `${newHeight}px`;

    const bodyEl = windowEl.querySelector(".terminal-body");
    const headerEl = windowEl.querySelector(".terminal-header");

    if (bodyEl && headerEl) {
      bodyEl.style.maxHeight = `${newHeight - headerEl.offsetHeight}px`;
    }
  }

  function stopResize() {
    if (isResizing) {
      isResizing = false;
      popup.classList.remove("is-dragging");
      document.body.style.userSelect = "";
    }
  }

  // Shared Global Listeners for Drag & Resize
  document.addEventListener("mousemove", (e) => {
    if (isDragging) updateDrag(e.clientX, e.clientY);
    if (isResizing) updateSize(e.clientX, e.clientY);
  });

  document.addEventListener("mouseup", () => {
    stopDrag();
    stopResize();
  });

  document.addEventListener("touchmove", (e) => {
    if (!isDragging && !isResizing) return;
    const touch = e.touches[0];
    if (isDragging) updateDrag(touch.clientX, touch.clientY);
    if (isResizing) updateSize(touch.clientX, touch.clientY);
    e.preventDefault();
  }, { passive: false });

  document.addEventListener("touchend", () => {
    stopDrag();
    stopResize();
  });

  handle.addEventListener("mousedown", (e) => {
    startResize(e.clientX, e.clientY);
    e.preventDefault();
  });

  handle.addEventListener("touchstart", (e) => {
    const touch = e.touches[0];
    startResize(touch.clientX, touch.clientY);
    e.preventDefault();
  });

  // Keep resized dimensions within bounds on viewport changes
  window.addEventListener("resize", () => {
    const maxWidth = window.innerWidth * 0.95;
    const maxHeight = window.innerHeight * 0.85;

    if (windowEl.offsetWidth > maxWidth) {
      windowEl.style.width = `${maxWidth}px`;
    }
    if (windowEl.offsetHeight > maxHeight) {
      windowEl.style.height = `${maxHeight}px`;
    }
  });


  // Command execution and input handling
  const form = document.getElementById("terminalForm");
  const input = document.getElementById("terminalInput");
  const historyEl = document.getElementById("terminalHistory");
  const terminalBody = document.getElementById("terminalBody");

  if (!form || !input || !historyEl || !terminalBody) return;

  const cmdHistory = [];
  let historyIndex = -1;

  terminalBody.addEventListener("click", event => {
    if (event.target === terminalBody) input.focus({ preventScroll: true });
  });

  historyEl.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    const section = link && document.getElementById(link.hash.slice(1));
    if (!section) return;
    event.preventDefault();
    window.closePopup();
    section.scrollIntoView({ behavior: "smooth" });
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    executeCommand(input.value.trim());
  });

  input.addEventListener("keydown", e => {
    if (e.isComposing) return;

    if (e.key === "Escape") {
      window.closePopup();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      
      if (historyIndex === -1) {
        historyIndex = cmdHistory.length - 1;
      } else if (historyIndex > 0) {
        historyIndex--;
      }
      input.value = cmdHistory[historyIndex];
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex === -1) return;
      
      if (historyIndex < cmdHistory.length - 1) {
        historyIndex++;
        input.value = cmdHistory[historyIndex];
      } else {
        historyIndex = -1;
        input.value = "";
      }
    }
  });

  function executeCommand(cmdText) {
    input.value = "";
    historyIndex = -1;

    // Append user command to history log
    const promptRow = document.createElement("div");
    promptRow.className = "terminal-row";
    promptRow.innerHTML = `<span class="prompt">priyanshu@portfolio:~$</span> <bdi dir="ltr">${escapeHTML(cmdText)}</bdi>`;
    historyEl.appendChild(promptRow);

    if (cmdText.trim() === "") {
      scrollToBottom();
      return;
    }

    cmdHistory.push(cmdText);
    if (cmdHistory.length > 50) cmdHistory.shift();

    const args = cmdText.split(/\s+/);
    const cmd = args[0].toLowerCase();
    let output = "";

    switch (cmd) {
      case "help":
        output = `Available commands:<br>
  - <span class="info">about</span>: Learn more about Priyanshu Sharma<br>
  - <span class="info">skills</span>: Display core programming stack & tools<br>
  - <span class="info">projects</span>: List featured software engineering work<br>
  - <span class="info">stats</span>: Show problems solved by platform<br>
  - <span class="info">stats refresh</span>: Refresh coding profile stats<br>
  - <span class="info">github</span>: View GitHub profile & repositories<br>
  - <span class="info">contact</span>: Print contact information<br>
  - <span class="info">theme</span>: Toggle portfolio dark/light theme mode<br>
  - <span class="info">clear</span>: Clear terminal history<br>
  - <span class="info">exit</span>: Close this terminal popup`;
        break;

      case "clear":
        historyEl.innerHTML = "";
        scrollToBottom();
        return;

      case "exit":
      case "close":
        if (typeof window.closePopup === "function") {
          window.closePopup();
        }
        return;

      case "theme":
        const themeBtn = document.getElementById("theme-toggle");
        if (themeBtn) {
          themeBtn.click();
          output = `System theme toggled.`;
        } else {
          output = `Error: Theme toggler not found.`;
        }
        break;

      case "about":
        output = `<strong>Priyanshu Sharma</strong><br>
---------------------------------------------<br>
A Software Developer pursuing a Bachelor of Technology in Computer Science & Engineering. Passionate about Backend Development and problem-solving, building scalable, high-motion websites and robust backend applications.`;
        break;

      case "skills":
        output = `<strong>Technical Stack:</strong><br>
---------------------------------------------<br>
- <span class="info">Languages:</span> Java, Python, C, JavaScript, SQL<br>
- <span class="info">Frameworks & Backend:</span> Spring Boot, RESTful APIs, JDBC<br>
- <span class="info">Frontend:</span> HTML5, CSS3, ES6 JavaScript, React<br>
- <span class="info">DevOps & Databases:</span> Git, GitHub, MySQL, Linux, Docker, AWS, PostgreSQL`;
        break;

      case "projects":
        output = `<strong>Featured Projects:</strong><br>
---------------------------------------------<br>
1. <span class="info">Realtime Operations Board</span> - Monitoring interface with crisp states and layered panels.<br>
2. <span class="info">Motion Commerce Landing</span> - E-commerce UI featuring highly fluid responsive sections.<br>
3. <span class="info">Prompt Workflow Studio</span> - Dashboard workflow interface built for teams managing LLM prompts.`;
        break;

      case "stats":
        if (args[1]?.toLowerCase() === "refresh") {
          const refreshOutput = printOutput("Refreshing profiles…");
          refreshOutput.setAttribute("role", "status");
          loadGraphQLCodingProfiles().then(() => {
            if (!refreshOutput.isConnected || popup.inert) return;
            refreshOutput.innerHTML = codingStatsOutput();
            scrollToBottom();
          });
        } else {
          output = codingStatsOutput();
        }
        break;

      case "github":
        output = '<a href="#github" class="terminal-link">View GitHub activity and repositories</a>';
        break;

      case "contact": {
        const links = document.querySelectorAll("#contact-email, .footer-socials a");
        const contactLinks = Array.from(links, link => {
          const terminalLink = link.cloneNode(false);
          terminalLink.removeAttribute("id");
          terminalLink.className = "terminal-link";
          terminalLink.textContent = link.getAttribute("aria-label") || link.textContent.trim();
          return terminalLink.outerHTML;
        });
        output = ['<strong>Contact</strong>', ...contactLinks, '<a href="#contact" class="terminal-link">Open contact form</a>'].join("<br>");
        break;
      }

      default:
        output = `bash: command not found: <span class="error">${escapeHTML(cmd)}</span>. Type <span class="info">help</span> for options.`;
    }

    if (output) printOutput(output);
    scrollToBottom();
  }

  function codingStatsOutput() {
    const cards = document.querySelectorAll(".coding-profile-card");
    const counts = Array.from(cards, card => {
      const name = card.querySelector(".platform-name").textContent.trim();
      const solved = card.querySelector(".metric-block:first-child .metric-val").textContent.trim();
      return `${escapeHTML(name)}: ${escapeHTML(solved === "-" ? "Unavailable" : solved)}`;
    });
    const status = document.getElementById("coding-profiles-refresh-status").textContent;
    return [
      "<strong>Problems solved</strong>", ...counts, escapeHTML(status),
      '<a href="#stats-panel-section" class="terminal-link">View coding profiles</a> or type <span class="info">stats refresh</span>.'
    ].join("<br>");
  }

  function printOutput(output) {
    const row = document.createElement("div");
    row.className = "terminal-row";
    const line = document.createElement("span");
    line.className = "output-line";
    line.innerHTML = output;
    row.appendChild(line);
    historyEl.appendChild(row);
    return line;
  }

  function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
      tag => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;'
      }[tag] || tag)
    );
  }

  function scrollToBottom() {
    terminalBody.scrollTop = terminalBody.scrollHeight;
  }
});
