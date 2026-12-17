// Mapa de palete exportado pelo Promax (arquivo .inf, separado por ;).
// A quantidade de caixas vem em "Qt. Caixas Pallet". "Qt. Lastros" chega vazio.
// "Qt. Unidade" é peça avulsa. "Pallet Fechado" = Sim significa palete homogêneo,
// que a empilhadeira puxa inteiro. A ordem de empilhar é "Seq. Item", não a ordem do arquivo.
(function () {
  var FULL_PAGE = 12;
  var COMPACT_MAX = 6;
  var SIZES = [14, 21, 28, 35, 42];
  var KIND_LABEL = {
    desc: "DESCARTÁVEL",
    ret: "RETORNÁVEL",
    mkt: "MKT",
    fech: "FECHADO",
    solto: "SOLTO",
    sem: "SEM ÁREA",
    outro: "OUTRO",
  };

  function norm(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function clean(value) {
    return String(value || "").trim();
  }

  function num(value) {
    var text = clean(value);
    if (!text) return 0;
    var parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function must(header, label, test) {
    for (var i = 0; i < header.length; i += 1) {
      if (test(norm(header[i]))) return i;
    }
    throw new Error("Coluna ausente no arquivo: " + label);
  }

  function columns(header) {
    var cols = {
      map: must(header, "Nr. Mapa", function (h) { return h === "nr. mapa"; }),
      date: must(header, "Data Emissão Mapa", function (h) {
        return h.indexOf("data emiss") === 0 && h.slice(-4) === "mapa";
      }),
      status: must(header, "Status Mapa", function (h) { return h === "status mapa"; }),
      type: must(header, "Tipo Mapa", function (h) { return h === "tipo mapa"; }),
      warehouse: must(header, "Desc. Armazém", function (h) { return h === "desc. armazem"; }),
      plate: must(header, "Placa", function (h) { return h === "placa"; }),
      emptyBays: must(header, "Qt. Baias Vazias", function (h) { return h.indexOf("qt. baias") === 0; }),
      pallet: must(header, "Desc. Pallet", function (h) { return h === "desc. pallet"; }),
      sku: must(header, "Cód. Produto", function (h) { return h === "cod. produto"; }),
      name: must(header, "Desc. Produto", function (h) { return h === "desc. produto"; }),
      pack: must(header, "Desc. Embalagem", function (h) { return h === "desc. embalagem"; }),
      areaCode: must(header, "Cód. Área de Separação", function (h) { return h === "cod. area de separacao"; }),
      area: must(header, "Desc. Área de Separação", function (h) { return h === "desc. area de separacao"; }),
      boxes: must(header, "Qt. Caixas Pallet", function (h) { return h === "qt. caixas pallet"; }),
      units: must(header, "Qt. Unidade", function (h) { return h === "qt. unidade"; }),
      closed: must(header, "Pallet Fechado", function (h) { return h === "pallet fechado"; }),
      seq: must(header, "Seq. Item", function (h) { return h === "seq. item"; }),
      cap: {},
      used: {},
    };
    SIZES.forEach(function (size) {
      cols.cap[size] = must(header, "Capacidade Veic. Pallet " + size, function (h) {
        return h === "capacidade veic. pallet " + size;
      });
      cols.used[size] = must(header, "Qt. Utilizada Mapa Pallet " + size, function (h) {
        return h === "qt. utilizada mapa pallet " + size;
      });
    });
    return cols;
  }

  function kindOf(area, areaCode) {
    var text = norm(area);
    if (clean(areaCode) === "000" || text.indexOf("sem area") >= 0) return "sem";
    if (text.indexOf("retorn") >= 0) return "ret";
    if (text.indexOf("descart") >= 0) return "desc";
    if (text.indexOf("mkt") >= 0) return "mkt";
    if (text.indexOf("fechado") >= 0) return "fech";
    if (text.indexOf("nao pallet") >= 0) return "solto";
    return "outro";
  }

  function isLoose(code) {
    return norm(code).indexOf("nao pallet") >= 0;
  }

  function parseCode(code) {
    var match = /^P_([A-Za-z])_(\d+)_(\d+)\/(\d+)$/.exec(code);
    if (!match) {
      return { side: "Z", bay: 9999, footprint: 0, known: false };
    }
    return {
      side: match[1].toUpperCase(),
      bay: Number(match[2]),
      footprint: Number(match[4]),
      known: true,
    };
  }

  function parseInf(text) {
    var lines = String(text || "")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .filter(function (line) { return line.trim() !== ""; });
    if (!lines.length) throw new Error("Arquivo vazio.");
    var header = lines[0].split(";");
    var cols = columns(header);
    var rows = [];
    for (var i = 1; i < lines.length; i += 1) {
      var cells = lines[i].split(";");
      var map = clean(cells[cols.map]);
      if (!map) continue;
      var cap = {};
      var used = {};
      SIZES.forEach(function (size) {
        cap[size] = num(cells[cols.cap[size]]);
        used[size] = num(cells[cols.used[size]]);
      });
      var area = clean(cells[cols.area]);
      var areaCode = clean(cells[cols.areaCode]);
      rows.push({
        map: map,
        date: clean(cells[cols.date]),
        status: clean(cells[cols.status]),
        type: clean(cells[cols.type]),
        warehouse: clean(cells[cols.warehouse]),
        plate: clean(cells[cols.plate]),
        cap: cap,
        used: used,
        emptyBays: num(cells[cols.emptyBays]),
        palletCode: clean(cells[cols.pallet]).replace(/^'+/, "").replace(/'+$/, ""),
        sku: clean(cells[cols.sku]),
        name: clean(cells[cols.name]),
        pack: clean(cells[cols.pack]),
        areaCode: areaCode,
        area: area,
        kind: kindOf(area, areaCode),
        boxes: num(cells[cols.boxes]),
        units: num(cells[cols.units]),
        closed: norm(cells[cols.closed]) === "sim",
        seq: num(cells[cols.seq]),
        fileIndex: i,
      });
    }
    if (!rows.length) throw new Error("O arquivo não tem linhas de produto.");
    return rows;
  }

  function itemSort(a, b) {
    var aSeq = a.seq === 0 ? 10000 : a.seq;
    var bSeq = b.seq === 0 ? 10000 : b.seq;
    if (aSeq !== bSeq) return aSeq - bSeq;
    if (a.sku < b.sku) return -1;
    if (a.sku > b.sku) return 1;
    return 0;
  }

  function palletSort(a, b) {
    if (a.bay !== b.bay) return a.bay - b.bay;
    if (a.side !== b.side) return a.side < b.side ? -1 : 1;
    if (a.code < b.code) return -1;
    if (a.code > b.code) return 1;
    return 0;
  }

  function outOfOrder(items) {
    var fileOrder = items
      .filter(function (item) { return item.seq > 0; })
      .slice()
      .sort(function (a, b) { return a.fileIndex - b.fileIndex; })
      .map(function (item) { return item.seq; });
    for (var i = 1; i < fileOrder.length; i += 1) {
      if (fileOrder[i] < fileOrder[i - 1]) return true;
    }
    return false;
  }

  function makePallet(code, items) {
    var parsed = parseCode(code);
    var sorted = items.slice().sort(itemSort);
    var boxes = 0;
    var units = 0;
    var noArea = 0;
    var unsequenced = 0;
    var corridors = {};
    sorted.forEach(function (item) {
      boxes += item.boxes;
      units += item.units;
      if (item.kind === "sem") noArea += 1;
      if (item.seq === 0) unsequenced += 1;
      if (item.kind === "desc" || item.kind === "ret" || item.kind === "mkt") corridors[item.kind] = true;
    });
    var corridorList = Object.keys(corridors);
    return {
      code: code,
      side: parsed.side,
      bay: parsed.bay,
      footprint: parsed.footprint,
      known: parsed.known,
      closed: sorted.length > 0 && sorted.every(function (item) { return item.closed; }),
      items: sorted,
      boxes: boxes,
      units: units,
      noArea: noArea,
      unsequenced: unsequenced,
      multiArea: corridorList.length > 1,
      corridors: corridorList,
      outOfOrder: outOfOrder(sorted),
    };
  }

  function pagesOf(count) {
    if (count <= 0) return 0;
    if (count <= COMPACT_MAX) return 1;
    return Math.ceil(count / FULL_PAGE);
  }

  function planFromRows(rows) {
    var byMap = new Map();
    rows.forEach(function (row) {
      if (!byMap.has(row.map)) {
        byMap.set(row.map, {
          id: row.map,
          date: row.date,
          status: row.status,
          type: row.type,
          warehouse: row.warehouse,
          plate: row.plate,
          cap: row.cap,
          used: row.used,
          emptyBays: row.emptyBays,
          groups: new Map(),
        });
      }
      var map = byMap.get(row.map);
      if (!map.groups.has(row.palletCode)) map.groups.set(row.palletCode, []);
      map.groups.get(row.palletCode).push(row);
    });

    var maps = [];
    byMap.forEach(function (map) {
      var pallets = [];
      var loose = [];
      map.groups.forEach(function (items, code) {
        if (isLoose(code)) {
          loose = loose.concat(items.slice().sort(itemSort));
          return;
        }
        pallets.push(makePallet(code, items));
      });
      pallets.sort(palletSort);
      loose.sort(function (a, b) {
        if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
        return a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0;
      });
      var looseBoxes = loose.reduce(function (sum, item) { return sum + item.boxes; }, 0);
      var looseUnits = loose.reduce(function (sum, item) { return sum + item.units; }, 0);
      maps.push({
        id: map.id,
        date: map.date,
        status: map.status,
        type: map.type,
        warehouse: map.warehouse,
        plate: map.plate,
        cap: map.cap,
        used: map.used,
        emptyBays: map.emptyBays,
        pallets: pallets,
        build: pallets.filter(function (pallet) { return !pallet.closed; }),
        closed: pallets.filter(function (pallet) { return pallet.closed; }),
        loose: loose,
        looseBoxes: looseBoxes,
        looseUnits: looseUnits,
        also: [],
      });
    });
    maps.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });

    var plates = new Map();
    maps.forEach(function (map) {
      if (!plates.has(map.plate)) plates.set(map.plate, []);
      plates.get(map.plate).push(map.id);
    });
    var sharedPlates = [];
    plates.forEach(function (ids, plate) {
      if (ids.length < 2) return;
      sharedPlates.push({ plate: plate, maps: ids.slice() });
      maps.forEach(function (map) {
        if (map.plate === plate) map.also = ids.filter(function (id) { return id !== map.id; });
      });
    });

    var totals = {
      lines: rows.length,
      maps: maps.length,
      plates: plates.size,
      sharedPlates: sharedPlates,
      boxes: rows.reduce(function (sum, row) { return sum + row.boxes; }, 0),
      units: rows.reduce(function (sum, row) { return sum + row.units; }, 0),
      closedPallets: 0,
      closedBoxes: 0,
      buildPallets: 0,
      buildLines: 0,
      buildBoxes: 0,
      buildPages: 0,
      looseLines: 0,
      looseBoxes: 0,
      looseUnits: 0,
      outOfOrder: 0,
      multiArea: 0,
      noArea: 0,
      unsequencedPallets: 0,
    };
    maps.forEach(function (map) {
      totals.closedPallets += map.closed.length;
      totals.looseLines += map.loose.length;
      totals.looseBoxes += map.looseBoxes;
      totals.looseUnits += map.looseUnits;
      map.closed.forEach(function (pallet) { totals.closedBoxes += pallet.boxes; });
      map.build.forEach(function (pallet) {
        totals.buildPallets += 1;
        totals.buildLines += pallet.items.length;
        totals.buildBoxes += pallet.boxes;
        totals.buildPages += pagesOf(pallet.items.length);
        if (pallet.outOfOrder) totals.outOfOrder += 1;
        if (pallet.multiArea) totals.multiArea += 1;
        totals.noArea += pallet.noArea;
        if (pallet.unsequenced) totals.unsequencedPallets += 1;
      });
    });

    return { maps: maps, totals: totals };
  }

  globalThis.FolhaPalete = {
    FULL_PAGE: FULL_PAGE,
    COMPACT_MAX: COMPACT_MAX,
    KIND_LABEL: KIND_LABEL,
    SIZES: SIZES,
    parseInf: parseInf,
    planFromRows: planFromRows,
    pagesOf: pagesOf,
  };
})();
