import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
export default OBR;

const HP_KEY = "com.owl-trackers/trackers";
const HP_NAMES = ["hp", "vida", "pv"];
export const MY_KEY = "com.exemplo.hp-image/metadata";

// limit = porcentagem de vida a partir da qual o slot vale (dessa % para baixo)
export const SLOTS = [
  { id: "normal", label: "Normal", limit: 100 },
  { id: "hurt", label: "Ferido", limit: 50 },
  { id: "critical", label: "Crítico", limit: 25 },
  { id: "dead", label: "Morto", limit: 0 },
];

export const getLimit = (data, slot) => data?.limits?.[slot.id] ?? slot.limit;

function getPercent(item) {
  const list = item.metadata[HP_KEY];
  if (!Array.isArray(list)) return null;
  const bars = list.filter((t) => t.variant === "value-max");
  const bar =
    bars.find((t) => HP_NAMES.includes(t.name?.trim().toLowerCase())) ?? bars[0];
  if (!bar || !(bar.max > 0)) return null;
  return Math.min(100, Math.max(0, (bar.value / bar.max) * 100));
}

// Lê os slots do token (e converte a configuração da versão anterior)
export function getData(item) {
  const data = item.metadata[MY_KEY];
  if (!data) return null;
  if (data.sets) return data;
  const { limits, ...images } = data;
  return { active: "padrao", sets: [{ id: "padrao", name: "Padrão", images, limits }] };
}

// Imagem do slot em uso, de acordo com a vida (sem barra de vida, usa a normal)
export function getTarget(item) {
  const data = getData(item);
  const set = data?.sets.find((s) => s.id === data.active);
  if (!set) return null;
  const percent = getPercent(item) ?? 100;
  const match = SLOTS.filter((s) => s.id !== "normal" && set.images[s.id])
    .filter((s) => percent <= getLimit(set, s))
    .sort((a, b) => getLimit(set, a) - getLimit(set, b))[0];
  return set.images[match?.id ?? "normal"];
}
