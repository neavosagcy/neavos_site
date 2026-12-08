export function initAudit(form) {
  const channel = form.elements.channel;
  const contact = form.elements.contact;
  const label = form.querySelector("[data-contact-label]");
  const help = form.querySelector("[data-contact-help]");
  const submit = form.querySelector("button[type=submit]");
  const alert = form.querySelector("[data-form-error]");
  const progress = form.querySelector("[data-form-progress]");
  const success = document.querySelector("[data-form-success]");
  const rolePicker = form.querySelector(".audit-role-picker");
  rolePicker.addEventListener("change", () => {
    const count = rolePicker.querySelectorAll("input:checked").length;
    rolePicker.querySelector("[data-audit-roles]").textContent = count ? `База + доп. роли (${count})` : "База";
  });
  let pending = false;
  let previous = "";
  let requestId = "";

  function updateChannel() {
    const options = {
      email: ["Ваш email", "name@example.com", "Ответ придёт на этот адрес."],
      telegram: ["Имя пользователя Telegram", "@username", "Укажите имя пользователя, по которому вас можно найти."],
      vk: ["Профиль ВКонтакте", "vk.com/id123456", "Укажите ссылку или короткий адрес профиля, на который можно ответить."],
    };
    const [title, placeholder, description] = options[channel.value] || ["Ваш контакт", "", "Сначала выберите канал."];
    const email = channel.value === "email";
    contact.type = email ? "email" : "text";
    contact.inputMode = email ? "email" : "text";
    contact.autocomplete = email ? "email" : "off";
    contact.placeholder = placeholder;
    label.textContent = title;
    help.textContent = description;
  }

  channel.addEventListener("change", updateChannel);
  addEventListener("pageshow", updateChannel);
  updateChannel();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(form);
    const data = {
      name: fields.get("name"), company: fields.get("company"),
      task: fields.get("task"), channel: fields.get("channel"), contact: fields.get("contact"),
      roles: fields.getAll("role"), consent: fields.get("consent"),
    };
    const signature = JSON.stringify(data);
    if (previous !== signature) requestId = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : null;
    previous = signature;
    pending = true;
    submit.disabled = true;
    alert.hidden = true;
    progress.textContent = "Отправляем заявку…";
    progress.hidden = false;
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, requestId }),
        signal: AbortSignal.timeout(60000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "");
      form.hidden = true;
      success.hidden = false;
      success.focus();
    } catch (error) {
      alert.textContent = error instanceof Error && error.name === "Error" && error.message
        ? error.message
        : "Ответ сервера не получен. Данные остались в форме, попробуйте ещё раз.";
      alert.hidden = false;
    } finally {
      submit.disabled = false;
      pending = false;
      progress.hidden = true;
    }
  });
}
