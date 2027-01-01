/* DocChase prototype UI. All state is local. Nothing is sent. */
(function () {
  "use strict";

  var KEY = "docchase.demo.v1";
  var persistent = true;
  var state;
  var dragId = null;
  var toastTimer = 0;
  var focusTitle = false;
  var ui = {
    q: "",
    stage: "all",
    preparer: "all",
    openOnly: false,
    sort: "name",
    reminderId: "",
    portalId: "",
    portalName: "",
    lastMatch: null,
    undo: null,
    modalKind: "",
    csvParsed: null,
    pendingBackup: null,
    pendingDeleteId: "",
    pendingRemoveItem: null
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function canStore() {
    try {
      localStorage.setItem("__docchase_probe", "1");
      localStorage.removeItem("__docchase_probe");
      return true;
    } catch (err) {
      return false;
    }
  }

  function cloneSeed() {
    return structuredClone(window.DOCCHASE_SEED);
  }

  function normalizeStored(parsed) {
    var settings = parsed.settings;
    var year = Number(settings.taxYear);
    settings.taxYear = isFinite(year) && year >= 2000 && year <= 2100 ? year : 2026;
    if (settings.mode !== "firm" && settings.mode !== "sample") settings.mode = "sample";
    if (typeof settings.sampleClientsKept !== "boolean") settings.sampleClientsKept = false;
    if (typeof settings.replyToEmail !== "string") settings.replyToEmail = "";
    else settings.replyToEmail = settings.replyToEmail.trim();
    if (typeof settings.includeClientLink !== "boolean") settings.includeClientLink = true;
    if (!Array.isArray(settings.preparers)) {
      var seen = {};
      settings.preparers = [];
      (parsed.clients || []).forEach(function (client) {
        if (client.preparer && !seen[client.preparer]) {
          seen[client.preparer] = true;
          settings.preparers.push(client.preparer);
        }
      });
    }
    settings.preparers = settings.preparers.map(function (name) {
      return String(name || "").trim();
    }).filter(Boolean);
    DocChase.hydrateWorkspace(parsed);
    return parsed;
  }

  function load() {
    var seed = cloneSeed();
    if (!canStore()) {
      persistent = false;
      return DocChase.hydrateWorkspace(seed);
    }
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) {
        DocChase.hydrateWorkspace(seed);
        localStorage.setItem(KEY, JSON.stringify(seed));
        return seed;
      }
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !parsed.settings || !parsed.settings.cadence || !Array.isArray(parsed.clients)) {
        throw new Error("bad shape");
      }
      normalizeStored(parsed);
      if (!parsed.clients.length && parsed.settings.mode !== "firm") throw new Error("empty sample");
      return parsed;
    } catch (err) {
      DocChase.hydrateWorkspace(seed);
      try { localStorage.setItem(KEY, JSON.stringify(seed)); } catch (ignore) {}
      return seed;
    }
  }

  function save() {
    if (!persistent) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      persistent = false;
    }
  }

  function findClient(id) {
    for (var i = 0; i < state.clients.length; i += 1) {
      if (state.clients[i].id === id) return state.clients[i];
    }
    return null;
  }

  function firstOpenId() {
    for (var i = 0; i < state.clients.length; i += 1) {
      var client = state.clients[i];
      if (!DocChase.isComplete(client) && client.stage !== "filed") return client.id;
    }
    return state.clients.length ? state.clients[0].id : "";
  }

  function route() {
    var raw = String(location.hash || "").replace(/^#\/?/, "");
    var parts = raw.split("/").filter(Boolean);
    var name = parts[0] || "dashboard";
    var known = { dashboard: 1, clients: 1, duesoon: 1, pipeline: 1, reminders: 1, portal: 1, settings: 1 };
    if (!known[name]) name = "dashboard";
    return { name: name, id: parts[1] || "" };
  }

  function log(client, text) {
    client.activity.push({
      id: "log-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(),
      text: text
    });
  }

  function toast(message) {
    var el = document.getElementById("toast");
    el.textContent = message;
    el.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.classList.remove("show"); }, 2800);
  }

  function preparers() {
    var seen = {};
    var list = [];
    function add(name) {
      if (!name || seen[name]) return;
      seen[name] = true;
      list.push(name);
    }
    (state.settings.preparers || []).forEach(add);
    state.clients.forEach(function (client) { add(client.preparer); });
    return list;
  }

  function nextOpenDue() {
    var rows = DocChase.dueSoonRows(state.clients, new Date(), state.settings);
    return rows.length ? rows[0] : null;
  }

  function dueLabel(client) {
    var due = DocChase.clientDueDate(client, state.settings);
    var date = DocChase.parseISODate(due);
    if (isNaN(date.getTime())) return "Due date not set";
    var days = DocChase.daysUntil(due, new Date());
    var when = DocChase.formatLong(date);
    if (days == null) return when;
    if (days > 1) return when + " · " + days + " days left";
    if (days === 1) return when + " · 1 day left";
    if (days === 0) return when + " · due today";
    return when + " · " + Math.abs(days) + " days past due";
  }

  function metrics(today) {
    var now = today || new Date();
    var complete = 0;
    var outstanding = 0;
    var reminders = 0;
    state.clients.forEach(function (client) {
      if (DocChase.isComplete(client)) complete += 1;
      outstanding += DocChase.outstandingItems(client).length;
      reminders += DocChase.planReminders(client, state.settings.cadence, now).length;
    });
    return {
      complete: complete,
      total: state.clients.length,
      outstanding: outstanding,
      reminders: reminders,
      days: DocChase.daysUntil(state.settings.taxDeadline, now)
    };
  }

  function nextReminderLabel(client) {
    if (DocChase.isComplete(client) || client.stage === "filed") return "Stopped";
    var plan = DocChase.planReminders(client, state.settings.cadence, new Date());
    if (!plan.length) {
      if (!state.settings.cadence.email && !state.settings.cadence.text) return "Channels off";
      if ((client.sentReminders || []).length >= Number(state.settings.cadence.maxReminders)) return "Cap reached";
      return "None";
    }
    var pretty = DocChase.formatLong(DocChase.parseISODate(plan[0].date));
    return plan[0].status === "due" ? "Due " + pretty : pretty;
  }

  function filteredClients() {
    var q = ui.q.trim().toLowerCase();
    var rows = state.clients.filter(function (client) {
      if (ui.stage !== "all" && client.stage !== ui.stage) return false;
      if (ui.preparer !== "all" && client.preparer !== ui.preparer) return false;
      if (ui.openOnly && DocChase.outstandingItems(client).length === 0) return false;
      if (!q) return true;
      var hay = [
        client.name, client.entityName, client.filing, client.email,
        client.preparer, client.phone, client.profile
      ].join(" ").toLowerCase();
      client.checklist.forEach(function (item) {
        hay += " " + item.label + " " + (item.payer || "") + " " + (item.file || "");
      });
      return hay.indexOf(q) !== -1;
    });
    if (ui.sort === "due") {
      rows.sort(function (a, b) {
        var dueA = DocChase.clientDueDate(a, state.settings);
        var dueB = DocChase.clientDueDate(b, state.settings);
        if (dueA !== dueB) return dueA < dueB ? -1 : 1;
        return DocChase.completionPct(a) - DocChase.completionPct(b);
      });
    }
    return rows;
  }

  function itemStatus(item) {
    if (item.status === "received") return { key: "received", label: "Received" };
    if (item.wrongYear) return { key: "wrong", label: "Wrong year" };
    return { key: "missing", label: "Missing" };
  }

  function pctLabel(value) {
    if (value == null || isNaN(Number(value))) return "";
    return Math.round(Number(value) * 100) + "%";
  }

  function sampleName(item, year) {
    var payer = String(item.payer || item.label).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
    var tags = {
      w2: "W-2", nec: "1099-NEC", int: "1099-INT", div: "1099-DIV", b: "1099-B",
      r: "1099-R", k1099: "1099-K", ssa: "SSA-1099", k1: "K-1", e1098: "1098-E",
      m1098: "1098", property: "Property_Tax", charity: "Charitable", care: "Childcare",
      pnl: "Profit_and_Loss", bank: "Bank_Statements", mileage: "Mileage_Log",
      expenses: "Expense_Summary", rent: "Rental_Income", rentexp: "Rental_Expenses",
      balance: "Balance_Sheet", contrib: "Contribution_Records"
    };
    return payer + "_" + (tags[item.docType] || "Document") + "_" + year + ".pdf";
  }

  function suggestions(client) {
    var open = DocChase.outstandingItems(client);
    var names = [];
    open.slice(0, 2).forEach(function (item) {
      names.push(sampleName(item, client.taxYear));
    });
    if (open[0]) names.push(sampleName(open[0], client.taxYear - 1));
    return names;
  }

  function stageOptions(selected) {
    return DocChase.STAGES.map(function (stage) {
      var sel = stage.id === selected ? " selected" : "";
      return "<option value=\"" + esc(stage.id) + "\"" + sel + ">" + esc(stage.label) + "</option>";
    }).join("");
  }

  function pill(stageId) {
    return "<span class=\"pill stage-" + esc(stageId) + "\">" + esc(DocChase.stageLabel(stageId)) + "</span>";
  }

  function refreshChrome() {
    var firm = state.settings.firmName || "Your firm";
    document.getElementById("firm-chip").textContent = firm;
    document.getElementById("side-firm").textContent = firm;
    var next = nextOpenDue();
    var days = next ? next.daysLeft : DocChase.daysUntil(state.settings.taxDeadline, new Date());
    var chip = document.getElementById("deadline-chip");
    if (days == null) chip.textContent = "No deadline set";
    else if (days > 1) chip.textContent = days + " days to next due date";
    else if (days === 1) chip.textContent = "1 day to next due date";
    else if (days === 0) chip.textContent = "A return is due today";
    else chip.textContent = Math.abs(days) + " days past a due date";
    document.getElementById("storage-note").hidden = persistent;
    var banner = document.getElementById("sample-banner");
    if (banner) banner.hidden = state.settings.mode === "firm";
    var current = route();
    var navKey = current.name === "clients" ? "clients" : current.name;
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      var on = link.getAttribute("data-nav") === navKey;
      link.classList.toggle("active", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function pageTitle(current) {
    if (current.name === "clients" && current.id) {
      var client = findClient(current.id);
      if (client) return client.name;
    }
    var titles = {
      dashboard: "Dashboard",
      clients: "Clients",
      duesoon: "Due soon",
      pipeline: "Pipeline",
      reminders: "Reminders",
      portal: "Upload portal",
      settings: "Settings"
    };
    return titles[current.name] || "DocChase";
  }

  function render() {
    var current = route();
    if (current.name === "portal" && current.id && findClient(current.id)) ui.portalId = current.id;
    if (current.name === "reminders" && current.id && findClient(current.id)) ui.reminderId = current.id;
    if (!findClient(ui.portalId)) ui.portalId = firstOpenId();
    if (!findClient(ui.reminderId)) ui.reminderId = firstOpenId();

    var title = pageTitle(current);
    document.title = title + " · DocChase";
    var heading = document.getElementById("title");
    heading.textContent = title;
    refreshChrome();

    var html = "";
    if (current.name === "dashboard") html = dashboardHtml();
    else if (current.name === "clients") html = current.id ? detailHtml(current.id) : clientsHtml();
    else if (current.name === "duesoon") html = dueSoonHtml();
    else if (current.name === "pipeline") html = pipelineHtml();
    else if (current.name === "reminders") html = remindersHtml();
    else if (current.name === "portal") html = portalHtml();
    else html = settingsHtml();
    document.getElementById("view").innerHTML = html;
    if (focusTitle) {
      heading.focus();
      focusTitle = false;
    }
  }

  function dashboardHtml() {
    var stats = metrics(new Date());
    var next = nextOpenDue();
    var daysValue = next && next.daysLeft != null ? String(Math.abs(next.daysLeft)) : (stats.days == null ? "—" : String(Math.abs(stats.days)));
    var daysLabel = next && next.daysLeft != null && next.daysLeft < 0 ? "Days past due" : "Days to next due date";
    var daysHint = !next
      ? "No open checklists. Individual 1040 returns for 2026 are due April 15, 2027."
      : next.client.name + " · " + DocChase.formatLong(DocChase.parseISODate(next.dueDate));

    var dueSoon = DocChase.dueSoonRows(state.clients, new Date(), state.settings).slice(0, 6);

    var upcoming = [];
    state.clients.forEach(function (client) {
      var plan = DocChase.planReminders(client, state.settings.cadence, new Date());
      if (plan[0]) upcoming.push({ client: client, slot: plan[0] });
    });
    upcoming.sort(function (a, b) { return a.slot.date < b.slot.date ? -1 : a.slot.date > b.slot.date ? 1 : 0; });
    upcoming = upcoming.slice(0, 6);

    var counts = {};
    DocChase.STAGES.forEach(function (stage) { counts[stage.id] = 0; });
    state.clients.forEach(function (client) {
      if (counts[client.stage] == null) counts[client.stage] = 0;
      counts[client.stage] += 1;
    });

    var attentionHtml = !state.clients.length
      ? "<li class=\"empty\">No clients yet. Add a client or import a CSV from Clients, or set up your firm.</li>"
      : dueSoon.length ? dueSoon.map(function (row) {
      var client = row.client;
      var wrong = DocChase.outstandingItems(client).filter(function (item) { return item.wrongYear; }).length;
      return "<li><a href=\"#/clients/" + esc(client.id) + "\"><strong>" + esc(client.name) + "</strong><span>" +
        esc(DocChase.clientMeta(client)) + " · " + esc(dueLabel(client)) + "</span></a><div class=\"row-end\">" +
        (wrong ? "<span class=\"pill status-wrong\">Wrong year</span>" : "") +
        "<span class=\"quiet\">" + row.receivedPct + "% in · " + row.open + " open</span></div></li>";
    }).join("") : "<li class=\"empty\">Every checklist is complete.</li>";

    var upcomingHtml = !state.clients.length
      ? "<li class=\"empty\">No reminders yet. They start once a client has a missing document.</li>"
      : upcoming.length ? upcoming.map(function (row) {
      var when = DocChase.formatLong(DocChase.parseISODate(row.slot.date));
      var tag = row.slot.status === "due" ? "Due" : "Scheduled";
      return "<li><a href=\"#/reminders/" + esc(row.client.id) + "\"><strong>" + esc(row.client.name) + "</strong><span>" +
        esc(tag) + " · " + esc(when) + "</span></a><span class=\"quiet\">" +
        DocChase.outstandingItems(row.client).length + " missing</span></li>";
    }).join("") : "<li class=\"empty\">No reminders are queued. Complete checklists and filed returns are skipped.</li>";

    var legend = DocChase.STAGES.map(function (stage) {
      var width = state.clients.length ? (counts[stage.id] / state.clients.length * 100) : 0;
      return "<a class=\"seg stage-" + esc(stage.id) + "\" style=\"width:" + width + "%\" href=\"#/pipeline\" title=\"" +
        esc(stage.label) + ": " + counts[stage.id] + "\"><span class=\"sr-only\">" + esc(stage.label) + " " +
        counts[stage.id] + "</span></a>";
    }).join("");

    var legendLabels = DocChase.STAGES.map(function (stage) {
      return "<li><i class=\"dot stage-" + esc(stage.id) + "\"></i>" + esc(stage.label) +
        "<strong>" + counts[stage.id] + "</strong></li>";
    }).join("");

    return "" +
      "<section class=\"kpi-grid\">" +
        kpi("Clients complete", stats.complete, "complete", stats.total ? stats.complete + " of " + stats.total + " checklists fully received" : "No clients in this browser yet") +
        kpi("Docs outstanding", stats.outstanding, "outstanding", "Open lines, including wrong-year flags") +
        kpi("Reminders scheduled", stats.reminders, "reminders", "Due or upcoming under the cadence. Copy or email one when you are ready.") +
        kpi(daysLabel, daysValue, "days", daysHint) +
      "</section>" +
      "<section class=\"split\">" +
        "<article class=\"panel\"><header class=\"panel-head\"><h2>Due soon</h2><a href=\"#/duesoon\">Who to chase first</a></header><ul class=\"stack\">" + attentionHtml + "</ul></article>" +
        "<article class=\"panel\"><header class=\"panel-head\"><h2>Next reminders</h2><a href=\"#/reminders\">Cadence</a></header><ul class=\"stack\">" + upcomingHtml + "</ul></article>" +
      "</section>" +
      "<section class=\"panel\"><header class=\"panel-head\"><h2>Pipeline</h2><a href=\"#/pipeline\">Open the board</a></header>" +
        "<div class=\"stage-bar\" aria-hidden=\"true\">" + legend + "</div>" +
        "<ul class=\"legend\">" + legendLabels + "</ul></section>";
  }

  function kpi(label, value, key, hint) {
    return "<article class=\"kpi\"><p class=\"kpi-label\">" + esc(label) + "</p><p class=\"kpi-value\" data-kpi=\"" +
      esc(key) + "\">" + esc(value) + "</p><p class=\"kpi-hint\">" + esc(hint) + "</p></article>";
  }

  function clientsHtml() {
    var rows = filteredClients();
    var stageFilter = "<option value=\"all\">All stages</option>" + DocChase.STAGES.map(function (stage) {
      return "<option value=\"" + esc(stage.id) + "\"" + (ui.stage === stage.id ? " selected" : "") + ">" + esc(stage.label) + "</option>";
    }).join("");
    var prepFilter = "<option value=\"all\">All preparers</option>" + preparers().map(function (name) {
      return "<option value=\"" + esc(name) + "\"" + (ui.preparer === name ? " selected" : "") + ">" + esc(name) + "</option>";
    }).join("");
    var sortFilter = "<option value=\"name\"" + (ui.sort === "name" ? " selected" : "") + ">Name</option>" +
      "<option value=\"due\"" + (ui.sort === "due" ? " selected" : "") + ">Due soon</option>";
    var toolbar = "" +
      "<div class=\"toolbar\">" +
        "<label class=\"search\"><span class=\"sr-only\">Search clients</span>" +
          "<input id=\"client-search\" type=\"search\" placeholder=\"Search clients, entities, or documents\" value=\"" + esc(ui.q) + "\" autocomplete=\"off\">" +
        "</label>" +
        "<label>Stage<span class=\"sr-only\"> filter</span><select id=\"filter-stage\">" + stageFilter + "</select></label>" +
        "<label>Preparer<span class=\"sr-only\"> filter</span><select id=\"filter-preparer\">" + prepFilter + "</select></label>" +
        "<label>Sort<span class=\"sr-only\"> clients</span><select id=\"filter-sort\">" + sortFilter + "</select></label>" +
        "<label class=\"checkline\"><input id=\"filter-open\" type=\"checkbox\"" + (ui.openOnly ? " checked" : "") + "> Outstanding only</label>" +
        "<div class=\"toolbar-actions\">" +
          "<button type=\"button\" class=\"btn btn-primary\" data-action=\"client-add-open\">Add client</button>" +
          "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"import-open\">Import CSV</button>" +
          "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"export-csv\">Export CSV</button>" +
        "</div>" +
        "<p class=\"count\" id=\"client-count\">" + rows.length + " shown</p>" +
      "</div>";
    if (!state.clients.length) {
      return toolbar +
        "<section class=\"panel empty-block\">" +
          "<h2>No clients yet</h2>" +
          "<p>Add one client, import a roster, or restore the sample firm and look through a full season.</p>" +
          "<div class=\"form-row\">" +
            "<button type=\"button\" class=\"btn btn-primary\" data-action=\"client-add-open\">Add client</button>" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"import-open\">Import CSV</button>" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"reset-open\">Reset demo data</button>" +
          "</div>" +
        "</section>";
    }
    return toolbar +
      "<div class=\"table-wrap\"><table class=\"clients\"><thead><tr>" +
        "<th>Client</th><th>Preparer</th><th>Due date</th><th>Stage</th><th>Documents</th><th>Next reminder</th>" +
      "</tr></thead><tbody id=\"client-rows\">" + clientRowsHtml(rows) + "</tbody></table></div>";
  }

  function clientRowsHtml(rows) {
    if (!rows.length) {
      return "<tr><td colspan=\"6\" class=\"empty\">No clients match that filter.</td></tr>";
    }
    return rows.map(function (client) {
      var got = DocChase.receivedCount(client);
      var total = client.checklist.length;
      var width = total ? Math.round(got / total * 100) : 0;
      var wrong = client.checklist.some(function (item) { return item.wrongYear && item.status !== "received"; });
      return "<tr data-href=\"#/clients/" + esc(client.id) + "\">" +
        "<td><a class=\"client-link\" href=\"#/clients/" + esc(client.id) + "\">" + esc(client.name) + "</a>" +
          "<span class=\"sub\">" + esc(DocChase.clientMeta(client)) + "</span></td>" +
        "<td data-label=\"Preparer\">" + esc(client.preparer) + "</td>" +
        "<td data-label=\"Due date\">" + esc(dueLabel(client)) + "</td>" +
        "<td data-label=\"Stage\">" + pill(client.stage) + (wrong ? " <span class=\"pill status-wrong\">Wrong year</span>" : "") + "</td>" +
        "<td data-label=\"Documents\"><span class=\"doc-count\">" + got + " / " + total + " · " + width + "%</span><span class=\"mini-bar\" aria-hidden=\"true\"><i style=\"width:" + width + "%\"></i></span></td>" +
        "<td data-label=\"Next reminder\">" + esc(nextReminderLabel(client)) + "</td></tr>";
    }).join("");
  }

  function dueSoonHtml() {
    var rows = DocChase.dueSoonRows(state.clients, new Date(), state.settings);
    if (!state.clients.length) {
      return "<section class=\"panel empty-block\"><h2>No clients yet</h2><p>Add a client or import a CSV, then come back to see who is due first.</p><a class=\"btn btn-primary\" href=\"#/clients\">Go to clients</a></section>";
    }
    if (!rows.length) {
      return "<section class=\"panel empty-block\"><h2>Nothing to chase</h2><p>Every open checklist is complete, or the remaining returns are already filed.</p><a class=\"btn btn-primary\" href=\"#/clients\">All clients</a></section>";
    }
    var body = rows.map(function (row) {
      var client = row.client;
      var daysText = row.daysLeft == null ? "—"
        : row.daysLeft > 1 ? row.daysLeft + " days left"
        : row.daysLeft === 1 ? "1 day left"
        : row.daysLeft === 0 ? "Due today"
        : Math.abs(row.daysLeft) + " days past due";
      var urgency = row.daysLeft != null && row.daysLeft <= 21 ? " due-hot" : "";
      return "<tr data-href=\"#/clients/" + esc(client.id) + "\">" +
        "<td><a class=\"client-link\" href=\"#/clients/" + esc(client.id) + "\">" + esc(client.name) + "</a>" +
          "<span class=\"sub\">" + esc(DocChase.clientMeta(client)) + "</span></td>" +
        "<td data-label=\"Due date\">" + esc(DocChase.formatLong(DocChase.parseISODate(row.dueDate))) + "</td>" +
        "<td data-label=\"Days left\"><span class=\"due-days" + urgency + "\">" + esc(daysText) + "</span></td>" +
        "<td data-label=\"Received\">" + row.received + " / " + row.total + " · " + row.receivedPct + "%</td>" +
        "<td data-label=\"Preparer\">" + esc(client.preparer) + "</td></tr>";
    }).join("");
    return "<p class=\"board-help\">Open checklists, soonest federal due date first. When two returns share a date, the lower received percentage comes first. Dates are the original 2026 calendar-year due dates, moved only when the IRS weekend or holiday rule applies.</p>" +
      "<div class=\"table-wrap\"><table class=\"clients\"><thead><tr>" +
        "<th>Client</th><th>Due date</th><th>Days left</th><th>Documents received</th><th>Preparer</th>" +
      "</tr></thead><tbody>" + body + "</tbody></table></div>";
  }

  function detailHtml(id) {
    var client = findClient(id);
    if (!client) {
      return "<div class=\"panel empty-block\"><h2>Client not found</h2><p>That checklist is not in this browser.</p><a class=\"btn btn-primary\" href=\"#/clients\">Back to clients</a></div>";
    }
    var got = DocChase.receivedCount(client);
    var total = client.checklist.length;
    var open = DocChase.outstandingItems(client).length;
    var width = total ? Math.round(got / total * 100) : 0;
    var checks = client.checklist.map(function (item) {
      var status = itemStatus(item);
      var file = "";
      if (item.status === "received" && item.file) {
        file = "<p class=\"file\">" + esc(item.file) + (item.confidence != null ? " · " + pctLabel(item.confidence) + " match" : "") +
          (item.detectedYear ? " · year " + esc(item.detectedYear) : " · year not in the file name") + "</p>" +
          "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-action=\"remove-file\" data-client=\"" + esc(client.id) + "\" data-item=\"" + esc(item.id) + "\">Remove file</button>";
      } else if (item.status === "received") {
        file = "<p class=\"file quiet\">Marked received by the firm</p>" +
          "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-action=\"mark-outstanding\" data-client=\"" + esc(client.id) + "\" data-item=\"" + esc(item.id) + "\">Mark outstanding</button>";
      } else if (item.wrongYear) {
        file = "<p class=\"file warn-text\">" + esc(item.wrongYear.file) + " · detected " + esc(item.wrongYear.detectedYear) +
          " · " + pctLabel(item.wrongYear.confidence) + ". Does not satisfy " + esc(client.taxYear) + ".</p>" +
          "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-action=\"clear-flag\" data-client=\"" + esc(client.id) + "\" data-item=\"" + esc(item.id) + "\">Clear wrong-year flag</button>";
      } else {
        file = "<p class=\"file quiet\">Not received</p>" +
          "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-action=\"mark-received\" data-client=\"" + esc(client.id) + "\" data-item=\"" + esc(item.id) + "\">Mark received</button>";
      }
      return "<li class=\"check-row\"><div><span class=\"pill status-" + status.key + "\">" + status.label + "</span></div>" +
        "<div><strong>" + esc(item.label) + "</strong><span class=\"sub\">" + esc(item.payer || "No payer") + "</span></div>" +
        "<div class=\"check-actions\">" + file +
          "<button type=\"button\" class=\"btn btn-ghost btn-small\" data-action=\"item-remove-open\" data-client=\"" + esc(client.id) + "\" data-item=\"" + esc(item.id) + "\">Remove item</button>" +
        "</div></li>";
    }).join("");
    if (!checks) {
      checks = "<li class=\"empty\">No documents on this checklist yet. Add an item the firm still needs.</li>";
    }

    var sent = (client.sentReminders || []).map(function (entry) {
      return "<li><span class=\"dot sent\"></span><div><strong>" + esc(entry.channel === "text" ? "Text reminder sent" : "Email reminder sent") + "</strong><span>" +
        esc(DocChase.formatWhen(entry.at)) + "</span></div></li>";
    }).join("");
    var planned = DocChase.planReminders(client, state.settings.cadence, new Date()).map(function (slot) {
      var label = slot.status === "due" ? "Due now" : "Scheduled";
      return "<li><span class=\"dot due\"></span><div><strong>" + label + "</strong><span>" +
        esc(DocChase.formatLong(DocChase.parseISODate(slot.date))) + " · missing items only</span></div></li>";
    }).join("");
    var stopped = "";
    if (DocChase.isComplete(client) || client.stage === "filed") {
      stopped = "<li><span class=\"dot stop\"></span><div><strong>Reminders stopped</strong><span>" +
        (client.stage === "filed" ? "The return is filed." : "Every expected document is in.") + "</span></div></li>";
    } else if (!planned && (client.sentReminders || []).length >= Number(state.settings.cadence.maxReminders)) {
      stopped = "<li><span class=\"dot due\"></span><div><strong>Cap reached</strong><span>Raise the maximum on the Reminders page if this client should still be chased.</span></div></li>";
    }

    var activity = client.activity.slice().reverse().map(function (entry) {
      return "<li><time datetime=\"" + esc(entry.at) + "\">" + esc(DocChase.formatWhen(entry.at)) + "</time><p>" + esc(entry.text) + "</p></li>";
    }).join("");

    return "" +
      "<p class=\"back\"><a href=\"#/clients\">All clients</a></p>" +
      "<header class=\"detail-head\">" +
        "<div><p class=\"kicker\">" + esc(client.taxYear) + " checklist</p><p class=\"lede\">" + esc(DocChase.clientMeta(client)) + "</p>" +
          "<p class=\"contact\">" + esc(client.phone ? client.email + " · " + client.phone : client.email) + "</p>" +
          "<p class=\"contact\">" + esc(dueLabel(client)) + "</p>" +
          "<div class=\"form-row detail-actions\">" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"client-edit-open\" data-client=\"" + esc(client.id) + "\">Edit client</button>" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"client-delete-open\" data-client=\"" + esc(client.id) + "\">Delete client</button>" +
          "</div></div>" +
        "<label class=\"stage-label\">Stage<select data-action=\"move-stage\" data-client=\"" + esc(client.id) + "\" aria-label=\"Move " + esc(client.name) + "\">" +
          stageOptions(client.stage) + "</select></label>" +
      "</header>" +
      "<section class=\"panel progress-panel\">" +
        "<div class=\"progress-copy\"><strong>" + got + " of " + total + " received</strong><span>" + open + " still open · " + esc(client.preparer) + "</span></div>" +
        "<div class=\"bar\" aria-hidden=\"true\"><i style=\"width:" + width + "%\"></i></div>" +
        "<p class=\"profile\">" + esc(client.profile) + "</p>" +
      "</section>" +
      handoffPanelHtml(client) +
      "<div class=\"detail-grid\">" +
        "<section class=\"panel\"><header class=\"panel-head\"><h2>Checklist</h2>" +
          "<a href=\"#/portal/" + esc(client.id) + "\">Open upload link</a></header>" +
          "<p class=\"link-note\">Staff simulation: <code>#/portal/" + esc(client.id) + "</code>. The client-facing page is a snapshot link, not a live portal.</p>" +
          "<div class=\"form-row checklist-tools\">" +
            "<button type=\"button\" class=\"btn btn-primary\" data-action=\"copy-client-link\" data-client=\"" + esc(client.id) + "\">Copy client link</button>" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"preview-client-view\" data-client=\"" + esc(client.id) + "\">Preview client view</button>" +
            "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"item-add-open\" data-client=\"" + esc(client.id) + "\">Add document</button>" +
          "</div>" +
          "<ul class=\"checks\">" + checks + "</ul></section>" +
        "<div class=\"stack-col\">" +
          "<section class=\"panel\"><header class=\"panel-head\"><h2>Reminder timeline</h2><a href=\"#/reminders/" + esc(client.id) + "\">Preview</a></header>" +
            "<ol class=\"timeline\">" + sent + planned + stopped + "</ol></section>" +
          "<section class=\"panel\"><header class=\"panel-head\"><h2>Activity</h2></header><ol class=\"activity\">" + activity + "</ol></section>" +
        "</div>" +
      "</div>" +
      printSheetHtml(client);
  }

  function includeLinkChecked() {
    return state.settings.includeClientLink !== false;
  }

  function includeLinkToggleHtml(id) {
    return "<label class=\"checkline include-link\"><input id=\"" + esc(id) + "\" type=\"checkbox\" data-action=\"toggle-client-link\"" +
      (includeLinkChecked() ? " checked" : "") + "> Include the client checklist link in the reminder</label>";
  }

  function clientViewHref(client) {
    var payload = DocChase.clientSnapshot(client, state.settings);
    var base = new URL("../client/", location.href).href;
    return DocChase.clientViewUrl(base, payload);
  }

  function currentHandoff(client) {
    return DocChase.handoffMessage(client, state.settings.firmName, {
      includeLink: includeLinkChecked(),
      checklistUrl: clientViewHref(client),
      dueDate: DocChase.clientDueDate(client, state.settings)
    });
  }

  function handoffPanelHtml(client) {
    var ready = currentHandoff(client).ready;
    var note = ready
      ? "The note names only documents that are still missing. Copy it, open it in your email, or print the checklist. DocChase does not send it."
      : "Every expected document is in, so there is no reminder to send. You can still print a checklist that says nothing is outstanding.";
    return "<section class=\"panel handoff-panel\">" +
      "<header class=\"panel-head\"><h2>Send what is still missing</h2></header>" +
      "<p class=\"quiet\">" + note + "</p>" +
      includeLinkToggleHtml("include-client-link-detail") +
      "<div class=\"handoff\">" +
        "<button type=\"button\" class=\"btn btn-primary\" data-action=\"copy-reminder\" data-client=\"" + esc(client.id) + "\">Copy reminder</button>" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"mailto-reminder\" data-client=\"" + esc(client.id) + "\">Open in Email</button>" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"print-checklist\" data-client=\"" + esc(client.id) + "\">Print / Save PDF</button>" +
      "</div></section>";
  }

  function printSheetHtml(client) {
    var lines = DocChase.missingLines(client);
    var list = lines.length
      ? "<ol>" + lines.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") + "</ol>"
      : "<p>Nothing is missing. Every expected document for this " + esc(client.taxYear) + " checklist is in.</p>";
    var deadline = DocChase.parseISODate(DocChase.clientDueDate(client, state.settings));
    var deadlineText = isNaN(deadline.getTime()) ? "Due date not set" : DocChase.formatLong(deadline);
    return "<article class=\"print-sheet\">" +
      "<p class=\"print-kicker\">Missing-document checklist</p>" +
      "<h1>" + esc(state.settings.firmName || "Your firm") + "</h1>" +
      "<h2>" + esc(client.name) + "</h2>" +
      "<p class=\"print-meta\">Tax year " + esc(client.taxYear) + " · Federal due date " + esc(deadlineText) + "</p>" +
      "<p class=\"print-meta\">" + esc(DocChase.clientMeta(client)) + " · " + esc(client.preparer || "Unassigned") + "</p>" +
      "<p class=\"print-meta\">" + esc(client.email || "No email on file") + "</p>" +
      "<h2>Still missing</h2>" +
      list +
      "<p class=\"print-foot\">Received documents are left off this page. Printed from DocChase in this browser. Nothing was sent to a server.</p>" +
    "</article>";
  }

  function pipelineHtml() {
    var columns = DocChase.STAGES.map(function (stage) {
      var cards = state.clients.filter(function (client) { return client.stage === stage.id; }).map(function (client) {
        var got = DocChase.receivedCount(client);
        var total = client.checklist.length;
        var open = total - got;
        var wrong = client.checklist.some(function (item) { return item.wrongYear && item.status !== "received"; });
        var width = total ? Math.round(got / total * 100) : 0;
        return "<article class=\"card\">" +
          "<div class=\"card-top\">" +
            "<span class=\"drag-handle\" draggable=\"true\" data-drag-id=\"" + esc(client.id) + "\" title=\"Drag to a column\" aria-hidden=\"true\">" +
              "<svg width=\"14\" height=\"18\" viewBox=\"0 0 14 18\"><circle cx=\"4\" cy=\"4\" r=\"1.2\"/><circle cx=\"10\" cy=\"4\" r=\"1.2\"/><circle cx=\"4\" cy=\"9\" r=\"1.2\"/><circle cx=\"10\" cy=\"9\" r=\"1.2\"/><circle cx=\"4\" cy=\"14\" r=\"1.2\"/><circle cx=\"10\" cy=\"14\" r=\"1.2\"/></svg></span>" +
            "<a href=\"#/clients/" + esc(client.id) + "\">" + esc(client.name) + "</a></div>" +
          "<p class=\"sub\">" + esc(DocChase.clientMeta(client)) + "</p>" +
          "<p class=\"doc-line\">" + got + " / " + total + " documents" + (open ? " · " + open + " open" : "") + "</p>" +
          "<p class=\"sub\">" + esc(dueLabel(client)) + "</p>" +
          "<span class=\"mini-bar\" aria-hidden=\"true\"><i style=\"width:" + width + "%\"></i></span>" +
          (wrong ? "<p class=\"pill status-wrong\">Wrong-year file</p>" : "") +
          "<p class=\"sub\">" + esc(client.preparer) + "</p>" +
          "<label class=\"move\">Move <span class=\"sr-only\">" + esc(client.name) + "</span>" +
            "<select data-action=\"move-stage\" data-client=\"" + esc(client.id) + "\" aria-label=\"Move " + esc(client.name) + "\">" +
            stageOptions(client.stage) + "</select></label></article>";
      }).join("");
      var count = state.clients.filter(function (client) { return client.stage === stage.id; }).length;
      return "<section class=\"column\" data-drop=\"" + esc(stage.id) + "\">" +
        "<header><h2>" + esc(stage.label) + "</h2><span>" + count + "</span></header>" +
        "<div class=\"column-body\">" + (cards || "<p class=\"drop-hint\">Drop a client here</p>") + "</div></section>";
    }).join("");
    return "<p class=\"board-help\">Drag a card by its handle, or choose a stage under Move. Seven stages, from the request through filing.</p>" +
      "<div class=\"board\">" + columns + "</div>";
  }

  function channelPhrase() {
    var cadence = state.settings.cadence;
    if (cadence.email && cadence.text) return "email and text";
    if (cadence.email) return "email";
    if (cadence.text) return "text";
    return "no channel";
  }

  function remindersHtml() {
    var cadence = state.settings.cadence;
    var options = state.clients.map(function (client) {
      var mark = DocChase.isComplete(client) || client.stage === "filed" ? " · complete" : "";
      return "<option value=\"" + esc(client.id) + "\"" + (client.id === ui.reminderId ? " selected" : "") + ">" +
        esc(client.name) + esc(mark) + "</option>";
    }).join("");
    var rows = [];
    state.clients.forEach(function (client) {
      DocChase.planReminders(client, cadence, new Date()).forEach(function (slot) {
        rows.push({ client: client, slot: slot });
      });
    });
    rows.sort(function (a, b) { return a.slot.date < b.slot.date ? -1 : a.slot.date > b.slot.date ? 1 : 0; });
    var schedule = rows.length ? rows.map(function (row) {
      return "<li><a href=\"#/clients/" + esc(row.client.id) + "\">" + esc(row.client.name) + "</a><span>" +
        esc(row.slot.status === "due" ? "Due" : "Scheduled") + " " +
        esc(DocChase.formatLong(DocChase.parseISODate(row.slot.date))) + "</span><span class=\"quiet\">" +
        DocChase.missingLines(row.client).length + " items</span></li>";
    }).join("") : "<li class=\"empty\">Nothing is queued. Turn a channel on, raise the cap, or leave a checklist incomplete.</li>";

    return "" +
      "<div class=\"callout\"><strong>You send it.</strong> DocChase does not email or text from this page. Copy the note or open it in your email program. It lists only what is still missing, and the queue stops once the checklist is complete.</div>" +
      "<div class=\"reminder-layout\">" +
        "<form id=\"cadence-form\" class=\"panel cadence\" action=\"#\" method=\"post\">" +
          "<h2>Cadence</h2>" +
          "<p class=\"quiet\">Edits apply to every open checklist in this browser. Past reminders stay in the timeline.</p>" +
          "<label>Days after the request before the first reminder<input id=\"cadence-first\" type=\"number\" min=\"0\" max=\"60\" value=\"" + esc(cadence.daysUntilFirst) + "\"></label>" +
          "<label>Days between follow-ups<input id=\"cadence-interval\" type=\"number\" min=\"1\" max=\"60\" value=\"" + esc(cadence.intervalDays) + "\"></label>" +
          "<label>Maximum reminders per checklist<input id=\"cadence-max\" type=\"number\" min=\"1\" max=\"15\" value=\"" + esc(cadence.maxReminders) + "\"></label>" +
          "<fieldset><legend>Channels</legend>" +
            "<label class=\"checkline\"><input id=\"cadence-email\" type=\"checkbox\"" + (cadence.email ? " checked" : "") + "> Email</label>" +
            "<label class=\"checkline\"><input id=\"cadence-text\" type=\"checkbox\"" + (cadence.text ? " checked" : "") + "> Text message</label>" +
          "</fieldset>" +
          includeLinkToggleHtml("include-client-link-cadence") +
          "<p class=\"quiet\">The client link is a snapshot of one checklist. It does not upload files, and DocChase still does not send the reminder.</p>" +
          "<p class=\"form-error\" id=\"cadence-error\" role=\"alert\"></p>" +
          "<p class=\"quiet\" id=\"cadence-saved\">Saved in this browser as you edit.</p>" +
        "</form>" +
        "<div class=\"panel\">" +
          "<header class=\"panel-head\"><h2>Preview</h2><span class=\"quiet\" id=\"reminder-count\">" + rows.length + " queued</span></header>" +
          "<label class=\"picker\">Client<select id=\"reminder-client\">" + options + "</select></label>" +
          "<div id=\"reminder-preview\">" + previewHtml(findClient(ui.reminderId)) + "</div>" +
        "</div>" +
      "</div>" +
      "<section class=\"panel\"><header class=\"panel-head\"><h2>Queue</h2><span class=\"quiet\">Would go by " + esc(channelPhrase()) + " if this were live</span></header>" +
        "<ul class=\"stack\" id=\"reminder-schedule\">" + schedule + "</ul></section>";
  }

  function previewHtml(client) {
    if (!client) {
      return state.clients.length
        ? "<p class=\"empty\">Choose a client.</p>"
        : "<p class=\"empty\">Import a client before previewing a reminder.</p>";
    }
    var content = DocChase.reminderContent(client, state.settings.firmName);
    var handoff = currentHandoff(client);
    var channelsOff = !state.settings.cadence.email && !state.settings.cadence.text;
    if (content.suppressed || !handoff.ready) {
      return "<div class=\"suppressed\"><h3>Nothing to send</h3><p>Every expected document for this checklist is in, or the return is filed, so outreach stops.</p></div>";
    }
    var missing = handoff.lines.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("");
    var channelNote = channelsOff
      ? "<p class=\"quiet\">Both cadence channels are off, so nothing is queued. You can still copy the note or open it in your email.</p>"
      : "";
    var emailBlock = "<article class=\"sheet\"><p class=\"sheet-kicker\">Email · not sent from DocChase</p>" +
      "<p class=\"meta-line\"><span>From</span> " + esc(state.settings.firmName) + "</p>" +
      "<p class=\"meta-line\"><span>To</span> " + esc(client.email) + "</p>" +
      "<p class=\"meta-line\"><span>Subject</span> " + esc(handoff.subject) + "</p>" +
      "<pre class=\"letter\">" + esc(handoff.body) + "</pre></article>";
    var textBlock = state.settings.cadence.text ? "" +
      "<article class=\"phone\"><p class=\"sheet-kicker\">Text preview · not sent</p><div class=\"bubble\">" +
      esc(content.text) + "</div></article>" : "";
    return channelNote +
      "<p class=\"quiet\">Missing items in this preview (" + handoff.lines.length + "). Received documents are left out.</p>" +
      "<ul class=\"missing-list\">" + missing + "</ul>" +
      "<div class=\"preview-grid\">" + emailBlock + textBlock + "</div>" +
      includeLinkToggleHtml("include-client-link-reminders") +
      "<div class=\"handoff\">" +
        "<button type=\"button\" class=\"btn btn-primary\" data-action=\"copy-reminder\" data-client=\"" + esc(client.id) + "\">Copy reminder</button>" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"mailto-reminder\" data-client=\"" + esc(client.id) + "\">Open in Email</button>" +
      "</div>" +
      "<p class=\"link-note\">Client checklist snapshot: <a href=\"" + esc(clientViewHref(client)) + "\" target=\"_blank\" rel=\"noopener\">Preview client view</a>. Staff simulation remains at <a href=\"#/portal/" + esc(client.id) + "\">#/portal/" + esc(client.id) + "</a>.</p>";
  }

  function portalHtml() {
    if (!state.clients.length) {
      return "<section class=\"panel empty-block\"><h2>No checklist to open</h2><p>Import a client, or restore the sample firm, before using the upload link.</p><a class=\"btn btn-primary\" href=\"#/clients\">Go to clients</a></section>";
    }
    var options = state.clients.map(function (client) {
      return "<option value=\"" + esc(client.id) + "\"" + (client.id === ui.portalId ? " selected" : "") + ">" +
        esc(client.name) + " · " + esc(client.taxYear) + "</option>";
    }).join("");
    var client = findClient(ui.portalId);
    var chips = client ? suggestions(client).map(function (name) {
      return "<button type=\"button\" class=\"chip-btn\" data-action=\"use-sample\" data-name=\"" + esc(name) + "\">" + esc(name) + "</button>";
    }).join("") : "";
    var undo = ui.undo && ui.undo.clientId === ui.portalId
      ? "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"undo\">Undo last upload</button>" : "";
    return "" +
      "<div class=\"callout\"><strong>Simulated AI.</strong> This classifier reads the file name only: form type, a payer word, and a tax year. It is rule-based, it is labeled as a simulation, and it never reads file contents or sends them anywhere.</div>" +
      "<div class=\"portal-layout\">" +
        "<form id=\"portal-form\" class=\"panel\" action=\"#\" method=\"post\">" +
          "<h2>Client upload link</h2>" +
          "<label>Checklist<select id=\"portal-client\">" + options + "</select></label>" +
          "<p class=\"link-note\">One link per checklist. Staff can open <code>#/portal/" + esc(ui.portalId) + "</code> to stand in for the client.</p>" +
          "<label>File name<input id=\"portal-name\" type=\"text\" value=\"" + esc(ui.portalName) + "\" placeholder=\"1099-INT_2026.pdf\" autocomplete=\"off\"></label>" +
          "<label class=\"file-pick\">Or choose a file on this computer<input id=\"portal-file\" type=\"file\"><span class=\"quiet\">Only the name is used. The bytes stay on this machine.</span></label>" +
          "<div class=\"dropzone\" data-dropzone=\"true\"><strong>Drop a file here</strong><span>The name is classified. Nothing is uploaded.</span></div>" +
          "<p class=\"quiet\">Try a sample file name</p>" +
          "<div class=\"chips\">" + chips + "</div>" +
          "<div class=\"form-row\">" +
            "<button type=\"submit\" class=\"btn btn-primary\">Classify and match</button>" + undo +
          "</div>" +
        "</form>" +
        "<div id=\"match-result\">" + resultHtml() + "</div>" +
      "</div>";
  }

  function resultHtml() {
    var match = ui.lastMatch;
    if (!match || match.clientId !== ui.portalId) {
      return "<section class=\"panel result-idle\"><h2>Waiting for a file name</h2><p>Classify a name to see the document type, tax year, confidence, and the checklist line it would satisfy.</p></section>";
    }
    var result = match.result;
    var client = findClient(match.clientId);
    var confidence = Math.round((result.confidence || 0) * 100);
    var year = result.year == null ? "Not detected" : String(result.year);
    var outcome = "No checklist change";
    if (match.outcome && match.outcome.applied && match.outcome.kind === "flag") outcome = "Flagged as the wrong year";
    else if (match.outcome && match.outcome.applied && match.outcome.kind === "replace") outcome = "Replaced the file on the checklist";
    else if (match.outcome && match.outcome.applied) outcome = "Matched and marked received";
    var wrong = result.wrongYear
      ? "<p class=\"flag\">Wrong year. This file looks like " + esc(year) + ". " + esc(client ? client.name : "This client") + "'s checklist is for " + esc(client ? client.taxYear : "") + ".</p>"
      : "";
    return "<section class=\"panel result\" aria-live=\"polite\">" +
      "<p class=\"kicker\">Simulated AI · rule-based</p>" +
      "<h2>" + esc(result.filename || "File") + "</h2>" +
      "<dl class=\"facts\">" +
        "<div><dt>Detected</dt><dd>" + esc(result.typeLabel || "Unrecognized") + "</dd></div>" +
        "<div><dt>Tax year</dt><dd>" + esc(year) + "</dd></div>" +
        "<div><dt>Confidence</dt><dd>" + confidence + "%</dd></div>" +
        "<div><dt>Checklist line</dt><dd>" + esc(result.itemLabel ? result.itemLabel + (result.payer ? " · " + result.payer : "") : "No matching line") + "</dd></div>" +
        "<div><dt>Result</dt><dd>" + esc(outcome) + "</dd></div>" +
      "</dl>" +
      "<div class=\"meter\" aria-hidden=\"true\"><i style=\"width:" + confidence + "%\"></i></div>" +
      wrong +
      "<p>" + esc(result.note) + "</p>" +
    "</section>";
  }

  function settingsHtml() {
    var settings = state.settings;
    var preparerText = (settings.preparers || []).join("\n");
    var kept = settings.sampleClientsKept
      ? "<p>The client list still includes the fictional Oster &amp; Lane sample from when you set up the firm.</p>"
      : "";
    return "" +
      "<form id=\"settings-form\" class=\"panel settings\" action=\"#\" method=\"post\">" +
        "<h2>Firm</h2>" +
        "<label>Firm name<input id=\"firm-name\" type=\"text\" value=\"" + esc(settings.firmName) + "\" autocomplete=\"organization\"></label>" +
        "<p class=\"form-error\" id=\"firm-error\" role=\"alert\"></p>" +
        "<label>Firm reply-to email<input id=\"firm-reply\" type=\"email\" value=\"" + esc(settings.replyToEmail || "") + "\" autocomplete=\"email\" placeholder=\"documents@yourfirm.example\"></label>" +
        "<p class=\"form-error\" id=\"reply-error\" role=\"alert\"></p>" +
        "<p class=\"quiet\">Optional. The client checklist page uses this address on Email documents. Leave it blank to open a draft with no recipient.</p>" +
        "<div class=\"form-grid\">" +
          "<label>Tax year<input id=\"tax-year\" type=\"number\" min=\"2020\" max=\"2035\" step=\"1\" value=\"" + esc(settings.taxYear || 2026) + "\"></label>" +
          "<label>Filing deadline<input id=\"tax-deadline\" type=\"date\" value=\"" + esc(settings.taxDeadline) + "\"></label>" +
        "</div>" +
        "<p class=\"form-error\" id=\"year-error\" role=\"alert\"></p>" +
        "<p class=\"form-error\" id=\"deadline-error\" role=\"alert\"></p>" +
        "<label>Preparer names<textarea id=\"firm-preparers\" rows=\"4\" placeholder=\"One name per line\">" + esc(preparerText) + "</textarea></label>" +
        "<p class=\"quiet\">Each client also gets a federal due date from the return type. For tax year 2026 those dates are March 15, 2027 for Forms 1120-S and 1065, April 15, 2027 for Forms 1040, 1120, and 1041, and May 17, 2027 for Form 990. The firm date above is the fallback shown when a client has no return type yet. New CSV imports use this tax year. Reminder cadence lives on the Reminders page.</p>" +
        "<button type=\"submit\" class=\"btn btn-primary\">Save settings</button>" +
        "<p class=\"quiet\" id=\"settings-saved\">Stored in local storage on this browser.</p>" +
      "</form>" +
      "<section class=\"panel backup-panel\">" +
        "<h2>Workspace backup</h2>" +
        "<p>Download the firm, clients, checklists, and reminder history in this browser as a JSON file. Restore replaces the current workspace after you confirm. Nothing is uploaded.</p>" +
        "<div class=\"form-row\">" +
          "<button type=\"button\" class=\"btn btn-primary\" data-action=\"backup-download\">Download backup (.json)</button>" +
          "<label class=\"btn btn-ghost file-btn\">Restore from backup (.json)<input id=\"backup-file\" type=\"file\" accept=\".json,application/json\"></label>" +
        "</div>" +
        "<p class=\"form-error\" id=\"backup-error\" role=\"alert\"></p>" +
      "</section>" +
      "<section class=\"panel setup-panel\">" +
        "<h2>Set up your firm</h2>" +
        "<p>Enter the firm, the season, and the preparers, then start from an empty list or keep the clients already here.</p>" +
        "<button type=\"button\" class=\"btn btn-primary\" data-action=\"setup-open\">Set up your firm</button>" +
      "</section>" +
      "<section class=\"panel danger-zone\">" +
        "<h2>Demo data</h2>" +
        kept +
        "<p>Restore the twelve fictional Oster &amp; Lane clients, their checklists, and the original firm settings in this browser.</p>" +
        "<button type=\"button\" class=\"btn btn-danger\" data-action=\"reset-open\">Reset demo data</button>" +
        "<p class=\"quiet\"><a href=\"../privacy.html\">Privacy</a> · <a href=\"../terms.html\">Terms</a></p>" +
      "</section>";
  }

  function paintClientTable() {
    var body = document.getElementById("client-rows");
    if (!body) return;
    var rows = filteredClients();
    body.innerHTML = clientRowsHtml(rows);
    var count = document.getElementById("client-count");
    if (count) count.textContent = rows.length + " shown";
  }

  function commitCadence() {
    var error = document.getElementById("cadence-error");
    var first = Number(document.getElementById("cadence-first").value);
    var interval = Number(document.getElementById("cadence-interval").value);
    var max = Number(document.getElementById("cadence-max").value);
    var email = document.getElementById("cadence-email").checked;
    var text = document.getElementById("cadence-text").checked;
    var message = "";
    if (!isFinite(first) || first < 0 || first > 60) message = "First reminder must be 0 to 60 days after the request.";
    else if (!isFinite(interval) || interval < 1 || interval > 60) message = "Follow-ups must be 1 to 60 days apart.";
    else if (!isFinite(max) || max < 1 || max > 15) message = "Maximum reminders must be 1 to 15.";
    if (error) error.textContent = message;
    if (message) return;
    state.settings.cadence = {
      daysUntilFirst: first,
      intervalDays: interval,
      maxReminders: max,
      email: email,
      text: text
    };
    save();
    var preview = document.getElementById("reminder-preview");
    if (preview) preview.innerHTML = previewHtml(findClient(ui.reminderId));
    var queue = document.getElementById("reminder-schedule");
    var count = document.getElementById("reminder-count");
    if (queue) {
      var rows = [];
      state.clients.forEach(function (client) {
        DocChase.planReminders(client, state.settings.cadence, new Date()).forEach(function (slot) {
          rows.push({ client: client, slot: slot });
        });
      });
      rows.sort(function (a, b) { return a.slot.date < b.slot.date ? -1 : a.slot.date > b.slot.date ? 1 : 0; });
      if (count) count.textContent = rows.length + " queued";
      queue.innerHTML = rows.length ? rows.map(function (row) {
        return "<li><a href=\"#/clients/" + esc(row.client.id) + "\">" + esc(row.client.name) + "</a><span>" +
          esc(row.slot.status === "due" ? "Due" : "Scheduled") + " " +
          esc(DocChase.formatLong(DocChase.parseISODate(row.slot.date))) + "</span><span class=\"quiet\">" +
          DocChase.missingLines(row.client).length + " items</span></li>";
      }).join("") : "<li class=\"empty\">Nothing is queued.</li>";
    }
  }

  function saveSettings() {
    var nameInput = document.getElementById("firm-name");
    var replyInput = document.getElementById("firm-reply");
    var yearInput = document.getElementById("tax-year");
    var dateInput = document.getElementById("tax-deadline");
    var preparerInput = document.getElementById("firm-preparers");
    var name = nameInput.value.trim();
    var reply = replyInput ? replyInput.value.trim() : "";
    var year = Number(yearInput.value);
    var deadline = dateInput.value;
    var nameError = name ? "" : "Enter the firm name.";
    var replyError = !reply || DocChase.validEmail(reply) ? "" : "Enter a valid reply-to email, or leave it blank.";
    var yearError = isFinite(year) && year >= 2020 && year <= 2035 ? "" : "Enter a tax year from 2020 to 2035.";
    var dateError = deadline ? "" : "Choose a filing deadline.";
    document.getElementById("firm-error").textContent = nameError;
    if (document.getElementById("reply-error")) document.getElementById("reply-error").textContent = replyError;
    document.getElementById("year-error").textContent = yearError;
    document.getElementById("deadline-error").textContent = dateError;
    nameInput.setAttribute("aria-invalid", nameError ? "true" : "false");
    if (replyInput) replyInput.setAttribute("aria-invalid", replyError ? "true" : "false");
    yearInput.setAttribute("aria-invalid", yearError ? "true" : "false");
    dateInput.setAttribute("aria-invalid", dateError ? "true" : "false");
    if (nameError || replyError || yearError || dateError) return;
    state.settings.firmName = name;
    state.settings.replyToEmail = reply;
    state.settings.taxYear = year;
    state.settings.taxDeadline = deadline;
    state.settings.preparers = preparerInput.value.split(/\n+/).map(function (line) {
      return line.trim();
    }).filter(Boolean);
    save();
    refreshChrome();
    var note = document.getElementById("settings-saved");
    if (note) note.textContent = "Saved in this browser.";
    toast("Settings saved.");
  }

  function moveClient(id, stage) {
    var client = findClient(id);
    if (!client || !stage || client.stage === stage) return;
    var label = DocChase.stageLabel(stage);
    client.stage = stage;
    log(client, "Moved to " + label + ".");
    save();
    toast(client.name + " moved to " + label + ".");
    render();
  }

  function applyResult(client, result) {
    var item = null;
    client.checklist.forEach(function (row) {
      if (row.id === result.itemId) item = row;
    });
    if (!item) return { applied: false };
    if (result.applyKind === "flag" && item.status === "received") return { applied: false };
    if (result.applyKind !== "flag" && result.applyKind !== "match") return { applied: false };
    ui.undo = { clientId: client.id, snapshot: structuredClone(client) };
    if (result.applyKind === "flag") {
      item.wrongYear = {
        file: result.filename,
        detectedYear: result.year,
        confidence: result.confidence
      };
      item.status = "missing";
      log(client, "Flagged " + result.filename + " as tax year " + result.year + ". " + item.label + " stays outstanding.");
      return { applied: true, kind: "flag" };
    }
    var replaced = item.status === "received";
    item.status = "received";
    item.file = result.filename;
    item.confidence = result.confidence;
    item.detectedYear = result.year;
    item.wrongYear = null;
    var yearNote = result.year ? " Tax year " + result.year + "." : " Tax year was not in the file name.";
    log(client, (replaced ? "Replaced the file on " : "Matched ") + item.label +
      (item.payer ? " · " + item.payer : "") + " with " + result.filename + " (" + pctLabel(result.confidence) + ")." + yearNote);
    if (DocChase.syncStage(client)) {
      log(client, "Stage updated to " + DocChase.stageLabel(client.stage) + " because the checklist changed.");
    }
    if (DocChase.isComplete(client)) log(client, "Checklist complete. Further reminders stop.");
    return { applied: true, kind: replaced ? "replace" : "match" };
  }

  function runClassify() {
    var client = findClient(ui.portalId);
    if (!client) return;
    var name = ui.portalName.trim();
    var result = DocChase.classifyFile(name, client);
    var outcome = { applied: false };
    if (name && (result.applyKind === "match" || result.applyKind === "flag")) {
      outcome = applyResult(client, result);
      if (outcome.applied) {
        save();
        toast(outcome.kind === "flag" ? "Wrong-year document flagged." : "Matched to the checklist.");
      }
    }
    ui.lastMatch = { result: result, outcome: outcome, clientId: client.id };
    render();
    var panel = document.getElementById("match-result");
    if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: "nearest" });
  }

  function removeFile(clientId, itemId) {
    var client = findClient(clientId);
    if (!client) return;
    var item = null;
    client.checklist.forEach(function (row) { if (row.id === itemId) item = row; });
    if (!item || item.status !== "received") return;
    var name = item.file;
    item.status = "missing";
    item.file = null;
    item.confidence = null;
    item.detectedYear = null;
    log(client, "Removed " + name + " from " + item.label + ". The line is outstanding again.");
    if (DocChase.syncStage(client)) {
      log(client, "Stage updated to " + DocChase.stageLabel(client.stage) + ".");
    }
    save();
    toast("File removed.");
    render();
  }

  function markReceived(clientId, itemId) {
    var client = findClient(clientId);
    if (!client) return;
    var item = null;
    client.checklist.forEach(function (row) { if (row.id === itemId) item = row; });
    if (!item || item.status === "received") return;
    var label = item.label + (item.payer ? " · " + item.payer : "");
    item.status = "received";
    item.file = null;
    item.confidence = null;
    item.detectedYear = null;
    item.wrongYear = null;
    log(client, "Marked " + label + " received.");
    if (DocChase.syncStage(client)) {
      log(client, "Stage updated to " + DocChase.stageLabel(client.stage) + " because the checklist changed.");
    }
    if (DocChase.isComplete(client)) log(client, "Checklist complete. Further reminders stop.");
    save();
    toast("Marked received.");
    render();
  }

  function markOutstanding(clientId, itemId) {
    var client = findClient(clientId);
    if (!client) return;
    var item = null;
    client.checklist.forEach(function (row) { if (row.id === itemId) item = row; });
    if (!item || item.status !== "received") return;
    item.status = "missing";
    item.file = null;
    item.confidence = null;
    item.detectedYear = null;
    log(client, "Marked " + item.label + (item.payer ? " · " + item.payer : "") + " outstanding again.");
    if (DocChase.syncStage(client)) {
      log(client, "Stage updated to " + DocChase.stageLabel(client.stage) + ".");
    }
    save();
    toast("Marked outstanding.");
    render();
  }

  function clearFlag(clientId, itemId) {
    var client = findClient(clientId);
    if (!client) return;
    var item = null;
    client.checklist.forEach(function (row) { if (row.id === itemId) item = row; });
    if (!item || !item.wrongYear) return;
    var name = item.wrongYear.file;
    item.wrongYear = null;
    log(client, "Cleared the wrong-year flag for " + name + " on " + item.label + ".");
    save();
    toast("Flag cleared.");
    render();
  }

  function openModal(html, wide) {
    ui.lastFocus = document.activeElement;
    var card = document.getElementById("modal-card");
    card.classList.toggle("modal-wide", !!wide);
    document.getElementById("modal-content").innerHTML = html;
    document.getElementById("modal").hidden = false;
    var focus = card.querySelector("input, textarea, select, button");
    if (focus) focus.focus();
  }

  function closeModal() {
    var modal = document.getElementById("modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    ui.modalKind = "";
    var card = document.getElementById("modal-card");
    if (card) card.classList.remove("modal-wide");
    if (ui.lastFocus && ui.lastFocus.focus) ui.lastFocus.focus();
  }

  function selectedReturnTypes(client) {
    if (client) return DocChase.clientReturnTypes(client);
    return ["1040"];
  }

  function returnTypeChecksHtml(selected) {
    var chosen = {};
    (selected || []).forEach(function (key) { chosen[key] = true; });
    return DocChase.addEntityChoices().map(function (choice) {
      var on = chosen[choice.key] ? " checked" : "";
      return "<label class=\"checkline\"><input type=\"checkbox\" name=\"return-type\" value=\"" + esc(choice.key) + "\"" + on + "> " +
        esc(choice.label) + "</label>";
    }).join("");
  }

  function readReturnTypes() {
    var keys = [];
    document.querySelectorAll("#client-form input[name='return-type']").forEach(function (box) {
      if (box.checked) keys.push(box.value);
    });
    return keys;
  }

  function paintDuePreview() {
    var slot = document.getElementById("due-preview");
    if (!slot) return;
    var types = readReturnTypes();
    if (!types.length) {
      slot.textContent = "Choose at least one return type.";
      return;
    }
    var due = DocChase.dueDateForTypes(types, state.settings.taxYear || 2026);
    slot.textContent = "Federal due date for tax year " + (state.settings.taxYear || 2026) + ": " +
      DocChase.formatLong(DocChase.parseISODate(due)) + ".";
  }

  function preparerOptionsHtml(selected) {
    var names = preparers();
    if (selected && names.indexOf(selected) === -1) names = [selected].concat(names);
    if (!names.length) names = ["Unassigned"];
    return names.map(function (name) {
      return "<option value=\"" + esc(name) + "\"" + (name === selected ? " selected" : "") + ">" + esc(name) + "</option>";
    }).join("");
  }

  function rememberPreparer(name) {
    var trimmed = String(name || "").trim();
    if (!trimmed || trimmed === "Unassigned") return;
    var list = state.settings.preparers || [];
    if (list.indexOf(trimmed) === -1) {
      list.push(trimmed);
      state.settings.preparers = list;
    }
  }

  function clientFormHtml(kind, client) {
    var editing = kind === "edit";
    var name = client ? client.name : "";
    var email = client ? client.email : "";
    var preparer = client ? client.preparer : (defaultPreparer() || "Unassigned");
    var title = editing ? "Edit client" : "Add client";
    var submit = editing ? "Save client" : "Add client";
    var docs = editing ? "" :
      "<label>Starting missing docs<textarea id=\"client-docs\" rows=\"3\" placeholder=\"Optional. Example: W-2; Schedule K-1 from Oak Ridge LLC\"></textarea></label>" +
      "<p class=\"quiet\">Leave this blank to use the checklist for the selected return types. Separate custom items with semicolons. You can edit the list after the client is added.</p>";
    return "<form id=\"client-form\" action=\"#\" method=\"post\" data-mode=\"" + (editing ? "edit" : "add") + "\" data-client=\"" + esc(client ? client.id : "") + "\">" +
      "<h2 id=\"modal-title\">" + title + "</h2>" +
      "<p>" + (editing
        ? "Update the name, email, return types, or preparer. The checklist stays as it is. The due date follows the earliest selected return."
        : "Add one person or entity. Choose one or more return types. If you leave starting documents blank, DocChase builds a tax-year " + esc(state.settings.taxYear || 2026) + " checklist you can edit.") + "</p>" +
      "<label>Client name<input id=\"client-name\" type=\"text\" value=\"" + esc(name) + "\" autocomplete=\"name\"></label>" +
      "<p class=\"form-error\" id=\"client-name-error\" role=\"alert\"></p>" +
      "<label>Email<input id=\"client-email\" type=\"email\" value=\"" + esc(email) + "\" autocomplete=\"email\"></label>" +
      "<p class=\"form-error\" id=\"client-email-error\" role=\"alert\"></p>" +
      "<fieldset><legend>Return types</legend>" + returnTypeChecksHtml(selectedReturnTypes(client)) + "</fieldset>" +
      "<p class=\"form-error\" id=\"client-return-error\" role=\"alert\"></p>" +
      "<p class=\"quiet\" id=\"due-preview\"></p>" +
      "<label>Preparer<select id=\"client-preparer\">" + preparerOptionsHtml(preparer) + "</select></label>" +
      "<p class=\"form-error\" id=\"client-preparer-error\" role=\"alert\"></p>" +
      docs +
      "<div class=\"modal-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
        "<button type=\"submit\" class=\"btn btn-primary\">" + submit + "</button>" +
      "</div>" +
    "</form>";
  }

  function openAddClient() {
    ui.modalKind = "client-add";
    openModal(clientFormHtml("add"));
    paintDuePreview();
  }

  function openEditClient(id) {
    var client = findClient(id);
    if (!client) return;
    ui.modalKind = "client-edit";
    openModal(clientFormHtml("edit", client));
    paintDuePreview();
  }

  function paintClientFormErrors(errors) {
    var nameError = document.getElementById("client-name-error");
    var emailError = document.getElementById("client-email-error");
    var preparerError = document.getElementById("client-preparer-error");
    var returnError = document.getElementById("client-return-error");
    if (nameError) nameError.textContent = errors.name || "";
    if (emailError) emailError.textContent = errors.email || "";
    if (preparerError) preparerError.textContent = errors.preparer || "";
    if (returnError) returnError.textContent = errors.returnTypes || "";
    var nameInput = document.getElementById("client-name");
    var emailInput = document.getElementById("client-email");
    var preparerInput = document.getElementById("client-preparer");
    if (nameInput) nameInput.setAttribute("aria-invalid", errors.name ? "true" : "false");
    if (emailInput) emailInput.setAttribute("aria-invalid", errors.email ? "true" : "false");
    if (preparerInput) preparerInput.setAttribute("aria-invalid", errors.preparer ? "true" : "false");
  }

  function readClientForm() {
    return {
      name: (document.getElementById("client-name") || {}).value,
      email: (document.getElementById("client-email") || {}).value,
      returnTypes: readReturnTypes(),
      preparer: (document.getElementById("client-preparer") || {}).value,
      customDocs: (document.getElementById("client-docs") || {}).value
    };
  }

  function saveClientForm(form) {
    var mode = form.getAttribute("data-mode");
    var input = readClientForm();
    if (mode === "edit") {
      var existing = findClient(form.getAttribute("data-client"));
      var edited = DocChase.applyClientEdits(existing, input, state.clients);
      if (!edited.ok) {
        paintClientFormErrors(edited.errors);
        return;
      }
      rememberPreparer(existing.preparer);
      if (edited.changes.length) log(existing, "Updated client " + edited.changes.join(", ") + ".");
      save();
      closeModal();
      toast("Client saved.");
      render();
      return;
    }
    var created = DocChase.createClient(input, state.settings, state.clients);
    if (!created.ok) {
      paintClientFormErrors(created.errors);
      return;
    }
    rememberPreparer(created.client.preparer);
    state.clients.push(created.client);
    if (!ui.portalId) ui.portalId = created.client.id;
    if (!ui.reminderId) ui.reminderId = created.client.id;
    save();
    closeModal();
    toast("Client added.");
    focusTitle = true;
    location.hash = "#/clients/" + created.client.id;
  }

  function openDeleteClient(id) {
    var client = findClient(id);
    if (!client) return;
    ui.modalKind = "client-delete";
    ui.pendingDeleteId = id;
    openModal(
      "<h2 id=\"modal-title\">Delete " + esc(client.name) + "?</h2>" +
      "<p>This removes the client, the checklist, reminder history, and activity from this browser. Download a backup first if you may need the roster later.</p>" +
      "<div class=\"modal-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
        "<button type=\"button\" class=\"btn btn-danger\" data-action=\"client-delete-confirm\">Delete client</button>" +
      "</div>"
    );
  }

  function confirmDeleteClient() {
    var id = ui.pendingDeleteId;
    var client = findClient(id);
    if (!client) {
      closeModal();
      return;
    }
    var name = client.name;
    state.clients = state.clients.filter(function (row) { return row.id !== id; });
    if (ui.portalId === id) ui.portalId = firstOpenId();
    if (ui.reminderId === id) ui.reminderId = firstOpenId();
    if (ui.undo && ui.undo.clientId === id) ui.undo = null;
    ui.pendingDeleteId = "";
    save();
    closeModal();
    toast(name + " deleted.");
    focusTitle = true;
    location.hash = "#/clients";
  }

  function openAddItem(id) {
    var client = findClient(id);
    if (!client) return;
    ui.modalKind = "item-add";
    openModal(
      "<form id=\"item-form\" action=\"#\" method=\"post\" data-client=\"" + esc(client.id) + "\">" +
        "<h2 id=\"modal-title\">Add document</h2>" +
        "<p>Add a line this client still needs. Stage, counts, and scheduled reminders update immediately.</p>" +
        "<label>Label / form<input id=\"item-label\" type=\"text\" placeholder=\"Schedule K-1\" autocomplete=\"off\"></label>" +
        "<p class=\"form-error\" id=\"item-label-error\" role=\"alert\"></p>" +
        "<label>Payer / source<input id=\"item-payer\" type=\"text\" placeholder=\"Oak Ridge LLC\" autocomplete=\"off\"></label>" +
        "<p class=\"quiet\">Optional. Example: Schedule K-1 — Oak Ridge LLC.</p>" +
        "<div class=\"modal-actions\">" +
          "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
          "<button type=\"submit\" class=\"btn btn-primary\">Add document</button>" +
        "</div>" +
      "</form>"
    );
  }

  function saveItemForm(form) {
    var client = findClient(form.getAttribute("data-client"));
    var label = ((document.getElementById("item-label") || {}).value || "").trim();
    var payer = ((document.getElementById("item-payer") || {}).value || "").trim();
    var error = document.getElementById("item-label-error");
    if (!label) {
      if (error) error.textContent = "Enter a document label or form name.";
      return;
    }
    var result = DocChase.addChecklistItem(client, label, payer);
    if (!result.ok) {
      if (error) error.textContent = result.error;
      return;
    }
    var item = result.item;
    log(client, "Added " + DocChase.itemDisplayName(item) + " to the checklist.");
    if (client.stage) {
      log(client, "Checklist now has " + DocChase.receivedCount(client) + " of " + client.checklist.length + " received. Stage is " + DocChase.stageLabel(client.stage) + ".");
    }
    save();
    closeModal();
    toast("Document added.");
    render();
  }

  function openRemoveItem(clientId, itemId) {
    var client = findClient(clientId);
    if (!client) return;
    var item = null;
    client.checklist.forEach(function (row) { if (row.id === itemId) item = row; });
    if (!item) return;
    ui.modalKind = "item-remove";
    ui.pendingRemoveItem = { clientId: clientId, itemId: itemId };
    openModal(
      "<h2 id=\"modal-title\">Remove this document?</h2>" +
      "<p>Remove " + esc(DocChase.itemDisplayName(item)) + " from " + esc(client.name) + "'s checklist. Counts, stage, and scheduled reminders update immediately.</p>" +
      "<div class=\"modal-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
        "<button type=\"button\" class=\"btn btn-danger\" data-action=\"item-remove-confirm\">Remove item</button>" +
      "</div>"
    );
  }

  function confirmRemoveItem() {
    var pending = ui.pendingRemoveItem;
    ui.pendingRemoveItem = null;
    if (!pending) {
      closeModal();
      return;
    }
    var client = findClient(pending.clientId);
    var result = DocChase.removeChecklistItem(client, pending.itemId);
    if (!result.ok) {
      closeModal();
      toast(result.error);
      return;
    }
    log(client, "Removed " + DocChase.itemDisplayName(result.item) + " from the checklist.");
    log(client, "Checklist now has " + DocChase.receivedCount(client) + " of " + client.checklist.length + " received. Stage is " + DocChase.stageLabel(client.stage) + ".");
    save();
    closeModal();
    toast("Document removed.");
    render();
  }

  function copyClientLink(clientId) {
    var client = findClient(clientId);
    if (!client) return;
    var href = clientViewHref(client);
    copyText(href).then(function () {
      toast("Client link copied. It is a snapshot of this checklist.");
    }).catch(function () {
      toast("Could not copy. Open Preview client view and copy the address.");
    });
  }

  function previewClientView(clientId) {
    var client = findClient(clientId);
    if (!client) return;
    window.open(clientViewHref(client), "_blank", "noopener");
  }

  function setIncludeClientLink(on) {
    state.settings.includeClientLink = !!on;
    save();
    var detail = document.getElementById("include-client-link-detail");
    var reminders = document.getElementById("include-client-link-reminders");
    var cadence = document.getElementById("include-client-link-cadence");
    if (detail) detail.checked = !!on;
    if (reminders) reminders.checked = !!on;
    if (cadence) cadence.checked = !!on;
    var preview = document.getElementById("reminder-preview");
    if (preview) preview.innerHTML = previewHtml(findClient(ui.reminderId));
  }

  function downloadBackup() {
    var payload = DocChase.backupPayload(state, new Date());
    downloadText(DocChase.backupFilename(new Date()), JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    toast("Backup downloaded.");
  }

  function showBackupError(message) {
    var slot = document.getElementById("backup-error");
    if (slot) slot.textContent = message || "";
    if (message) toast(message);
  }

  function ingestBackupFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result || ""));
      } catch (err) {
        showBackupError("That file is not valid JSON.");
        return;
      }
      var checked = DocChase.validateBackup(parsed);
      if (!checked.ok) {
        showBackupError(checked.error);
        return;
      }
      showBackupError("");
      ui.pendingBackup = checked.state;
      ui.modalKind = "backup-restore";
      var firm = checked.state.settings.firmName || "this firm";
      var count = checked.state.clients.length;
      openModal(
        "<h2 id=\"modal-title\">Restore this backup?</h2>" +
        "<p>This replaces the firm, clients, checklists, and reminder history in this browser with " +
          esc(firm) + " (" + count + (count === 1 ? " client" : " clients") + "). The current workspace will be overwritten. Download a backup first if you still need it.</p>" +
        "<div class=\"modal-actions\">" +
          "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
          "<button type=\"button\" class=\"btn btn-danger\" data-action=\"backup-restore-confirm\">Restore backup</button>" +
        "</div>"
      );
    };
    reader.onerror = function () {
      showBackupError("That backup file could not be read on this computer.");
    };
    reader.readAsText(file);
  }

  function confirmRestoreBackup() {
    var pending = ui.pendingBackup;
    ui.pendingBackup = null;
    if (!pending) {
      closeModal();
      return;
    }
    var next = {
      version: 1,
      settings: pending.settings,
      clients: pending.clients
    };
    normalizeStored(next);
    if (!next.clients.length && next.settings.mode !== "firm") next.settings.mode = "firm";
    state = next;
    ui.q = "";
    ui.stage = "all";
    ui.preparer = "all";
    ui.openOnly = false;
    ui.sort = "name";
    ui.reminderId = firstOpenId();
    ui.portalId = firstOpenId();
    ui.portalName = "";
    ui.lastMatch = null;
    ui.undo = null;
    ui.csvParsed = null;
    save();
    closeModal();
    toast("Backup restored.");
    render();
  }

  function openReset() {
    ui.modalKind = "reset";
    openModal(
      "<h2 id=\"modal-title\">Reset demo data?</h2>" +
      "<p>This replaces clients, checklist matches, pipeline stages, reminder history, and firm settings in this browser with the original sample firm, Oster &amp; Lane. The marketing waitlist on the landing page is left as-is.</p>" +
      "<div class=\"modal-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
        "<button type=\"button\" class=\"btn btn-danger\" data-action=\"modal-confirm\">Reset demo data</button>" +
      "</div>"
    );
  }

  function openSetup() {
    var settings = state.settings;
    var firmValue = settings.mode === "firm" ? settings.firmName : "";
    var replyValue = settings.mode === "firm" ? (settings.replyToEmail || "") : "";
    var preparerValue = settings.mode === "firm" ? (settings.preparers || []).join("\n") : "";
    var keepLabel = settings.mode === "sample"
      ? "Keep sample clients to explore"
      : "Keep the clients already in this browser";
    ui.modalKind = "setup";
    openModal(
      "<form id=\"setup-form\" action=\"#\" method=\"post\">" +
        "<h2 id=\"modal-title\">Set up your firm</h2>" +
        "<p>Saved in this browser only. You can put the sample firm back anytime with Reset demo data.</p>" +
        "<label>Firm name<input id=\"setup-firm\" type=\"text\" value=\"" + esc(firmValue) + "\" placeholder=\"Harbor Tax &amp; Books\" autocomplete=\"organization\"></label>" +
        "<p class=\"form-error\" id=\"setup-firm-error\" role=\"alert\"></p>" +
        "<label>Firm reply-to email<input id=\"setup-reply\" type=\"email\" value=\"" + esc(replyValue) + "\" placeholder=\"documents@yourfirm.example\" autocomplete=\"email\"></label>" +
        "<p class=\"form-error\" id=\"setup-reply-error\" role=\"alert\"></p>" +
        "<p class=\"quiet\">Optional. Clients use this address when they email documents from the checklist page.</p>" +
        "<div class=\"form-grid\">" +
          "<label>Tax year<input id=\"setup-year\" type=\"number\" min=\"2020\" max=\"2035\" step=\"1\" value=\"" + esc(settings.taxYear || 2026) + "\"></label>" +
          "<label>Filing deadline<input id=\"setup-deadline\" type=\"date\" value=\"" + esc(settings.taxDeadline || "2027-04-15") + "\"></label>" +
        "</div>" +
        "<p class=\"form-error\" id=\"setup-year-error\" role=\"alert\"></p>" +
        "<p class=\"form-error\" id=\"setup-deadline-error\" role=\"alert\"></p>" +
        "<label>Preparer names<textarea id=\"setup-preparers\" rows=\"4\" placeholder=\"One name per line\">" + esc(preparerValue) + "</textarea></label>" +
        "<p class=\"quiet\">One preparer per line. Imported clients use these names when a row leaves Preparer blank. New clients use this tax year. People already on the list keep the year on their checklist.</p>" +
        "<fieldset><legend>Client list</legend>" +
          "<label class=\"checkline\"><input type=\"radio\" name=\"roster\" value=\"fresh\"> Start fresh with an empty client list</label>" +
          "<label class=\"checkline\"><input type=\"radio\" name=\"roster\" value=\"keep\" checked> " + esc(keepLabel) + "</label>" +
        "</fieldset>" +
        "<p class=\"quiet\" id=\"setup-fresh-note\" hidden>Starting fresh clears the client list in this browser. Reset demo data puts Oster &amp; Lane back.</p>" +
        "<div class=\"modal-actions\">" +
          "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
          "<button type=\"submit\" class=\"btn btn-primary\">Save firm</button>" +
        "</div>" +
      "</form>"
    );
  }

  function openImport() {
    ui.modalKind = "import";
    ui.csvParsed = null;
    openModal(
      "<h2 id=\"modal-title\">Import clients</h2>" +
      "<p>Add people from a spreadsheet. Columns are Client Name, Email, Return Type or Entity Type, Preparer, and optional Missing Docs. Separate more than one return type with a semicolon. Older files that only have Entity Type still import. The file stays on this computer until you confirm.</p>" +
      "<div class=\"modal-actions modal-actions-start\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"download-sample-csv\">Download sample CSV</button>" +
      "</div>" +
      "<label class=\"file-pick\">CSV file<input id=\"csv-file\" type=\"file\" accept=\".csv,text/csv,text/plain\"></label>" +
      "<div class=\"dropzone\" data-csv-drop=\"true\"><strong>Drop a CSV here</strong><span>Or choose a file above. You will see a preview before anyone is added.</span></div>" +
      "<div id=\"csv-preview\" aria-live=\"polite\"><p class=\"quiet\">Choose a CSV to preview it. Nothing is added until you confirm.</p></div>" +
      "<div class=\"modal-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost\" data-action=\"modal-cancel\">Cancel</button>" +
        "<button type=\"button\" class=\"btn btn-primary\" id=\"csv-confirm\" data-action=\"csv-confirm\" disabled>Import clients</button>" +
      "</div>",
      true
    );
  }

  function downloadText(filename, text, type) {
    var blob = new Blob([text], { type: type || "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function existingEmails() {
    return state.clients.map(function (client) { return client.email; });
  }

  function defaultPreparer() {
    return (state.settings.preparers && state.settings.preparers[0]) || "";
  }

  function csvPreviewHtml(parsed) {
    if (!parsed) return "<p class=\"quiet\">Choose a CSV to preview it. Nothing is added until you confirm.</p>";
    if (parsed.error) return "<p class=\"form-error\">" + esc(parsed.error) + "</p>";
    var ready = parsed.rows.filter(function (row) { return row.include; }).length;
    var skipped = parsed.rows.length - ready;
    var summary = ready + (ready === 1 ? " client ready to import" : " clients ready to import");
    if (skipped) summary += " · " + skipped + (skipped === 1 ? " row skipped" : " rows skipped");
    var body = parsed.rows.map(function (row) {
      var status = row.include ? (row.warnings.length ? "warn" : "ok") : "bad";
      var notes = row.errors.concat(row.warnings).concat(row.notes);
      var docs = (row.items || []).map(function (item) {
        return esc(item.payer ? item.label + " — " + item.payer : item.label);
      }).join("; ");
      return "<tr class=\"csv-" + status + "\">" +
        "<td>" + esc(row.name || "—") + "</td>" +
        "<td>" + esc(row.email || "—") + "</td>" +
        "<td>" + esc(row.filing || "—") + "<span class=\"sub\">" + esc(row.dueDate ? DocChase.formatLong(DocChase.parseISODate(row.dueDate)) : "") + "</span></td>" +
        "<td>" + esc(row.preparer || "—") + "</td>" +
        "<td>" + (docs || "—") + "</td>" +
        "<td>" + (notes.length ? notes.map(esc).join(" ") : "Ready") + "</td></tr>";
    }).join("");
    return "<p class=\"csv-summary\">" + esc(summary) + "</p>" +
      "<div class=\"table-wrap\"><table class=\"preview-table\"><thead><tr>" +
      "<th>Client</th><th>Email</th><th>Return type</th><th>Preparer</th><th>Checklist</th><th>Notes</th>" +
      "</tr></thead><tbody>" + body + "</tbody></table></div>";
  }

  function paintCSVPreview() {
    var slot = document.getElementById("csv-preview");
    if (slot) slot.innerHTML = csvPreviewHtml(ui.csvParsed);
    var button = document.getElementById("csv-confirm");
    if (!button) return;
    var ready = ui.csvParsed && !ui.csvParsed.error && ui.csvParsed.rows.some(function (row) { return row.include; });
    button.disabled = !ready;
  }

  function ingestCSVFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      ui.csvParsed = DocChase.interpretRoster(String(reader.result || ""), {
        existingEmails: existingEmails(),
        defaultPreparer: defaultPreparer(),
        taxYear: state.settings.taxYear
      });
      paintCSVPreview();
    };
    reader.onerror = function () {
      ui.csvParsed = { error: "That file could not be read on this computer.", rows: [] };
      paintCSVPreview();
    };
    reader.readAsText(file);
  }

  function confirmImport() {
    var parsed = ui.csvParsed;
    if (!parsed || parsed.error) return;
    var added = 0;
    var known = {};
    (state.settings.preparers || []).forEach(function (name) { known[name] = true; });
    parsed.rows.forEach(function (row) {
      if (!row.include) return;
      var client = DocChase.rosterClient(row, state.settings, state.clients);
      state.clients.push(client);
      if (client.preparer && client.preparer !== "Unassigned") known[client.preparer] = true;
      added += 1;
    });
    if (!added) {
      toast("No clients were imported.");
      return;
    }
    state.settings.preparers = Object.keys(known);
    if (!ui.portalId) ui.portalId = firstOpenId();
    if (!ui.reminderId) ui.reminderId = firstOpenId();
    save();
    closeModal();
    toast(added === 1 ? "Imported 1 client." : "Imported " + added + " clients.");
    if (location.hash !== "#/clients" && location.hash.indexOf("#/clients") !== 0) {
      focusTitle = true;
      location.hash = "#/clients";
    } else {
      render();
    }
  }

  function exportCSV() {
    if (!state.clients.length) {
      toast("There are no clients to export.");
      return;
    }
    var csv = DocChase.toCSV(DocChase.exportRosterRows(state.clients));
    downloadText(DocChase.exportFilename(new Date()), "\uFEFF" + csv, "text/csv;charset=utf-8");
    toast("CSV downloaded.");
  }

  function copyText(text) {
    function legacy() {
      return new Promise(function (resolve, reject) {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "0";
        area.style.left = "0";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.focus();
        area.select();
        area.setSelectionRange(0, area.value.length);
        var done = false;
        try {
          done = document.execCommand("copy");
        } catch (err) {
          area.remove();
          reject(err);
          return;
        }
        area.remove();
        if (done) resolve();
        else reject(new Error("copy"));
      });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacy(); });
    }
    return legacy();
  }

  function copyReminder(clientId) {
    var client = findClient(clientId);
    if (!client) return;
    var message = currentHandoff(client);
    if (!message.ready) {
      toast("Nothing to copy. This checklist has no missing documents.");
      return;
    }
    copyText(message.body).then(function () {
      toast("Reminder copied. It lists only the missing documents.");
    }).catch(function () {
      toast("Could not copy. Select the preview and copy it manually.");
    });
  }

  function openMailto(clientId) {
    var client = findClient(clientId);
    if (!client) return;
    var message = currentHandoff(client);
    if (!message.ready) {
      toast("Nothing to send. This checklist has no missing documents.");
      return;
    }
    if (!client.email) {
      toast("Add an email address for this client first.");
      return;
    }
    var href = "mailto:" + encodeURIComponent(client.email) +
      "?subject=" + encodeURIComponent(message.subject) +
      "&body=" + encodeURIComponent(message.body);
    var link = document.createElement("a");
    link.href = href;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function printChecklist() {
    document.body.classList.add("print-client");
    function cleanup() {
      document.body.classList.remove("print-client");
      window.removeEventListener("afterprint", cleanup);
    }
    window.addEventListener("afterprint", cleanup);
    window.print();
  }

  function saveSetup(form) {
    var nameInput = document.getElementById("setup-firm");
    var replyInput = document.getElementById("setup-reply");
    var yearInput = document.getElementById("setup-year");
    var dateInput = document.getElementById("setup-deadline");
    var name = nameInput.value.trim();
    var reply = replyInput ? replyInput.value.trim() : "";
    var year = Number(yearInput.value);
    var deadline = dateInput.value;
    var nameError = name ? "" : "Enter the firm name.";
    var replyError = !reply || DocChase.validEmail(reply) ? "" : "Enter a valid reply-to email, or leave it blank.";
    var yearError = isFinite(year) && year >= 2020 && year <= 2035 ? "" : "Enter a tax year from 2020 to 2035.";
    var dateError = deadline ? "" : "Choose a filing deadline.";
    document.getElementById("setup-firm-error").textContent = nameError;
    if (document.getElementById("setup-reply-error")) document.getElementById("setup-reply-error").textContent = replyError;
    document.getElementById("setup-year-error").textContent = yearError;
    document.getElementById("setup-deadline-error").textContent = dateError;
    nameInput.setAttribute("aria-invalid", nameError ? "true" : "false");
    if (replyInput) replyInput.setAttribute("aria-invalid", replyError ? "true" : "false");
    yearInput.setAttribute("aria-invalid", yearError ? "true" : "false");
    dateInput.setAttribute("aria-invalid", dateError ? "true" : "false");
    if (nameError || replyError || yearError || dateError) return;
    var choice = "keep";
    form.querySelectorAll("input[name='roster']").forEach(function (radio) {
      if (radio.checked) choice = radio.value;
    });
    var preparers = document.getElementById("setup-preparers").value.split(/\n+/).map(function (line) {
      return line.trim();
    }).filter(Boolean);
    if (choice === "fresh") state.settings.sampleClientsKept = false;
    else if (state.settings.mode === "sample") state.settings.sampleClientsKept = true;
    state.settings.firmName = name;
    state.settings.replyToEmail = reply;
    state.settings.taxYear = year;
    state.settings.taxDeadline = deadline;
    state.settings.preparers = preparers;
    state.settings.mode = "firm";
    if (typeof state.settings.includeClientLink !== "boolean") state.settings.includeClientLink = true;
    if (choice === "fresh") {
      state.clients = [];
      ui.q = "";
      ui.stage = "all";
      ui.preparer = "all";
      ui.openOnly = false;
      ui.sort = "name";
      ui.reminderId = "";
      ui.portalId = "";
      ui.portalName = "";
      ui.lastMatch = null;
      ui.undo = null;
    }
    save();
    closeModal();
    toast(choice === "fresh"
      ? name + " is ready. Import a CSV when you have the roster."
      : name + " is set up in this browser.");
    if (choice === "fresh") {
      focusTitle = true;
      if (location.hash !== "#/clients") location.hash = "#/clients";
      else render();
    } else {
      render();
    }
  }

  function syncSetupNote() {
    var fresh = document.querySelector("#setup-form input[value='fresh']");
    var note = document.getElementById("setup-fresh-note");
    if (note && fresh) note.hidden = !fresh.checked;
  }

  function resetDemo() {
    try { localStorage.removeItem(KEY); } catch (err) {}
    state = DocChase.hydrateWorkspace(cloneSeed());
    persistent = canStore();
    if (persistent) save();
    ui.q = "";
    ui.stage = "all";
    ui.preparer = "all";
    ui.openOnly = false;
    ui.sort = "name";
    ui.reminderId = firstOpenId();
    ui.portalId = firstOpenId();
    ui.portalName = "";
    ui.lastMatch = null;
    ui.undo = null;
    ui.csvParsed = null;
    ui.pendingBackup = null;
    ui.pendingDeleteId = "";
    ui.pendingRemoveItem = null;
    closeModal();
    if (location.hash !== "#/dashboard") {
      focusTitle = true;
      location.hash = "#/dashboard";
    } else {
      render();
    }
    toast("Demo data reset.");
  }

  function openNav() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("nav-backdrop").hidden = false;
  }

  function closeNav() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("nav-backdrop").hidden = true;
  }

  document.addEventListener("click", function (event) {
    if (event.target.closest("[data-nav]")) closeNav();
    if (event.target.id === "nav-backdrop") closeNav();
    var button = event.target.closest("[data-action]");
    if (!button) {
      var row = event.target.closest("tr[data-href]");
      if (row && !event.target.closest("a, button, select, input, label")) {
        location.hash = row.getAttribute("data-href");
      }
      return;
    }
    var action = button.getAttribute("data-action");
    if (action === "open-nav") openNav();
    else if (action === "reset-open") openReset();
    else if (action === "setup-open") openSetup();
    else if (action === "import-open") openImport();
    else if (action === "client-add-open") openAddClient();
    else if (action === "client-edit-open") openEditClient(button.getAttribute("data-client"));
    else if (action === "client-delete-open") openDeleteClient(button.getAttribute("data-client"));
    else if (action === "client-delete-confirm") confirmDeleteClient();
    else if (action === "item-add-open") openAddItem(button.getAttribute("data-client"));
    else if (action === "item-remove-open") openRemoveItem(button.getAttribute("data-client"), button.getAttribute("data-item"));
    else if (action === "item-remove-confirm") confirmRemoveItem();
    else if (action === "copy-client-link") copyClientLink(button.getAttribute("data-client"));
    else if (action === "preview-client-view") previewClientView(button.getAttribute("data-client"));
    else if (action === "backup-download") downloadBackup();
    else if (action === "backup-restore-confirm") confirmRestoreBackup();
    else if (action === "export-csv") exportCSV();
    else if (action === "download-sample-csv") downloadText("docchase-client-roster-sample.csv", "\uFEFF" + DocChase.sampleRosterCSV(), "text/csv;charset=utf-8");
    else if (action === "csv-confirm") confirmImport();
    else if (action === "copy-reminder") copyReminder(button.getAttribute("data-client"));
    else if (action === "mailto-reminder") openMailto(button.getAttribute("data-client"));
    else if (action === "print-checklist") printChecklist();
    else if (action === "mark-received") markReceived(button.getAttribute("data-client"), button.getAttribute("data-item"));
    else if (action === "mark-outstanding") markOutstanding(button.getAttribute("data-client"), button.getAttribute("data-item"));
    else if (action === "modal-cancel") {
      ui.pendingBackup = null;
      ui.pendingDeleteId = "";
      ui.pendingRemoveItem = null;
      closeModal();
    }
    else if (action === "modal-confirm") resetDemo();
    else if (action === "remove-file") removeFile(button.getAttribute("data-client"), button.getAttribute("data-item"));
    else if (action === "clear-flag") clearFlag(button.getAttribute("data-client"), button.getAttribute("data-item"));
    else if (action === "undo") {
      if (!ui.undo) return;
      var index = -1;
      state.clients.forEach(function (client, i) { if (client.id === ui.undo.clientId) index = i; });
      if (index >= 0) state.clients[index] = ui.undo.snapshot;
      ui.undo = null;
      ui.lastMatch = null;
      save();
      toast("Last upload undone.");
      render();
    } else if (action === "use-sample") {
      ui.portalName = button.getAttribute("data-name") || "";
      runClassify();
    }
  });

  document.addEventListener("change", function (event) {
    var target = event.target;
    if (target.id === "filter-stage") {
      ui.stage = target.value;
      render();
    } else if (target.id === "filter-preparer") {
      ui.preparer = target.value;
      render();
    } else if (target.id === "filter-sort") {
      ui.sort = target.value;
      render();
    } else if (target.id === "filter-open") {
      ui.openOnly = target.checked;
      render();
    } else if (target.id === "reminder-client") {
      ui.reminderId = target.value;
      var preview = document.getElementById("reminder-preview");
      if (preview) preview.innerHTML = previewHtml(findClient(ui.reminderId));
    } else if (target.id === "portal-client") {
      ui.portalId = target.value;
      ui.lastMatch = null;
      if (location.hash.indexOf("#/portal") === 0) {
        focusTitle = false;
        location.hash = "#/portal/" + ui.portalId;
      } else render();
    } else if (target.id === "csv-file") {
      var csvFile = target.files && target.files[0];
      if (csvFile) ingestCSVFile(csvFile);
    } else if (target.id === "backup-file") {
      var backupFile = target.files && target.files[0];
      if (backupFile) ingestBackupFile(backupFile);
      target.value = "";
    } else if (target.getAttribute("data-action") === "toggle-client-link") {
      setIncludeClientLink(target.checked);
    } else if (target.name === "roster") {
      syncSetupNote();
    } else if (target.name === "return-type") {
      paintDuePreview();
    } else if (target.id === "portal-file") {
      var file = target.files && target.files[0];
      if (!file) return;
      ui.portalName = file.name;
      var nameInput = document.getElementById("portal-name");
      if (nameInput) nameInput.value = file.name;
    } else if (target.getAttribute("data-action") === "move-stage") {
      moveClient(target.getAttribute("data-client"), target.value);
    } else if (target.id === "cadence-email" || target.id === "cadence-text" || target.id === "cadence-first" || target.id === "cadence-interval" || target.id === "cadence-max") {
      commitCadence();
    }
  });

  document.addEventListener("input", function (event) {
    var target = event.target;
    if (target.id === "client-search") {
      ui.q = target.value;
      paintClientTable();
    } else if (target.id === "portal-name") {
      ui.portalName = target.value;
    } else if (target.id === "cadence-first" || target.id === "cadence-interval" || target.id === "cadence-max") {
      commitCadence();
    }
  });

  document.addEventListener("submit", function (event) {
    var id = event.target.id;
    if (id === "cadence-form" || id === "settings-form" || id === "portal-form" || id === "setup-form" || id === "client-form" || id === "item-form") event.preventDefault();
    if (id === "settings-form") saveSettings();
    if (id === "setup-form") saveSetup(event.target);
    if (id === "client-form") saveClientForm(event.target);
    if (id === "item-form") saveItemForm(event.target);
    if (id === "portal-form") {
      var typed = document.getElementById("portal-name");
      if (typed) ui.portalName = typed.value;
      runClassify();
    }
  });

  document.addEventListener("dragstart", function (event) {
    var handle = event.target.closest("[data-drag-id]");
    if (!handle) return;
    dragId = handle.getAttribute("data-drag-id");
    if (event.dataTransfer) {
      event.dataTransfer.setData("text/plain", dragId);
      event.dataTransfer.effectAllowed = "move";
    }
    var card = handle.closest(".card");
    if (card) card.classList.add("dragging");
  });

  document.addEventListener("dragend", function () {
    dragId = null;
    document.querySelectorAll(".dragging, .drop-over").forEach(function (el) {
      el.classList.remove("dragging", "drop-over");
    });
  });

  document.addEventListener("dragover", function (event) {
    var column = event.target.closest("[data-drop]");
    var zone = event.target.closest("[data-dropzone]");
    var csvZone = event.target.closest("[data-csv-drop]");
    var importOpen = ui.modalKind === "import" && document.getElementById("modal") && !document.getElementById("modal").hidden;
    if (!column && !zone && !csvZone && !importOpen) return;
    event.preventDefault();
    if (column) column.classList.add("drop-over");
    if (csvZone) csvZone.classList.add("drag-hot");
  });

  document.addEventListener("dragleave", function (event) {
    var column = event.target.closest("[data-drop]");
    if (column && !column.contains(event.relatedTarget)) column.classList.remove("drop-over");
    var csvZone = event.target.closest("[data-csv-drop]");
    if (csvZone && !csvZone.contains(event.relatedTarget)) csvZone.classList.remove("drag-hot");
  });

  document.addEventListener("drop", function (event) {
    var column = event.target.closest("[data-drop]");
    if (column && dragId) {
      event.preventDefault();
      var id = dragId;
      dragId = null;
      column.classList.remove("drop-over");
      moveClient(id, column.getAttribute("data-drop"));
      return;
    }
    var csvZone = event.target.closest("[data-csv-drop]");
    var importOpen = ui.modalKind === "import" && event.target.closest("#modal");
    if (csvZone || importOpen) {
      event.preventDefault();
      document.querySelectorAll(".drag-hot").forEach(function (el) { el.classList.remove("drag-hot"); });
      var csvFile = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (csvFile) ingestCSVFile(csvFile);
      return;
    }
    var zone = event.target.closest("[data-dropzone]");
    if (!zone) return;
    event.preventDefault();
    var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    ui.portalName = file.name;
    runClassify();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    closeModal();
    closeNav();
  });

  window.addEventListener("hashchange", function () {
    var setup = location.hash === "#setup" || location.hash === "#/setup";
    focusTitle = true;
    closeNav();
    if (setup) history.replaceState(null, "", "#/dashboard");
    closeModal();
    render();
    if (setup) openSetup();
  });

  var openSetupOnLoad = location.hash === "#setup" || location.hash === "#/setup";
  state = load();
  ui.portalId = firstOpenId();
  ui.reminderId = firstOpenId();
  if (!location.hash || openSetupOnLoad) history.replaceState(null, "", "#/dashboard");
  render();
  if (openSetupOnLoad) openSetup();
})();
