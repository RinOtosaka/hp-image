import OBR, { getTarget } from "./shared.js";

async function sync(items) {
  const ids = items
    .filter((i) => {
      if (i.type !== "IMAGE") return false;
      const target = getTarget(i);
      return target && target.image.url !== i.image.url;
    })
    .map((i) => i.id);
  if (ids.length === 0) return;

  await OBR.scene.items.updateItems(ids, (drafts) => {
    for (const item of drafts) {
      const target = getTarget(item);
      if (!target) continue;
      item.image = target.image;
      item.grid = target.grid;
    }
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
