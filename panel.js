import OBR, { MY_KEY, SLOTS, applyState, clone, defaultData, getData, getLimit } from "./shared.js";

const list = document.querySelector("#list");
const form = document.querySelector("#form");
const nameInput = document.querySelector("#name");
const open = new Set(); // slots com as imagens de vida abertas
let current = null;
let lastId = null; // continua valendo se o token for desmarcado

const newId = () => `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Altera os slots e aplica a imagem no token se o estado mudou (ou se force)
async function edit(id, change, force = false) {
  const apply = (drafts) => {
    for (const item of drafts) {
      // Na primeira vez, cria o "Padrão" com a imagem atual
      const data = clone(getData(item) ?? defaultData(item));
      change(data);
      item.metadata[MY_KEY] = data;
      applyState(item, force);
    }
  };
  try {
    await OBR.scene.items.updateItems([id], apply);
  } catch (error) {
    console.error(error);
    await OBR.notification.show(`Erro ao salvar: ${error.message ?? error.error?.message}`, "ERROR");
  }
}

async function pickImage() {
  const [chosen] = await OBR.assets.downloadImages(false);
  return chosen ? { image: chosen.image, grid: chosen.grid } : null;
}

const findSet = (data, id) => data.sets.find((s) => s.id === id);

function imageButton(id, set, key) {
  const saved = set.images[key];
  const button = el("button", { className: "thumb", title: "Escolher imagem" },
    saved ? el("img", { src: saved.image.url }) : "+");
  button.onclick = async () => {
    const picked = await pickImage();
    if (picked) await edit(id, (d) => (findSet(d, set.id).images[key] = picked));
  };
  return button;
}

function hpRow(id, set, slot) {
  const row = el("div", { className: "row" }, imageButton(id, set, slot.id), el("span", {}, slot.label));
  if (slot.id !== "dead") {
    const input = el("input", { type: "number", min: 1, max: 99, value: getLimit(set, slot) });
    input.onchange = () => edit(id, (d) => {
      const s = findSet(d, set.id);
      s.limits = { ...s.limits, [slot.id]: Number(input.value) };
    });
    row.append(el("label", {}, "até ", input, "%"));
  }
  if (set.images[slot.id]) {
    const clear = el("button", { className: "x", textContent: "✕", title: "Remover imagem" });
    clear.onclick = () => edit(id, (d) => delete findSet(d, set.id).images[slot.id]);
    row.append(clear);
  }
  return row;
}

function card(data, set) {
  const id = current.id; // fixa o token deste cartão
  const active = data.active === set.id;
  const use = el("button", {
    textContent: active ? "Reaplicar" : "Usar",
    title: active ? "Voltar para a imagem do estado atual" : "",
  });
  use.onclick = () => edit(id, (d) => (d.active = set.id), true);

  const hp = el("button", { textContent: open.has(set.id) ? "Vida ▴" : "Vida ▾" });
  hp.onclick = () => {
    open.has(set.id) ? open.delete(set.id) : open.add(set.id);
    render();
  };

  const remove = el("button", { className: "x", textContent: "✕", title: "Apagar slot", disabled: data.sets.length === 1 });
  remove.onclick = () => edit(id, (d) => {
    d.sets = d.sets.filter((s) => s.id !== set.id);
    if (d.active === set.id) d.active = d.sets[0].id;
  });

  const box = el("div", { className: active ? "set active" : "set" },
    el("div", { className: "row" }, imageButton(id, set, "normal"), el("span", {}, set.name), use, hp, remove));
  if (open.has(set.id)) {
    box.append(...SLOTS.filter((s) => s.id !== "normal").map((s) => hpRow(id, set, s)));
  }
  return box;
}

async function render() {
  let item = null;
  if (await OBR.scene.isReady()) {
    const ids = await OBR.player.getSelection();
    if (ids?.length === 1) lastId = ids[0];
    if (lastId) [item] = await OBR.scene.items.getItems([lastId]);
  }
  current = item?.type === "IMAGE" ? item : null;
  form.hidden = !current;
  document.querySelector("#title").textContent = current?.text?.plainText || current?.name || "Imagem por Vida";
  if (!current) {
    list.replaceChildren("Selecione um token no mapa.");
    return;
  }
  const data = getData(current) ?? defaultData(current);
  list.replaceChildren(...data.sets.map((s) => card(data, s)));
}

// Criar slot: pede o nome e depois a imagem
form.onsubmit = async (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name || !current) return;
  const id = current.id; // guarda antes de abrir a tela de imagens
  const picked = await pickImage();
  if (!picked) return;
  await edit(id, (d) => d.sets.push({ id: newId(), name, images: { normal: picked } }));
  nameInput.value = "";
};

OBR.onReady(async () => {
  if ((await OBR.player.getRole()) !== "GM") {
    form.hidden = true;
    list.textContent = "Apenas o mestre pode configurar.";
    return;
  }
  OBR.player.onChange(render);
  OBR.scene.items.onChange(render);
  OBR.scene.onReadyChange(render);
  render();
});
