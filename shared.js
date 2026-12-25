import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
export default OBR;

const HP_KEY = "com.owl-trackers/trackers";
const HP_NAMES = ["hp", "vida", "pv"];
// Chave nova: cópias antigas da extensão não enxergam os tokens e param de trocar a imagem
const MY_KEY = "com.exemplo.hp-image/v2";
const OLD_KEY = "com.exemplo.hp-image/metadata";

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
  const data = item.metadata[MY_KEY] ?? item.metadata[OLD_KEY];
  if (!data) return null;
  if (data.sets) return data;
  const { limits, ...images } = data;
  return { active: "padrao", sets: [{ id: "padrao", name: "Padrão", images, limits }] };
}

// Cópia simples. Dentro do updateItems os objetos são "drafts" (Proxy)
// e o structuredClone não consegue copiá-los (DataCloneError)
export const clone = (value) => JSON.parse(JSON.stringify(value));

// Último estado já aplicado no token
const APPLIED_KEY = "com.exemplo.hp-image/applied";

// Slot "Padrão" de um token ainda não configurado, com a imagem atual dele
export const defaultData = (item) => clone({
  active: "padrao",
  sets: [{ id: "padrao", name: "Padrão", images: { normal: { image: item.image, grid: item.grid } } }],
});

// Imagem que corresponde ao slot em uso e à vida (sem barra de vida, usa a normal)
function getState(item) {
  const data = getData(item);
  const set = data?.sets.find((s) => s.id === data.active);
  if (!set) return null;
  const percent = getPercent(item) ?? 100;
  const match = SLOTS.filter((s) => s.id !== "normal" && set.images[s.id])
    .filter((s) => percent <= getLimit(set, s))
    .sort((a, b) => getLimit(set, a) - getLimit(set, b))[0];
  const slot = match?.id ?? "normal";
  const target = set.images[slot];
  return target ? { target, key: `${set.id}|${slot}|${target.image.url}` } : null;
}

export function needsApply(item) {
  const state = getState(item);
  return Boolean(state) && (OLD_KEY in item.metadata || item.metadata[APPLIED_KEY] !== state.key);
}

export function saveData(item, data) {
  item.metadata[MY_KEY] = data;
  delete item.metadata[OLD_KEY];
}

// Troca a imagem só quando o estado muda. Depois disso, uma troca manual é mantida.
// force reaplica mesmo sem mudança de estado.
export function applyState(item, force = false) {
  const state = getState(item);
  if (!state) return;
  // Token vindo da versão antiga: converte sem mexer na imagem atual
  const migrating = OLD_KEY in item.metadata;
  if (migrating) saveData(item, clone(getData(item)));
  if (!force && (migrating || item.metadata[APPLIED_KEY] === state.key)) {
    item.metadata[APPLIED_KEY] = state.key;
    return;
  }
  item.metadata[APPLIED_KEY] = state.key;
  item.image = clone(state.target.image);
  item.grid = clone(state.target.grid);
}
