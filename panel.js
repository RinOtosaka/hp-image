import OBR, { MY_KEY, SLOTS, getData, getLimit, getTarget } from "./shared.js";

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

// Cópia simples. Dentro do updateItems os objetos são "drafts" (Proxy)
// e o structuredClone não consegue copiá-los (DataCloneError)
const clone = (value) => JSON.parse(JSON.stringify(value));

// Altera os slots e já aplica a imagem no token
async function edit(id, change) {
  const apply = (drafts) => {
    for (const item of drafts) {
      // Na primeira vez, cria o "Padrão" com a imagem atual
      const data = clone(
        getData(item) ?? {
          active: "padrao",
          sets: [{
            id: "padrao",
            name: "Padrão",
            images: {
              normal: {
                image: { ...item.image },
                grid: { ...item.grid, offset: { ...item.grid.offset } },
              },
            },
          }],
        }
      );
      change(data);
      item.metadata[MY_KEY] = data;
      const target = getTarget(item);
      if (target) {
        item.image = clone(target.image);
        item.grid = clone(target.grid);
      }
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
    const clear = el("button", { textContent: "✕" });
    clear.onclick = () => edit(id, (d) => delete findSet(d, set.id).images[slot.id]);
    row.append(clear);
  }
  return row;
}

function card(data, set) {
  const id = current.id; // fixa o token deste cartão
  const active = data.active === set.id;
  const use = el("button", { textContent: active ? "Em uso" : "Usar", disabled: active });
  use.onclick = () => edit(id, (d) => (d.active = set.id));

  const hp = el("button", { textContent: "Vida" });
  hp.onclick = () => {
    open.has(set.id) ? open.delete(set.id) : open.add(set.id);
    render();
  };

  const remove = el("button", { textContent: "✕", title: "Apagar slot", disabled: data.sets.length === 1 });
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
  if (!current) {
    list.replaceChildren("Selecione um token no mapa.");
    return;
  }
  const data = getData(current);
  list.replaceChildren(...(data ? data.sets.map((s) => card(data, s)) : []));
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
