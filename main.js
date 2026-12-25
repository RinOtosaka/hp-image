import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";

// Onde a Owl Trackers guarda os dados
const HP_KEY = "com.owl-trackers/trackers";
// Nomes aceitos para a barra de vida
const HP_NAMES = ["hp", "vida", "pv"];
// Onde esta extensão guarda as imagens
const MY_KEY = "com.exemplo.hp-image/metadata";

// Acha a barra de vida: a que tiver nome de vida ou, se não houver, a primeira barra
function getHpTracker(item) {
  const trackers = item.metadata[HP_KEY];
  if (!Array.isArray(trackers)) return null;
  const bars = trackers.filter((t) => t.variant === "value-max");
  const named = bars.find((t) =>
    HP_NAMES.includes(t.name?.trim().toLowerCase())
  );
  return named ?? bars[0] ?? null;
}

// Escolhe o estado conforme a vida
function getState(item) {
  const tracker = getHpTracker(item);
  if (!tracker || !(tracker.max > 0)) return null;
  const { value: hp, max } = tracker;
  if (hp <= 0) return "dead";
  if (hp <= max / 2) return "hurt"; // metade da vida ou menos
  return "normal";
}

// Imagem que o token deve ter agora
function getTarget(item) {
  const images = item.metadata[MY_KEY];
  const state = getState(item);
  if (!images || !state) return null;
  // Morto sem imagem própria usa a de ferido; sem nenhuma, usa a normal
  if (state === "dead") return images.dead ?? images.hurt ?? images.normal;
  return images[state] ?? images.normal;
}

async function sync(items) {
  const changed = items.filter((item) => {
    if (item.type !== "IMAGE") return false;
    const target = getTarget(item);
    return target && target.image.url !== item.image.url;
  });
  if (changed.length === 0) return;

  await OBR.scene.items.updateItems(
    changed.map((i) => i.id),
    (drafts) => {
      for (const item of drafts) {
        const target = getTarget(item);
        if (!target) continue;
        item.image = target.image;
        item.grid = target.grid; // mantém o enquadramento de cada imagem
      }
    }
  );
}

// Botão no menu do token (botão direito) para escolher uma imagem
function createMenu(state, label) {
  OBR.contextMenu.create({
    id: `com.exemplo.hp-image/${state}`,
    icons: [
      {
        icon: "/hp-image/icon.svg",
        label,
        filter: {
          roles: ["GM"],
          max: 1,
          every: [{ key: "type", value: "IMAGE" }],
        },
      },
    ],
    async onClick(context) {
      const [picked] = await OBR.assets.downloadImages(false);
      if (!picked) return;

      await OBR.scene.items.updateItems([context.items[0].id], (drafts) => {
        for (const item of drafts) {
          const saved = item.metadata[MY_KEY] ?? {
            normal: { image: { ...item.image }, grid: { ...item.grid, offset: { ...item.grid.offset } } },
          };
          item.metadata[MY_KEY] = {
            ...saved,
            [state]: { image: picked.image, grid: picked.grid },
          };
        }
      });
    },
  });
}

OBR.onReady(async () => {
  // Só o mestre faz as alterações, para os clientes não competirem
  if ((await OBR.player.getRole()) !== "GM") return;

  createMenu("hurt", "Imagem de ferido");
  createMenu("dead", "Imagem de morto");

  OBR.scene.items.onChange(sync);

  const start = async (ready) => {
    if (ready) await sync(await OBR.scene.items.getItems());
  };
  OBR.scene.onReadyChange(start);
  await start(await OBR.scene.isReady());
});
