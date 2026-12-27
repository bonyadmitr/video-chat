export class Chat {
  constructor({ log, form, input, toggleButton, closeButton, panel }) {
    this.log = log;
    this.form = form;
    this.input = input;
    this.toggleButton = toggleButton;
    this.closeButton = closeButton;
    this.panel = panel;
    this.onSend = null;

    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (!text) return;
      this.append({ text, mine: true });
      this.onSend?.(text);
      this.input.value = "";
    });

    this.toggleButton.addEventListener("click", () => this.toggle());
    this.closeButton?.addEventListener("click", () => this.close());
  }

  toggle() {
    const open = this.panel.classList.toggle("open");
    this.panel.setAttribute("aria-hidden", String(!open));
    this.toggleButton.classList.toggle("active", open);
    if (open) this.input.focus();
  }

  close() {
    if (!this.panel.classList.contains("open")) return;
    this.panel.classList.remove("open");
    this.panel.setAttribute("aria-hidden", "true");
    this.toggleButton.classList.remove("active");
  }

  append({ text, mine }) {
    const div = document.createElement("div");
    div.className = "msg" + (mine ? " mine" : "");
    div.textContent = text;
    this.log.appendChild(div);
    this.log.scrollTop = this.log.scrollHeight;
  }
}
