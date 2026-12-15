const get = (id) => document.getElementById(id);
const action = get("action");
const binding = get("binding");
const application = get("application");
const scenario = get("scenario");
const confirm = get("confirm");
const message = get("message");
const names = { create: "Create credential", rotate: "Rotate credential", assign: "Assign application" };
let reviewed;
let state;

async function request(path, body) {
  const options = body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : {};
  const response = await fetch("/api/" + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function announce(text, warning = false) {
  message.textContent = text;
  message.classList.toggle("warning", warning);
}

function clearReview() {
  reviewed = undefined;
  get("review").hidden = true;
}

function updateFields() {
  clearReview();
  const assigning = action.value === "assign";
  get("app-field").hidden = !assigning;
  get("fixture-note").hidden = assigning;
  if (!state) return;
  const existing = new Set(state.inventory.credentials.map((item) => item.binding));
  const bindings = state.bindings.filter((name) => action.value === "create" ? !existing.has(name) : existing.has(name));
  const selected = binding.value;
  binding.replaceChildren(...bindings.map((name) => new Option(name, name)));
  if (bindings.includes(selected)) binding.value = selected;
  get("change").querySelector("button").disabled = bindings.length === 0;
}

function renderState(data) {
  state = data;
  get("target").textContent = data.application + " · " + data.worker;
  application.replaceChildren(new Option(data.application, data.application));
  scenario.value = data.scenario;
  updateFields();
}

function showReview(data) {
  reviewed = data;
  const details = [
    ["Action", names[data.action]], ["Worker", data.worker], ["Binding", data.binding],
    ["Current version", data.version ?? "New binding"],
  ];
  if (data.application) details.push(["Application", data.application]);
  if (data.alreadyAssigned) details.push(["Access", "Already assigned"]);
  const list = get("review-details");
  list.replaceChildren();
  for (const [label, value] of details) {
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    list.append(term, description);
  }
  get("review").hidden = false;
  get("review-heading").focus();
}

for (const select of [action, binding, application]) {
  select.addEventListener("change", () => {
    if (select === action) updateFields();
    else clearReview();
    announce("");
  });
}

get("change").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearReview();
  announce("");
  const submit = event.submitter;
  submit.disabled = true;
  try {
    showReview(await request("review", {
      action: action.value, binding: binding.value, application: application.value,
    }));
  } catch (error) {
    announce(error.message, true);
  } finally {
    submit.disabled = binding.options.length === 0;
  }
});

confirm.addEventListener("click", async () => {
  if (!reviewed) return;
  confirm.disabled = true;
  const { action, binding, application, revision, approval } = reviewed;
  try {
    const result = await request("apply", { action, binding, application, revision, approval });
    announce(result.message, result.status === "Verification failed");
  } catch (error) {
    announce(error.message, true);
  } finally {
    confirm.disabled = false;
    clearReview();
    get("change").querySelector("button").focus();
    try {
      renderState(await request("admin"));
    } catch (error) {
      announce(error.message, true);
    }
  }
});

scenario.addEventListener("change", async () => {
  try {
    renderState(await request("scenario", { scenario: scenario.value }));
    announce("Preview scenario updated.");
  } catch (error) {
    announce(error.message, true);
  }
});

try {
  renderState(await request("admin"));
} catch (error) {
  announce(error.message, true);
}
