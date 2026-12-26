import OBR, { applyState, needsApply } from "./shared.js?v=3";

async function sync(items) {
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
