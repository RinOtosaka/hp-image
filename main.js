import OBR, { applyState, needsApply, reframe, snapshot, wasReplaced } from "./shared.js?v=10";

const seen = new Map(); // última imagem de cada token

// Diagnóstico temporário: registra no console cada mudança de imagem ou tamanho
const logged = new Map();
function log(item) {
  const { url, width, height } = item.image;
  const line = JSON.stringify({
    nome: item.name, img: url.slice(-25), width, height,
    dpi: item.grid.dpi, offset: item.grid.offset, scale: item.scale,
    moldura: "token-auto/original" in item.metadata,
  });
  if (logged.get(item.id) !== line) console.log("[hp-image]", line);
  logged.set(item.id, line);
}

async function sync(items) {
  const images = items.filter((i) => i.type === "IMAGE");
  images.forEach(log);
  // Replace Image: só quem trocou processa
  const replaced = new Map(images
    .filter((i) => i.lastModifiedUserId === OBR.player.id && wasReplaced(i, seen.get(i.id)))
    .map((i) => [i.id, seen.get(i.id)]));
  for (const i of images) seen.set(i.id, snapshot(i));
  if (replaced.size) {
    await OBR.scene.items.updateItems([...replaced.keys()], (drafts) => {
      for (const item of drafts) reframe(item, replaced.get(item.id));
    });
  }

  const ids = items.filter((i) => i.type === "IMAGE" && needsApply(i)).map((i) => i.id);
  if (ids.length === 0) return;

  await OBR.scene.items.updateItems(ids, (drafts) => {
    for (const item of drafts) applyState(item);
  });
}

OBR.onReady(async () => {
  if ((await OBR.player.getRole()) !== "GM") return;
  OBR.scene.items.onChange(sync);
  const start = async (ready) => {
    if (ready) await sync(await OBR.scene.items.getItems());
  };
  OBR.scene.onReadyChange(start);
  await start(await OBR.scene.isReady());
});
