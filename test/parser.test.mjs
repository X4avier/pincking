import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../parser.js", import.meta.url), "utf8");
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { parseInf, planFromRows, pagesOf, FULL_PAGE, COMPACT_MAX } = sandbox.FolhaPalete;

const HEADER = [
  "Nr. Mapa",
  "Data Emisssão Mapa",
  "Status Mapa",
  "Tipo Mapa",
  "Cód. Armazém",
  "Desc. Armazém",
  "Placa",
  "Capacidade Veic. Pallet 14",
  "Capacidade Veic. Pallet 21",
  "Capacidade Veic. Pallet 28",
  "Capacidade Veic. Pallet 35",
  "Capacidade Veic. Pallet 42",
  "Qt. Utilizada Mapa Pallet 14",
  "Qt. Utilizada Mapa Pallet 21",
  "Qt. Utilizada Mapa Pallet 28",
  "Qt. Utilizada Mapa Pallet 35",
  "Qt. Utilizada Mapa Pallet 42",
  "Qt. Baias Vazias",
  "Desc. Pallet",
  "Cód. Produto",
  "Desc. Produto",
  "Cód. Embalagem",
  "Desc. Embalagem",
  "Cód. Área de Separação",
  "Desc. Área de Separação",
  "Qt. Lastros",
  "Qt. Caixas Pallet",
  "Qt. Unidade",
  "Pallet Fechado",
  "Seq. Item",
  "Seq. Entrega",
  "Rotina",
  "Tipo OCP",
  "Mapas Entrega",
].join(";");

function line(fields) {
  const cells = new Array(34).fill("");
  Object.entries(fields).forEach(([key, value]) => {
    cells[Number(key)] = value;
  });
  return cells.join(";");
}

function row(over) {
  return line({
    0: "017551",
    1: "13/11/2026",
    2: "Aberto",
    3: "Rota",
    5: "ARMAZEM CENTRAL",
    6: "TZW0J97",
    11: "00004",
    16: "00004",
    18: "'P_A_01_1/42",
    19: "0001898",
    20: "BRAHMA CHOPP LT 269ML",
    22: "LATA 269",
    23: "001",
    24: "DESCARTAVEL",
    26: "00006",
    27: "00000",
    28: "Não",
    29: "001",
    ...over,
  });
}

function planOf(lines) {
  return JSON.parse(JSON.stringify(planFromRows(parseInf([HEADER, ...lines].join("\n")))));
}

test("lê o cabeçalho com o typo do Promax e a quantidade na coluna de caixas", () => {
  const plan = planOf([row({})]);
  const pallet = plan.maps[0].build[0];
  assert.equal(plan.maps[0].plate, "TZW0J97");
  assert.equal(plan.maps[0].used[42], 4);
  assert.equal(pallet.code, "P_A_01_1/42");
  assert.equal(pallet.items[0].sku, "0001898");
  assert.equal(pallet.items[0].boxes, 6);
  assert.equal(pallet.items[0].kind, "desc");
});

test("reordena pela sequência e manda item sem sequência para o fim", () => {
  const plan = planOf([
    row({ 19: "0000003", 29: "003", 26: "00001" }),
    row({ 19: "0000001", 29: "001", 26: "00004" }),
    row({ 19: "0000009", 29: "000", 26: "00002", 23: "000", 24: "Produto sem área de separação" }),
    row({ 19: "0000002", 29: "002", 26: "00008" }),
  ]);
  const pallet = plan.maps[0].build[0];
  assert.deepEqual(
    pallet.items.map((item) => item.sku),
    ["0000001", "0000002", "0000003", "0000009"],
  );
  assert.equal(pallet.outOfOrder, true);
  assert.equal(pallet.unsequenced, 1);
  assert.equal(pallet.noArea, 1);
  assert.equal(pallet.boxes, 15);
});

test("palete fechado sai do montador e peça avulsa fica nos soltos", () => {
  const plan = planOf([
    row({
      18: "'P_M_01_1/42",
      19: "0000988",
      20: "BRAHMA CHOPP 600ML",
      24: "Pallet Fechado",
      23: "999",
      26: "00042",
      28: "Sim",
      29: "001",
    }),
    row({
      18: "'Não Palletizado",
      19: "0002008",
      26: "00000",
      27: "00003",
      24: "Não palletizado",
      23: "901",
      29: "000",
    }),
    row({ 18: "'P_A_02_1/35", 11: "00000", 10: "00002", 16: "00000", 15: "00002" }),
  ]);
  const map = plan.maps[0];
  assert.equal(map.closed.length, 1);
  assert.equal(map.closed[0].boxes, 42);
  assert.equal(map.closed[0].footprint, 42);
  assert.equal(map.build.length, 1);
  assert.equal(map.build[0].code, "P_A_02_1/35");
  assert.equal(map.loose.length, 1);
  assert.equal(map.loose[0].units, 3);
  assert.equal(map.loose[0].boxes, 0);
  assert.deepEqual(
    map.pallets.map((pallet) => pallet.code),
    ["P_M_01_1/42", "P_A_02_1/35"],
  );
});

test("a mesma placa em dois mapas continua sendo dois carregamentos", () => {
  const plan = planOf([
    row({ 0: "017552", 6: "RVJ9F22" }),
    row({ 0: "017560", 6: "RVJ9F22", 18: "'P_A_03_1/42" }),
  ]);
  assert.equal(plan.maps.length, 2);
  assert.deepEqual(plan.totals.sharedPlates, [{ plate: "RVJ9F22", maps: ["017552", "017560"] }]);
  assert.deepEqual(plan.maps[0].also, ["017560"]);
});

test("palete que passa por dois corredores fica marcado", () => {
  const plan = planOf([
    row({ 24: "DESCARTAVEL", 23: "001", 29: "001" }),
    row({ 19: "0000978", 24: "RETORNÁVEL", 23: "002", 29: "002", 20: "BRAHMA 300" }),
  ]);
  assert.equal(plan.maps[0].build[0].multiArea, true);
  assert.equal(plan.totals.multiArea, 1);
});

test("conta páginas: palete curto cabe numa folha, palete longo quebra", () => {
  assert.equal(pagesOf(COMPACT_MAX), 1);
  assert.equal(pagesOf(FULL_PAGE), 1);
  assert.equal(pagesOf(FULL_PAGE + 1), 2);
  assert.equal(pagesOf(55), Math.ceil(55 / FULL_PAGE));
});

test("rejeita arquivo sem a coluna de caixas", () => {
  const broken = HEADER.replace("Qt. Caixas Pallet", "Qt. Caixas");
  assert.throws(() => parseInf(broken + "\n1;x\n"), /Qt\. Caixas Pallet/);
});
