import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
export default OBR;

const HP_KEY = "com.owl-trackers/trackers";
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
  // só a barra chamada HP
  const bar = list.find((t) => t.variant === "value-max" && t.name?.trim().toLowerCase() === "hp");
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

// Imagem que a própria extensão colocou (para não confundir com o Replace Image)
const URL_KEY = "com.exemplo.hp-image/url";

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
  return target ? { target, normal: set.images.normal, key: `3|${set.id}|${slot}|${target.image.url}` } : null;
}

export function needsApply(item) {
  const state = getState(item);
  return Boolean(state) && (OLD_KEY in item.metadata || item.metadata[APPLIED_KEY] !== state.key);
}

export function saveData(item, data) {
  item.metadata[MY_KEY] = data;
  delete item.metadata[OLD_KEY];
}

// ===== Integração com o Token Automático =====
const TOKEN_KEY = "token-auto/original"; // existe só nos tokens com moldura
const FRAME_KEY = "com.exemplo.hp-image/moldura"; // moldura e tamanho usados no token
const LADO = 256;
const RETRATO = 224;
const TOKEN_URL = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/fetch\/)(.+?)\/(r_max\/.+\/f_png\/)(.+)$/;

// Usada só se o token não tiver mais a moldura na imagem atual
function defaultFrame() {
  const ring = new URL("../owlbear-token/moldura2.png", import.meta.url).href;
  const ring64 = btoa(ring).replace(/\+/g, "-").replace(/\//g, "_");
  return {
    base: "https://res.cloudinary.com/momucov4/image/fetch/",
    tail: `r_max/c_pad,w_${LADO},h_${LADO},b_transparent/l_fetch:${ring64}/fl_layer_apply/f_png/`,
    gravity: "north",
    dpi: LADO,
  };
}

// Coloca a imagem do slot no mesmo recorte, moldura e tamanho do token
function applyFramed(item, target) {
  const now = TOKEN_URL.exec(item.image.url);
  const frame = clone(item.metadata[FRAME_KEY] ?? defaultFrame());
  if (now) {
    frame.base = now[1];
    frame.tail = now[3];
    frame.gravity = /c_fill,g_([a-z]+)/.exec(now[2])?.[1] ?? frame.gravity;
    frame.dpi = item.grid.dpi;
  }
  item.metadata[FRAME_KEY] = frame;

  const saved = TOKEN_URL.exec(target.image.url);
  const source = saved ? decodeURIComponent(saved[4]) : target.image.url;
  const meta = item.metadata[TOKEN_KEY];
  // O enquadramento manual vale só para a imagem em que foi feito
  const f = source === meta.image.url ? meta.foco : null;
  const crop = f
    ? `c_crop,x_${f.x.toFixed(4)},y_${f.y.toFixed(4)},w_${f.w.toFixed(4)},h_${f.h.toFixed(4)}/c_scale,w_${RETRATO},h_${RETRATO}`
    : `c_fill,g_${frame.gravity},w_${RETRATO},h_${RETRATO}`;
  item.image = {
    url: `${frame.base}${crop}/${frame.tail}${encodeURIComponent(source)}`,
    mime: "image/png", width: LADO, height: LADO,
  };
  item.grid = { dpi: frame.dpi, offset: { x: LADO / 2, y: LADO / 2 } };
  item.metadata[URL_KEY] = item.image.url;
}

// ===== Replace Image =====
// Guarda o que é preciso para perceber a troca e manter o tamanho
export const snapshot = (item) => ({
  url: item.image.url,
  cells: item.image.width / item.grid.dpi,
  token: TOKEN_KEY in item.metadata,
});

// Imagem trocada pelo usuário (não pela vida, por um slot nem por "voltar à original")
export function wasReplaced(item, before) {
  if (!before || item.image.url === before.url || TOKEN_URL.test(item.image.url)) return false;
  if (item.image.url === item.metadata[URL_KEY]) return false;
  if (before.token) return TOKEN_KEY in item.metadata;
  // Sem moldura: tokens configurados e peças de personagem/montaria (mapas e cenário não)
  return Boolean(getData(item)) || item.layer === "CHARACTER" || item.layer === "MOUNT";
}

// Mantém o tamanho que o token tinha; se tinha moldura, a imagem nova também ganha
export function reframe(item, before) {
  if (TOKEN_URL.test(item.image.url)) return; // o Token Automático já fez
  if (!before.token) {
    item.grid = sizedGrid(item.image, before.cells);
    item.metadata[URL_KEY] = item.image.url;
    return;
  }
  const { foco, ...old } = item.metadata[TOKEN_KEY] ?? { scale: clone(item.scale), layer: item.layer };
  item.metadata[TOKEN_KEY] = { ...old, image: clone(item.image), grid: clone(item.grid) };
  const frame = clone(item.metadata[FRAME_KEY] ?? defaultFrame());
  const was = TOKEN_URL.exec(before.url);
  if (was) {
    frame.base = was[1];
    frame.tail = was[3];
    frame.gravity = /c_fill,g_([a-z]+)/.exec(was[2])?.[1] ?? frame.gravity;
  }
  frame.dpi = LADO / before.cells;
  item.metadata[FRAME_KEY] = frame;
  applyFramed(item, { image: item.image });
}

// Grid para a imagem ocupar "cells" quadrados de largura
const sizedGrid = ({ width, height }, cells) =>
  ({ dpi: width / cells, offset: { x: width / 2, y: height / 2 } });

// Sem moldura: qualquer imagem do slot ocupa a mesma largura no mapa que a Normal
function sameSize(target, normal) {
  if (target.image.url === normal.image.url) return clone(target.grid);
  return sizedGrid(target.image, normal.image.width / normal.grid.dpi);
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
  if (item.metadata[TOKEN_KEY]) return applyFramed(item, state.target);
  item.image = clone(state.target.image);
  item.grid = sameSize(state.target, state.normal ?? state.target);
  item.metadata[URL_KEY] = item.image.url;
}
