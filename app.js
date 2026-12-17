(function () {
  var api = globalThis.FolhaPalete;
  var FULL_PAGE = api.FULL_PAGE;
  var COMPACT_MAX = api.COMPACT_MAX;
  var KIND_LABEL = api.KIND_LABEL;
  var SIZES = api.SIZES;
  var fmt = new Intl.NumberFormat("pt-BR");

  var plan = null;
  var mode = "montagem";
  var selected = new Set();
  var fileLabel = "";

  var MODES = [
    ["montagem", "Montagem"],
    ["area", "Por área"],
    ["fechado", "Fechados"],
    ["soltos", "Soltos"],
    ["excecoes", "Exceções"],
    ["pacote", "Pacote"],
  ];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function plural(count, one, many) {
    return fmt.format(count) + " " + (count === 1 ? one : many);
  }

  function qtyOf(item) {
    if (item.boxes > 0) return { n: item.boxes, u: "cx" };
    if (item.units > 0) return { n: item.units, u: "un" };
    return { n: 0, u: "cx" };
  }

  function letter(kind) {
    return { desc: "D", ret: "R", mkt: "M", sem: "!", fech: "F", solto: "S" }[kind] || "?";
  }

  function place(pallet) {
    if (!pallet.known) return "Palete sem código padrão";
    return "Lado " + pallet.side + " · posição " + String(pallet.bay).padStart(2, "0") + " · base " + pallet.footprint;
  }

  function slot(map, pallet) {
    var index = map.pallets.findIndex(function (item) { return item.code === pallet.code; });
    return (index + 1) + " de " + map.pallets.length;
  }

  function capacityLine(map) {
    var parts = SIZES.filter(function (size) { return map.cap[size] || map.used[size]; })
      .map(function (size) { return "base " + size + ": " + map.used[size] + " de " + map.cap[size]; });
    return parts.join(" · ");
  }

  function alsoLine(map) {
    if (!map.also.length) return "";
    return "Esta placa também está no mapa " + map.also.join(" e ") + ".";
  }

  function chunk(items, size) {
    var pages = [];
    for (var i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
    return pages;
  }

  function currentQuery() {
    var screen = document.getElementById("screen");
    return ((screen && screen.dataset.filter) || "").trim().toLowerCase();
  }

  function matchesQuery(map, query) {
    if (!query) return true;
    return (map.id + " " + map.plate).toLowerCase().indexOf(query) >= 0;
  }

  function selectedMaps() {
    if (!plan) return [];
    var query = currentQuery();
    return plan.maps.filter(function (map) {
      return selected.has(map.id) && matchesQuery(map, query);
    });
  }

  function exceptionsOf(map) {
    var rows = [];
    map.build.forEach(function (pallet) {
      pallet.items.forEach(function (item) {
        var reasons = [];
        if (item.kind === "sem") reasons.push("Sem área de separação");
        if (item.seq === 0) reasons.push("Sem sequência");
        if (reasons.length) rows.push({ pallet: pallet, item: item, reasons: reasons });
      });
    });
    return rows;
  }

  function areaGroups(map) {
    var groups = { desc: [], ret: [], mkt: [] };
    map.build.forEach(function (pallet) {
      pallet.items.forEach(function (item) {
        if (groups[item.kind]) groups[item.kind].push({ pallet: pallet, item: item });
      });
    });
    return ["desc", "ret", "mkt"]
      .filter(function (kind) { return groups[kind].length; })
      .map(function (kind) { return { kind: kind, label: KIND_LABEL[kind], rows: groups[kind] }; });
  }

  function countMode(map, id) {
    if (id === "montagem") return map.build.reduce(function (sum, pallet) { return sum + api.pagesOf(pallet.items.length); }, 0);
    if (id === "fechado") return map.closed.length ? Math.ceil(map.closed.length / FULL_PAGE) : 0;
    if (id === "soltos") return map.loose.length ? Math.max(1, Math.ceil(map.loose.length / FULL_PAGE)) : 0;
    if (id === "excecoes") return exceptionsOf(map).length ? Math.ceil(exceptionsOf(map).length / FULL_PAGE) : 0;
    if (id === "area") {
      return areaGroups(map).reduce(function (sum, group) {
        return sum + Math.ceil(group.rows.length / FULL_PAGE);
      }, 0);
    }
    if (id === "pacote") {
      return 1 + countMode(map, "excecoes") + countMode(map, "fechado") + countMode(map, "montagem") + countMode(map, "soltos");
    }
    return 0;
  }

  function countSelected(id) {
    return selectedMaps().reduce(function (sum, map) { return sum + countMode(map, id); }, 0);
  }

  function itemRowClass(item) {
    var names = [];
    if (item.kind === "sem") names.push("is-gap");
    if (item.seq === 0) names.push("is-noseq");
    return names.join(" ");
  }

  function drawQty(td, item) {
    var qty = qtyOf(item);
    td.append(el("b", "qty-n", fmt.format(qty.n)));
    td.append(el("span", "qty-u", qty.u));
  }

  function drawArea(td, item) {
    td.append(el("span", "badge b-" + item.kind, letter(item.kind)));
    td.append(el("span", "area-name", KIND_LABEL[item.kind] || item.area));
  }

  function drawTick(td) {
    td.append(el("span", "tick"));
  }

  function table(columns, data, rowClass) {
    var node = el("table");
    var head = el("tr");
    columns.forEach(function (column) { head.append(el("th", column.cls || "", column.label)); });
    var thead = el("thead");
    thead.append(head);
    node.append(thead);
    var body = el("tbody");
    data.forEach(function (row) {
      var tr = el("tr", rowClass ? rowClass(row) : "");
      columns.forEach(function (column) {
        var td = el("td", column.cls || "");
        column.draw(td, row);
        tr.append(td);
      });
      body.append(tr);
    });
    node.append(body);
    return node;
  }

  var productColumns = [
    { label: "#", cls: "c-seq", draw: function (td, item) { td.textContent = item.seq ? String(item.seq).padStart(2, "0") : "—"; } },
    { label: "Qtd", cls: "c-qty", draw: drawQty },
    { label: "Código", cls: "c-sku", draw: function (td, item) { td.textContent = item.sku; } },
    { label: "Produto", cls: "c-name", draw: function (td, item) { td.textContent = item.name; } },
    { label: "Emb.", cls: "c-pack", draw: function (td, item) { td.textContent = item.pack; } },
    { label: "Área", cls: "c-area", draw: drawArea },
    { label: "", cls: "c-tick", draw: drawTick },
  ];

  function facts() {
    var list = el("ul", "facts");
    for (var i = 0; i < arguments.length; i += 2) {
      var item = el("li");
      item.append(el("b", "", arguments[i]));
      if (arguments[i + 1]) item.append(el("span", "", " " + arguments[i + 1]));
      list.append(item);
    }
    return list;
  }

  function sheet(options) {
    var article = el("article", "sheet " + (options.compact ? "compact" : "full") + " tone-" + options.tone);
    var head = el("header", "sheet-head");
    head.append(el("p", "kicker", options.kicker));
    var row = el("div", "id-row");
    row.append(el("h2", "", options.title));
    var meta = el("div", "meta");
    (options.meta || []).forEach(function (line) { if (line) meta.append(el("p", "", line)); });
    row.append(meta);
    head.append(row);
    if (options.facts) head.append(options.facts);
    if (options.note) head.append(el("p", "note", options.note));
    article.append(head);
    if (options.body) article.append(options.body);
    var foot = el("footer", "sheet-foot");
    foot.append(el("span", "", options.foot || ""));
    foot.append(el("span", "sign", options.sign || "Montador ____________    Início ______    Fim ______"));
    article.append(foot);
    return article;
  }

  function montagemNote(pallet) {
    var bits = [];
    if (pallet.corridors.length === 1) bits.push("Corredor " + KIND_LABEL[pallet.corridors[0]] + ".");
    if (pallet.corridors.length > 1) {
      bits.push("Corredores " + pallet.corridors.map(function (kind) { return KIND_LABEL[kind]; }).join(" e ") + ". Empilhe na ordem do #.");
    }
    if (pallet.noArea) bits.push(plural(pallet.noArea, "item sem área", "itens sem área") + " no fim da lista.");
    if (pallet.unsequenced) bits.push(plural(pallet.unsequenced, "item sem sequência", "itens sem sequência") + " no fim da lista.");
    return bits.join(" ");
  }

  function montagemSheets(map) {
    var sheets = [];
    map.build.forEach(function (pallet) {
      var compact = pallet.items.length <= COMPACT_MAX;
      var pages = compact ? [pallet.items] : chunk(pallet.items, FULL_PAGE);
      pages.forEach(function (items, index) {
        var pageBoxes = items.reduce(function (sum, item) { return sum + item.boxes; }, 0);
        var pageUnits = items.reduce(function (sum, item) { return sum + item.units; }, 0);
        var qty = fmt.format(pallet.boxes) + " cx";
        if (pallet.units) qty += " + " + fmt.format(pallet.units) + " un";
        sheets.push({
          compact: compact,
          el: sheet({
            tone: "montar",
            compact: compact,
            kicker: "Montagem · mapa " + map.id + " · " + map.date,
            title: pallet.code,
            meta: [map.plate, place(pallet), map.warehouse, alsoLine(map)],
            facts: facts(
              qty, "no palete",
              String(pallet.items.length), pallet.items.length === 1 ? "item" : "itens",
              slot(map, pallet), "no caminhão"
            ),
            note: montagemNote(pallet),
            body: table(productColumns, items, itemRowClass),
            foot: "Folha " + (index + 1) + "/" + pages.length + " · " + fmt.format(pageBoxes) + " cx"
              + (pageUnits ? " · " + fmt.format(pageUnits) + " un" : "") + " nesta folha",
          }),
        });
      });
    });
    return sheets;
  }

  function packSheets(sheets) {
    var nodes = [];
    var pack = null;
    sheets.forEach(function (entry) {
      if (entry.compact) {
        if (!pack) {
          pack = el("div", "pack");
          nodes.push(pack);
        }
        pack.append(entry.el);
        return;
      }
      pack = null;
      nodes.push(entry.el);
    });
    return nodes;
  }

  function renderCapa(map) {
    var rows = map.pallets.map(function (pallet) {
      return {
        code: pallet.code,
        job: pallet.closed ? "Puxar fechado" : "Montar",
        boxes: fmt.format(pallet.boxes),
        items: String(pallet.items.length),
        obs: pallet.multiArea ? "Mistura corredor" : (pallet.noArea ? "Item sem área" : place(pallet)),
      };
    });
    var wrap = el("div");
    wrap.append(table([
      { label: "Palete", cls: "c-sku", draw: function (td, row) { td.textContent = row.code; } },
      { label: "Serviço", cls: "c-job", draw: function (td, row) { td.textContent = row.job; } },
      { label: "Caixas", cls: "c-num", draw: function (td, row) { td.textContent = row.boxes; } },
      { label: "Itens", cls: "c-num", draw: function (td, row) { td.textContent = row.items; } },
      { label: "Obs.", cls: "c-name", draw: function (td, row) { td.textContent = row.obs; } },
    ], rows, function (row) { return row.job === "Puxar fechado" ? "is-closed" : ""; }));
    if (map.loose.length) {
      wrap.append(el("p", "after", plural(map.loose.length, "item solto", "itens soltos")
        + " (" + fmt.format(map.looseBoxes) + " cx"
        + (map.looseUnits ? " · " + fmt.format(map.looseUnits) + " un" : "")
        + ") na última folha deste mapa."));
    }
    return sheet({
      tone: "capa",
      kicker: "Mapa " + map.id + " · " + map.date + " · " + map.status,
      title: map.plate,
      meta: [map.warehouse, map.type, capacityLine(map), alsoLine(map)],
      facts: facts(
        String(map.build.length), "para montar",
        String(map.closed.length), "fechados",
        String(map.loose.length), "soltos"
      ),
      note: "Folhas na ordem da posição no caminhão: posição 01 lado A, posição 01 lado M, e assim por diante.",
      body: wrap,
      foot: "Capa do mapa " + map.id,
      sign: "Conferente ____________    Liberado ______",
    });
  }

  function renderFechados(map, allowCompact) {
    if (!map.closed.length) return [];
    var pages = chunk(map.closed, FULL_PAGE);
    return pages.map(function (part, index) {
      var boxes = part.reduce(function (sum, pallet) { return sum + pallet.boxes; }, 0);
      return sheet({
        tone: "fechado",
        compact: allowCompact && map.closed.length <= COMPACT_MAX,
        kicker: "Palete fechado · mapa " + map.id + " · " + map.date,
        title: map.plate,
        meta: ["Puxar o palete inteiro. Fora da mesa de montagem.", map.warehouse, alsoLine(map)],
        facts: facts(fmt.format(boxes), "cx nesta folha", String(part.length), part.length === 1 ? "palete" : "paletes"),
        body: table([
          { label: "Palete", cls: "c-sku", draw: function (td, pallet) { td.textContent = pallet.code; } },
          { label: "Posição", cls: "c-name", draw: function (td, pallet) { td.textContent = place(pallet); } },
          { label: "Qtd", cls: "c-qty", draw: function (td, pallet) {
            td.append(el("b", "qty-n", fmt.format(pallet.boxes || pallet.units)));
            td.append(el("span", "qty-u", pallet.boxes ? "cx" : "un"));
          } },
          { label: "Código", cls: "c-sku", draw: function (td, pallet) {
            td.textContent = pallet.items.map(function (item) { return item.sku; }).join(" · ");
          } },
          { label: "Produto", cls: "c-name", draw: function (td, pallet) {
            td.textContent = pallet.items.map(function (item) { return item.name; }).join(" · ");
          } },
          { label: "", cls: "c-tick", draw: drawTick },
        ], part),
        foot: "Folha " + (index + 1) + "/" + pages.length,
        sign: "Empilhadeira ____________    Hora ______",
      });
    });
  }

  function renderSoltos(map, allowCompact) {
    if (!map.loose.length) return [];
    var pages = chunk(map.loose, FULL_PAGE);
    return pages.map(function (part, index) {
      var boxes = part.reduce(function (sum, item) { return sum + item.boxes; }, 0);
      var units = part.reduce(function (sum, item) { return sum + item.units; }, 0);
      return sheet({
        tone: "solto",
        compact: allowCompact && map.loose.length <= COMPACT_MAX,
        kicker: "Soltos · mapa " + map.id + " · " + map.date,
        title: map.plate,
        meta: ["Itens fora de palete. A quantidade em un é peça, não caixa.", map.warehouse, alsoLine(map)],
        facts: facts(fmt.format(boxes), "cx", fmt.format(units), "un", String(map.loose.length), map.loose.length === 1 ? "item" : "itens"),
        body: table(productColumns, part, function (item) { return item.kind === "sem" ? "is-gap" : ""; }),
        foot: "Folha " + (index + 1) + "/" + pages.length,
      });
    });
  }

  function renderExcecoes(map) {
    var rows = exceptionsOf(map);
    if (!rows.length) return [];
    var pages = chunk(rows, FULL_PAGE);
    return pages.map(function (part, index) {
      return sheet({
        tone: "excep",
        kicker: "Exceções · mapa " + map.id + " · " + map.date,
        title: map.plate,
        meta: ["Resolver antes de liberar a montagem.", map.warehouse, alsoLine(map)],
        facts: facts(String(rows.length), "itens para olhar"),
        body: table([
          { label: "Palete", cls: "c-sku", draw: function (td, row) { td.textContent = row.pallet.code; } },
          { label: "#", cls: "c-seq", draw: function (td, row) { td.textContent = row.item.seq ? String(row.item.seq).padStart(2, "0") : "—"; } },
          { label: "Qtd", cls: "c-qty", draw: function (td, row) { drawQty(td, row.item); } },
          { label: "Código", cls: "c-sku", draw: function (td, row) { td.textContent = row.item.sku; } },
          { label: "Produto", cls: "c-name", draw: function (td, row) { td.textContent = row.item.name; } },
          { label: "Motivo", cls: "c-name", draw: function (td, row) { td.textContent = row.reasons.join(" · "); } },
        ], part, function (row) { return itemRowClass(row.item); }),
        foot: "Folha " + (index + 1) + "/" + pages.length,
        sign: "Supervisor ____________    Hora ______",
      });
    });
  }

  function renderArea(map) {
    var nodes = [];
    areaGroups(map).forEach(function (group) {
      var boxes = group.rows.reduce(function (sum, row) { return sum + row.item.boxes; }, 0);
      var pages = chunk(group.rows, FULL_PAGE);
      pages.forEach(function (part, index) {
        nodes.push(sheet({
          tone: "area",
          kicker: "Separação · " + group.label + " · mapa " + map.id + " · " + map.date,
          title: map.plate,
          meta: ["Um passe neste corredor. A coluna Palete é onde a caixa entra.", map.warehouse, alsoLine(map)],
          facts: facts(fmt.format(boxes), "cx no corredor", String(group.rows.length), group.rows.length === 1 ? "item" : "itens"),
          note: "Itens sem área ficam na folha de exceções, porque não têm corredor.",
          body: table([
            { label: "Palete", cls: "c-sku", draw: function (td, row) { td.textContent = row.pallet.code; } },
            { label: "#", cls: "c-seq", draw: function (td, row) { td.textContent = row.item.seq ? String(row.item.seq).padStart(2, "0") : "—"; } },
            { label: "Qtd", cls: "c-qty", draw: function (td, row) { drawQty(td, row.item); } },
            { label: "Código", cls: "c-sku", draw: function (td, row) { td.textContent = row.item.sku; } },
            { label: "Produto", cls: "c-name", draw: function (td, row) { td.textContent = row.item.name; } },
            { label: "Emb.", cls: "c-pack", draw: function (td, row) { td.textContent = row.item.pack; } },
            { label: "", cls: "c-tick", draw: drawTick },
          ], part),
          foot: group.label + " · folha " + (index + 1) + "/" + pages.length,
        }));
      });
    });
    return nodes;
  }

  function renderPacote(map) {
    var nodes = [renderCapa(map)];
    renderExcecoes(map).forEach(function (node) { nodes.push(node); });
    renderFechados(map, false).forEach(function (node) { nodes.push(node); });
    packSheets(montagemSheets(map)).forEach(function (node) { nodes.push(node); });
    renderSoltos(map, false).forEach(function (node) { nodes.push(node); });
    return nodes;
  }

  function renderPreview() {
    var out = document.getElementById("out");
    clear(out);
    var maps = selectedMaps();
    if (!plan) {
      out.append(el("p", "empty", "A prévia aparece aqui depois do arquivo."));
      return;
    }
    if (!maps.length) {
      out.append(el("p", "empty", "Marque ao menos um mapa."));
      return;
    }
    var nodes = [];
    maps.forEach(function (map) {
      if (mode === "montagem") packSheets(montagemSheets(map)).forEach(function (node) { nodes.push(node); });
      if (mode === "area") renderArea(map).forEach(function (node) { nodes.push(node); });
      if (mode === "fechado") renderFechados(map, true).forEach(function (node) { nodes.push(node); });
      if (mode === "soltos") renderSoltos(map, true).forEach(function (node) { nodes.push(node); });
      if (mode === "excecoes") renderExcecoes(map).forEach(function (node) { nodes.push(node); });
      if (mode === "pacote") renderPacote(map).forEach(function (node) { nodes.push(node); });
    });
    if (!nodes.length) {
      out.append(el("p", "empty", "Nada para imprimir neste modo nos mapas marcados."));
      return;
    }
    nodes.forEach(function (node) { out.append(node); });
    var label = MODES.filter(function (item) { return item[0] === mode; })[0][1];
    if (maps.length === 1) document.title = label + " " + maps[0].id + " " + maps[0].plate;
    else document.title = label + " · " + maps.length + " mapas";
  }

  function insight(totals) {
    var shared = totals.sharedPlates.map(function (entry) {
      return entry.plate + " (" + entry.maps.join(", ") + ")";
    }).join("; ");
    return [
      fmt.format(totals.lines) + " linhas no arquivo, " + plural(totals.maps, "mapa", "mapas") + ", " + plural(totals.plates, "placa", "placas") + ".",
      plural(totals.buildPallets, "palete para montar", "paletes para montar") + " (" + fmt.format(totals.buildBoxes) + " cx) viram " + plural(totals.buildPages, "folha", "folhas") + ", já na ordem da Seq. Item.",
      plural(totals.outOfOrder, "palete de montagem está", "paletes de montagem estão") + " em outra ordem no arquivo. A folha segue a sequência de empilhar.",
      plural(totals.closedPallets, "palete fechado soma", "paletes fechados somam") + " " + fmt.format(totals.closedBoxes) + " cx e saem no checklist da empilhadeira.",
      plural(totals.multiArea, "palete de montagem mistura", "paletes de montagem misturam") + " corredor. O modo Por área junta o passe de cada um.",
      plural(totals.noArea, "item dentro de palete está", "itens dentro de palete estão") + " sem área, e " + plural(totals.unsequencedPallets, "palete tem item", "paletes têm item") + " sem sequência.",
      shared ? "A mesma placa em mais de um mapa: " + shared + ". O número do mapa vai em cada folha." : "",
    ].filter(Boolean).join(" ");
  }

  function renderScreen() {
    var screen = document.getElementById("screen");
    clear(screen);
    var head = el("header", "top");
    head.append(el("p", "brand", "Folha de palete"));
    head.append(el("h1", "", "Montagem na ordem de empilhar"));
    screen.append(head);

    var drop = el("label", "drop");
    drop.setAttribute("for", "file");
    var input = el("input");
    input.id = "file";
    input.type = "file";
    input.accept = ".inf,.txt,.csv,text/plain";
    input.addEventListener("change", function () {
      if (input.files && input.files[0]) loadFile(input.files[0]);
    });
    drop.append(input);
    drop.append(el("span", "drop-title", plan ? fileLabel : "Soltar o .inf do mapa"));
    drop.append(el("span", "drop-sub", plan ? "Trocar arquivo" : "Exportação do OCP Promax, separada por ponto e vírgula"));
    screen.append(drop);
    ["dragover", "dragenter"].forEach(function (name) {
      drop.addEventListener(name, function (event) {
        event.preventDefault();
        drop.classList.add("hot");
      });
    });
    ["dragleave", "drop"].forEach(function (name) {
      drop.addEventListener(name, function (event) {
        event.preventDefault();
        drop.classList.remove("hot");
      });
    });
    drop.addEventListener("drop", function (event) {
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) loadFile(file);
    });

    if (!plan) {
      screen.append(el("p", "lead", "Cada palete de montagem sai numa folha, com a quantidade grande e a sequência de empilhar. Palete fechado vai para a empilhadeira. Solto e item sem área saem da mesa."));
      return;
    }

    var totals = plan.totals;
    var stats = el("div", "stats");
    [
      [fmt.format(totals.maps), "mapas"],
      [fmt.format(totals.buildPages), "folhas de montagem"],
      [fmt.format(totals.closedPallets), "paletes fechados"],
      [fmt.format(totals.outOfOrder), "fora de ordem no arquivo"],
    ].forEach(function (pair) {
      var card = el("div", "stat");
      card.append(el("b", "", pair[0]));
      card.append(el("span", "", pair[1]));
      stats.append(card);
    });
    screen.append(stats);
    screen.append(el("p", "insight", insight(totals)));

    var modes = el("div", "modes");
    MODES.forEach(function (entry) {
      var button = el("button", "mode" + (entry[0] === mode ? " on" : ""), entry[1]);
      button.type = "button";
      button.append(el("span", "count", fmt.format(countSelected(entry[0]))));
      button.addEventListener("click", function () {
        mode = entry[0];
        render();
      });
      modes.append(button);
    });
    screen.append(modes);

    var tools = el("div", "tools");
    var search = el("input");
    search.type = "search";
    search.placeholder = "Filtrar mapa ou placa";
    search.value = screen.dataset.filter || "";
    search.addEventListener("input", function () {
      var pos = search.selectionStart;
      screen.dataset.filter = search.value;
      render();
      var again = document.querySelector("#screen input[type=search]");
      if (again) {
        again.focus();
        again.setSelectionRange(pos, pos);
      }
    });
    var all = el("button", "text", "Marcar");
    all.type = "button";
    all.addEventListener("click", function () {
      plan.maps.forEach(function (map) { selected.add(map.id); });
      render();
    });
    var none = el("button", "text", "Limpar");
    none.type = "button";
    none.addEventListener("click", function () {
      selected.clear();
      render();
    });
    tools.append(search, all, none);
    screen.append(tools);

    var list = el("div", "maps");
    list.id = "maps";
    screen.append(list);
    renderMaps(search.value);

    var bar = el("div", "print-bar");
    var print = el("button", "print", "Imprimir");
    print.type = "button";
    print.disabled = countSelected(mode) === 0;
    print.addEventListener("click", function () {
      renderPreview();
      window.print();
    });
    bar.append(print);
    bar.append(el("p", "hint", "No diálogo, desmarque cabeçalho e rodapé. Para levar ao armazém, escolha Salvar como PDF."));
    screen.append(bar);
  }

  function renderMaps(filter) {
    var list = document.getElementById("maps");
    if (!list || !plan) return;
    clear(list);
    var query = (filter || "").trim().toLowerCase();
    plan.maps.forEach(function (map) {
      var hay = (map.id + " " + map.plate).toLowerCase();
      if (query && hay.indexOf(query) < 0) return;
      var label = el("label", "map");
      var box = el("input");
      box.type = "checkbox";
      box.checked = selected.has(map.id);
      box.addEventListener("change", function () {
        if (box.checked) selected.add(map.id);
        else selected.delete(map.id);
        render();
      });
      var text = el("span", "map-text");
      text.append(el("b", "", map.id + " · " + map.plate));
      var sub = plural(map.build.length, "montar", "montar") + " · " + map.closed.length + " fechado · " + map.loose.length + " soltos";
      if (map.also.length) sub += " · placa também no " + map.also.join(", ");
      text.append(el("small", "", sub));
      label.append(box, text);
      list.append(label);
    });
  }

  function render() {
    document.body.classList.toggle("has-file", Boolean(plan));
    renderScreen();
    renderPreview();
  }

  function loadText(name, text) {
    var rows = api.parseInf(text);
    plan = api.planFromRows(rows);
    selected = new Set(plan.maps.map(function (map) { return map.id; }));
    fileLabel = name;
    mode = "montagem";
    var screen = document.getElementById("screen");
    if (screen) delete screen.dataset.filter;
    render();
  }

  function loadFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var bytes = new Uint8Array(reader.result);
      var utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      var text = utf8.indexOf("Nr. Mapa") >= 0 && utf8.indexOf("\uFFFD") < 0
        ? utf8
        : new TextDecoder("windows-1252").decode(bytes);
      try {
        loadText(file.name, text);
      } catch (error) {
        plan = null;
        render();
        var screen = document.getElementById("screen");
        screen.append(el("p", "error", error.message || "Não foi possível ler o arquivo."));
      }
    };
    reader.readAsArrayBuffer(file);
  }

  render();
})();
