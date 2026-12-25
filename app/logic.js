/* DocChase prototype logic. Rule-based simulation only — no model, no network. */
(function (root) {
  "use strict";

  var STAGES = [
    { id: "requested", label: "Requested" },
    { id: "partial", label: "Partially received" },
    { id: "ready", label: "Ready to prepare" },
    { id: "preparing", label: "In preparation" },
    { id: "review", label: "In review" },
    { id: "waiting", label: "Waiting on client" },
    { id: "filed", label: "Filed" }
  ];

  var DOC_TYPES = {
    w2: {
      label: "Form W-2",
      strong: [/\bw[\s_-]?2\b/i, /wage[\s_-]*statement/i],
      weak: []
    },
    nec: {
      label: "Form 1099-NEC",
      strong: [/1099[\s_-]*nec/i],
      weak: []
    },
    int: {
      label: "Form 1099-INT",
      strong: [/1099[\s_-]*int/i],
      weak: [/\binterest\b/i]
    },
    div: {
      label: "Form 1099-DIV",
      strong: [/1099[\s_-]*div/i],
      weak: [/\bdividend/i]
    },
    b: {
      label: "Form 1099-B",
      strong: [/1099[\s_-]*b\b/i, /consolidated[\s_-]*1099/i],
      weak: [/brokerage/i]
    },
    r: {
      label: "Form 1099-R",
      strong: [/1099[\s_-]*r\b/i],
      weak: [/pension[\s_-]*distribution/i]
    },
    k1099: {
      label: "Form 1099-K",
      strong: [/1099[\s_-]*k\b/i],
      weak: []
    },
    ssa: {
      label: "SSA-1099",
      strong: [/ssa[\s_-]*1099/i, /social[\s_-]*security/i],
      weak: []
    },
    k1: {
      label: "Schedule K-1",
      strong: [/\bk[\s_-]?1\b/i],
      weak: []
    },
    e1098: {
      label: "Form 1098-E",
      strong: [/1098[\s_-]*e\b/i, /student[\s_-]*loan/i],
      weak: []
    },
    m1098: {
      label: "Form 1098",
      strong: [/1098(?![\s_-]*[a-z])/i, /mortgage[\s_-]*interest/i],
      weak: [/\bmortgage\b/i]
    },
    property: {
      label: "Property tax bill",
      strong: [/property[\s_-]*tax/i, /county[\s_-]*tax[\s_-]*bill/i],
      weak: []
    },
    charity: {
      label: "Charitable receipts",
      strong: [/charit/i, /donat/i, /\bcontribution/i],
      weak: []
    },
    care: {
      label: "Childcare statement",
      strong: [/child[\s_-]*care/i, /day[\s_-]*care/i, /dependent[\s_-]*care/i, /\b2441\b/i],
      weak: []
    },
    pnl: {
      label: "Profit and loss",
      strong: [/profit[\s_-]*and[\s_-]*loss/i, /\bp\s*&\s*l\b/i, /income[\s_-]*statement/i],
      weak: []
    },
    bank: {
      label: "Bank statements",
      strong: [/bank[\s_-]*statement/i],
      weak: []
    },
    mileage: {
      label: "Mileage log",
      strong: [/mileage/i],
      weak: []
    },
    expenses: {
      label: "Expense summary",
      strong: [/expense[\s_-]*summary/i, /business[\s_-]*expenses/i],
      weak: []
    }
  };

  var STOP_WORDS = {
    form: 1, from: 1, bank: 1, city: 1, county: 1, family: 1, trust: 1,
    llc: 1, inc: 1, corp: 1, corporation: 1,
    statement: 1, statements: 1, receipts: 1, receipt: 1,
    center: 1, medical: 1, investments: 1, brokerage: 1,
    credit: 1, union: 1, mutual: 1, fund: 1, funds: 1, community: 1,
    school: 1, schools: 1, district: 1, academy: 1, clinic: 1, hotels: 1, hotel: 1,
    catering: 1, design: 1, savings: 1, health: 1, foundation: 1,
    retirement: 1, state: 1, loan: 1, servicing: 1,
    freight: 1, labs: 1, food: 1, studio: 1,
    and: 1, the: 1, for: 1, with: 1, personal: 1,
    north: 1, south: 1, east: 1, west: 1, lake: 1
  };

  function stageLabel(id) {
    for (var i = 0; i < STAGES.length; i += 1) {
      if (STAGES[i].id === id) return STAGES[i].label;
    }
    return id;
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, days) {
    var next = startOfDay(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  function parseISODate(iso) {
    var parts = String(iso || "").slice(0, 10).split("-");
    if (parts.length !== 3) return new Date(NaN);
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function formatISODate(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1);
    var d = String(date.getDate());
    if (m.length < 2) m = "0" + m;
    if (d.length < 2) d = "0" + d;
    return y + "-" + m + "-" + d;
  }

  function daysBetween(from, to) {
    var ms = startOfDay(to).getTime() - startOfDay(from).getTime();
    return Math.round(ms / 86400000);
  }

  function daysUntil(dateISO, today) {
    var target = parseISODate(dateISO);
    if (isNaN(target.getTime())) return null;
    return daysBetween(startOfDay(today || new Date()), target);
  }

  function formatLong(date) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    }).format(date);
  }

  function formatWhen(iso) {
    if (!iso) return "";
    var hasTime = String(iso).indexOf("T") !== -1;
    if (!hasTime) return formatLong(parseISODate(iso));
    var parsed = new Date(iso);
    if (isNaN(parsed.getTime())) return String(iso);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    }).format(parsed);
  }

  function outstandingItems(client) {
    return (client.checklist || []).filter(function (item) {
      return item.status !== "received";
    });
  }

  function isComplete(client) {
    return client.checklist && client.checklist.length > 0 && outstandingItems(client).length === 0;
  }

  function receivedCount(client) {
    return (client.checklist || []).filter(function (item) {
      return item.status === "received";
    }).length;
  }

  function syncStage(client) {
    if (client.stage !== "requested" && client.stage !== "partial" && client.stage !== "ready") {
      return false;
    }
    var open = outstandingItems(client).length;
    var received = (client.checklist || []).length - open;
    var next = client.stage;
    if ((client.checklist || []).length > 0 && open === 0) next = "ready";
    else if (received === 0) next = "requested";
    else next = "partial";
    if (next !== client.stage) {
      client.stage = next;
      return true;
    }
    return false;
  }

  function planReminders(client, cadence, today) {
    var today0 = startOfDay(today || new Date());
    if (!cadence || (!cadence.email && !cadence.text)) return [];
    if (client.stage === "filed" || isComplete(client)) return [];
    var max = Math.max(0, Number(cadence.maxReminders) || 0);
    var interval = Math.max(1, Number(cadence.intervalDays) || 1);
    var firstDelay = Math.max(0, Number(cadence.daysUntilFirst) || 0);
    var sentList = Array.isArray(client.sentReminders) ? client.sentReminders : [];
    var remaining = max - sentList.length;
    if (remaining <= 0) return [];
    var cursor = sentList.length === 0
      ? addDays(parseISODate(client.requestedAt), firstDelay)
      : addDays(parseISODate(sentList[sentList.length - 1].at), interval);
    var planned = [];
    if (cursor < today0) {
      planned.push({ date: formatISODate(today0), status: "due" });
      remaining -= 1;
      cursor = addDays(today0, interval);
    }
    while (remaining > 0) {
      planned.push({
        date: formatISODate(cursor),
        status: cursor.getTime() === today0.getTime() ? "due" : "scheduled"
      });
      remaining -= 1;
      cursor = addDays(cursor, interval);
    }
    return planned;
  }

  function missingLines(client) {
    return outstandingItems(client).map(function (item) {
      var who = item.payer ? item.label + " — " + item.payer : item.label;
      if (item.wrongYear && item.wrongYear.detectedYear) {
        return who + " (need " + client.taxYear + "; " + item.wrongYear.detectedYear + " copy does not count)";
      }
      return who + " (" + client.taxYear + ")";
    });
  }

  function reminderContent(client, firmName) {
    var lines = missingLines(client);
    var firm = firmName || "Your tax firm";
    var first = greetingName(client.name);
    if (!lines.length) {
      return {
        lines: [],
        subject: "No documents outstanding for " + client.taxYear,
        email: first + ", every document on the " + client.taxYear + " checklist is in. " + firm + " would not send a reminder.",
        text: "",
        suppressed: true
      };
    }
    var bullets = lines.map(function (line) { return "• " + line; }).join("\n");
    var subject = lines.length === 1
      ? "Still need 1 document for your " + client.taxYear + " return"
      : "Still need " + lines.length + " documents for your " + client.taxYear + " return";
    var email = [
      "Hello " + first + ",",
      "",
      firm + " is collecting documents for your " + client.taxYear + " return. This note lists only what is still missing:",
      "",
      bullets,
      "",
      "Upload those files with the checklist link you already have. Reminders stop automatically once every item has arrived.",
      "",
      firm
    ].join("\n");
    var compact = lines.map(function (line) {
      return line.replace(" — ", " ");
    }).join("; ");
    var text = firm + ": Hi " + first + " — still missing for " + client.taxYear + ": " + compact + ". Reminders stop when these arrive.";
    return { lines: lines, subject: subject, email: email, text: text, suppressed: false };
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function testPattern(re, value) {
    return new RegExp(re.source, re.flags).test(value);
  }

  function detectYear(name) {
    var found = [];
    var re = /\b(20\d{2})\b/g;
    var match;
    while ((match = re.exec(name))) {
      var year = Number(match[1]);
      if (year >= 2015 && year <= 2035) found.push(year);
    }
    var shortYear = String(name).match(/\bty[\s_-]?(\d{2})\b/i);
    if (shortYear) {
      var two = Number(shortYear[1]);
      found.push(two >= 70 ? 1900 + two : 2000 + two);
    }
    if (!found.length) return null;
    return found[found.length - 1];
  }

  function payerTokens(value) {
    return String(value || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(function (word) {
        return word.length >= 4 && !STOP_WORDS[word];
      });
  }

  function classifyFile(filename, client) {
    var name = String(filename || "").trim();
    // Underscores are word characters, so word boundaries would miss W-2, K-1, and years in file names.
    var haystack = name.replace(/_/g, " ");
    var result = {
      filename: name,
      recognized: false,
      docType: null,
      typeLabel: null,
      year: null,
      wrongYear: false,
      confidence: 0,
      itemId: null,
      itemLabel: null,
      payer: null,
      note: "",
      ambiguousPayer: false,
      replacing: false,
      applyKind: "none"
    };
    if (!name) {
      result.note = "Enter a file name to classify.";
      return result;
    }

    var scores = [];
    Object.keys(DOC_TYPES).forEach(function (key) {
      var rule = DOC_TYPES[key];
      var best = 0;
      var strongHits = 0;
      rule.strong.forEach(function (re) {
        if (testPattern(re, haystack)) {
          strongHits += 1;
          if (best < 0.93) best = 0.93;
        }
      });
      rule.weak.forEach(function (re) {
        if (testPattern(re, haystack) && best < 0.76) best = 0.76;
      });
      if (strongHits >= 2 && best < 0.96) best = 0.96;
      if (best > 0) scores.push({ key: key, score: best });
    });
    scores.sort(function (a, b) { return b.score - a.score; });

    var year = detectYear(haystack);
    result.year = year;
    if (!scores.length) {
      result.confidence = 0.18;
      result.note = "No document type was recognized from this file name. Nothing was changed.";
      if (client && year && year !== client.taxYear) {
        result.wrongYear = true;
        result.note = "No document type was recognized. The name includes " + year + ", and this checklist is for " + client.taxYear + ". Nothing was changed.";
      }
      return result;
    }

    var top = scores[0];
    var confidence = top.score;
    if (scores[1] && top.score - scores[1].score < 0.08) confidence -= 0.06;
    result.recognized = true;
    result.docType = top.key;
    result.typeLabel = DOC_TYPES[top.key].label;

    if (!client) {
      result.confidence = round2(Math.max(0.5, confidence));
      result.note = result.typeLabel + " recognized from the file name.";
      return result;
    }

    if (year == null) confidence -= 0.05;
    else if (year !== client.taxYear) result.wrongYear = true;

    var candidates = (client.checklist || []).filter(function (item) {
      return item.docType === top.key;
    });
    if (!candidates.length) {
      result.confidence = round2(Math.max(0.55, confidence - 0.05));
      var yearBit = year ? " for " + year : "";
      result.note = result.typeLabel + " was recognized" + yearBit + ", but this checklist does not ask for that form. Nothing was changed.";
      if (result.wrongYear) {
        result.note = result.typeLabel + " looks like tax year " + year + ". This checklist is for " + client.taxYear + ", and it does not ask for that form. Nothing was changed.";
      }
      return result;
    }

    var chosen = null;
    var overlap = 0;
    var lower = haystack.toLowerCase();
    candidates.forEach(function (item) {
      var words = payerTokens(item.payer);
      var hits = words.filter(function (word) { return lower.indexOf(word) !== -1; }).length;
      if (hits > overlap) {
        overlap = hits;
        chosen = item;
      }
    });
    if (!chosen) {
      chosen = null;
      for (var i = 0; i < candidates.length; i += 1) {
        if (candidates[i].status !== "received") {
          chosen = candidates[i];
          break;
        }
      }
      if (!chosen) chosen = candidates[0];
      if (candidates.length > 1) {
        confidence -= 0.08;
        result.ambiguousPayer = true;
      }
    } else {
      confidence += 0.03;
    }

    result.itemId = chosen.id;
    result.itemLabel = chosen.label;
    result.payer = chosen.payer || "";
    result.replacing = chosen.status === "received" && !result.wrongYear;
    result.confidence = round2(Math.min(0.99, Math.max(0.5, confidence)));

    var who = result.payer ? result.typeLabel + " from " + result.payer : result.typeLabel;
    if (result.wrongYear) {
      if (chosen.status === "received") {
        result.applyKind = "none";
        result.note = who + " matched, but the file is tax year " + year + " and a current file is already on this line. Nothing was changed.";
      } else {
        result.applyKind = "flag";
        result.note = who + " matched. The file is tax year " + year + ". This checklist is for " + client.taxYear + ", so the line stays open and the file is flagged.";
      }
    } else if (year == null) {
      result.applyKind = "match";
      result.note = who + " matched. No tax year was in the file name, so confirm it is the " + client.taxYear + " form.";
      if (result.ambiguousPayer) {
        result.note += " The payer was not in the file name, so the first open line of this type was used.";
      }
    } else {
      result.applyKind = "match";
      result.note = who + " matched for tax year " + year + ".";
      if (result.ambiguousPayer) {
        result.note = who + " matched for " + year + ". The payer was not in the file name, so the first open line of this type was used.";
      } else if (result.replacing) {
        result.note += " It will replace the file already recorded on this line.";
      }
    }
    return result;
  }

  function clientMeta(client) {
    if (client.entityName) return client.entityName + " · " + client.filing;
    return client.filing;
  }

  function csvEscape(value) {
    var text = value == null ? "" : String(value);
    if (/[",\r\n]/.test(text)) return "\"" + text.replace(/"/g, "\"\"") + "\"";
    return text;
  }

  function toCSV(rows) {
    return rows.map(function (row) {
      return row.map(csvEscape).join(",");
    }).join("\r\n") + "\r\n";
  }

  function parseCSV(text) {
    var src = String(text || "").replace(/^\uFEFF/, "");
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    for (var i = 0; i < src.length; i += 1) {
      var c = src.charAt(i);
      if (inQuotes) {
        if (c === "\"") {
          if (src.charAt(i + 1) === "\"") {
            field += "\"";
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += c;
        }
      } else if (c === "\"") {
        if (field.trim() === "") {
          field = "";
          inQuotes = true;
        } else {
          field += c;
        }
      } else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && src.charAt(i + 1) === "\n") i += 1;
        row.push(field);
        field = "";
        rows.push(row);
        row = [];
      } else {
        field += c;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(function (cells) {
      return cells.some(function (cell) { return String(cell).trim() !== ""; });
    });
  }

  var ENTITY_LISTS = {
    "1040": [
      ["w2", "Form W-2"],
      ["int", "Form 1099-INT"],
      ["div", "Form 1099-DIV"],
      ["m1098", "Form 1098"],
      ["charity", "Charitable receipts"]
    ],
    "schedule-c": [
      ["nec", "Form 1099-NEC"],
      ["k1099", "Form 1099-K"],
      ["pnl", "Profit and loss"],
      ["bank", "Bank statements"],
      ["expenses", "Expense summary"]
    ],
    "1120-s": [
      ["w2", "Officer Form W-2"],
      ["pnl", "Profit and loss"],
      ["bank", "Bank statements"],
      ["expenses", "Expense summary"]
    ],
    "1065": [
      ["pnl", "Profit and loss"],
      ["bank", "Bank statements"],
      ["k1", "Schedule K-1"],
      ["expenses", "Expense summary"]
    ],
    "1041": [
      ["int", "Form 1099-INT"],
      ["div", "Form 1099-DIV"],
      ["b", "Form 1099-B"],
      ["k1", "Schedule K-1"]
    ]
  };

  var ENTITY_TITLES = {
    "1040": "Form 1040",
    "schedule-c": "Schedule C",
    "1120-s": "Form 1120-S",
    "1065": "Form 1065",
    "1041": "Form 1041"
  };

  function normalizeEntity(value) {
    var raw = String(value || "").trim();
    var v = raw.toLowerCase();
    if (!v) return { key: "1040", known: false, blank: true };
    if (/1120/.test(v) || /s[\s-]*corp/.test(v)) return { key: "1120-s", known: true, blank: false };
    if (/1065/.test(v) || /partnership/.test(v)) return { key: "1065", known: true, blank: false };
    if (/1041/.test(v) || /fiduciary/.test(v) || /\btrust\b/.test(v)) return { key: "1041", known: true, blank: false };
    if (/schedule\s*c/.test(v) || /sole\s*prop/.test(v) || /disregarded/.test(v) || /self[\s-]*employ/.test(v) || /\bllc\b/.test(v)) {
      return { key: "schedule-c", known: true, blank: false };
    }
    if (/1040/.test(v) || /individual/.test(v) || /\bsingle\b/.test(v) || /married/.test(v) || /head of household/.test(v) || /\bmfj\b/.test(v) || /joint/.test(v)) {
      return { key: "1040", known: true, blank: false };
    }
    return { key: "1040", known: false, blank: false };
  }

  function compactForm(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function mapDocName(raw) {
    var original = String(raw || "").trim();
    var payer = "";
    var text = original;
    var from = original.split(/\s+from\s+/i);
    if (from.length >= 2) {
      var left = from[0].trim();
      var right = from.slice(1).join(" from ").trim();
      if (left && right) {
        text = left;
        payer = right;
      }
    }
    var rules = [
      { re: /1098[\s-]*e|student[\s-]*loan/i, docType: "e1098", label: "Form 1098-E" },
      { re: /1099[\s-]*nec/i, docType: "nec", label: "Form 1099-NEC" },
      { re: /1099[\s-]*int/i, docType: "int", label: "Form 1099-INT" },
      { re: /1099[\s-]*div|\bdividend/i, docType: "div", label: "Form 1099-DIV" },
      { re: /1099[\s-]*b\b|brokerage/i, docType: "b", label: "Form 1099-B" },
      { re: /1099[\s-]*r\b/i, docType: "r", label: "Form 1099-R" },
      { re: /1099[\s-]*k\b/i, docType: "k1099", label: "Form 1099-K" },
      { re: /ssa[\s-]*1099|social security/i, docType: "ssa", label: "SSA-1099" },
      { re: /\b1098\b|mortgage/i, docType: "m1098", label: "Form 1098" },
      { re: /\binterest\b/i, docType: "int", label: "Form 1099-INT" },
      { re: /\bw[\s-]?2\b/i, docType: "w2", label: "Form W-2" },
      { re: /\bk[\s-]?1\b/i, docType: "k1", label: "Schedule K-1" },
      { re: /profit|p\s*&\s*l|income statement/i, docType: "pnl", label: "Profit and loss" },
      { re: /bank statement/i, docType: "bank", label: "Bank statements" },
      { re: /mileage/i, docType: "mileage", label: "Mileage log" },
      { re: /child[\s-]*care|day[\s-]*care/i, docType: "care", label: "Childcare statement" },
      { re: /charit|donat|contribution/i, docType: "charity", label: "Charitable receipts" },
      { re: /property[\s-]*tax/i, docType: "property", label: "Property tax bill" },
      { re: /expense/i, docType: "expenses", label: "Expense summary" }
    ];
    for (var i = 0; i < rules.length; i += 1) {
      if (rules[i].re.test(text)) {
        var canonical = rules[i].label;
        var folded = compactForm(text);
        var canon = compactForm(canonical);
        var bare = folded === canon || folded === canon.replace(/^form/, "") || ("form" + folded) === canon;
        return { docType: rules[i].docType, label: bare ? canonical : text, payer: payer };
      }
    }
    return { docType: "other", label: text || original, payer: payer };
  }

  function splitDocs(value) {
    return String(value || "").split(";").map(function (part) {
      return part.trim();
    }).filter(Boolean);
  }

  function blankItem(docType, label, payer) {
    return {
      docType: docType,
      label: label,
      payer: payer || "",
      status: "missing",
      file: null,
      confidence: null,
      detectedYear: null,
      wrongYear: null
    };
  }

  function templateItems(key) {
    return (ENTITY_LISTS[key] || ENTITY_LISTS["1040"]).map(function (pair) {
      return blankItem(pair[0], pair[1], "");
    });
  }

  function headerIndex(headers) {
    var map = {};
    headers.forEach(function (header, index) {
      var key = String(header || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (key && map[key] == null) map[key] = index;
    });
    function pick(names) {
      for (var i = 0; i < names.length; i += 1) {
        if (map[names[i]] != null) return map[names[i]];
      }
      return -1;
    }
    return {
      name: pick(["client name", "name", "client"]),
      email: pick(["email", "e-mail", "email address"]),
      entity: pick(["entity type", "entity", "filing", "return type"]),
      preparer: pick(["preparer", "preparer name", "assigned to"]),
      docs: pick(["missing docs", "missing documents", "missing", "documents", "docs"])
    };
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
  }

  function interpretRoster(csvText, options) {
    options = options || {};
    var existing = {};
    (options.existingEmails || []).forEach(function (email) {
      var key = String(email || "").trim().toLowerCase();
      if (key) existing[key] = true;
    });
    var defaultPreparer = String(options.defaultPreparer || "").trim();
    var table = parseCSV(csvText);
    if (!table.length) return { error: "The file is empty.", rows: [] };
    var cols = headerIndex(table[0]);
    if (cols.name < 0 || cols.email < 0) {
      return {
        error: "The header row must include Client Name and Email. Use Client Name, Email, Entity Type, Preparer, and Missing Docs.",
        rows: []
      };
    }
    var seen = {};
    var rows = [];
    for (var r = 1; r < table.length; r += 1) {
      var cells = table[r];
      function cell(index) {
        if (index < 0 || index >= cells.length || cells[index] == null) return "";
        return String(cells[index]).trim();
      }
      var name = cell(cols.name);
      var email = cell(cols.email);
      var entityRaw = cols.entity < 0 ? "" : cell(cols.entity);
      var preparerRaw = cols.preparer < 0 ? "" : cell(cols.preparer);
      var docsRaw = cols.docs < 0 ? "" : cell(cols.docs);
      var errors = [];
      var warnings = [];
      var notes = [];
      var emailKey = email.toLowerCase();
      if (!name) errors.push("Client name is required. This row will be skipped.");
      if (!validEmail(email)) errors.push("Email is missing or not valid. This row will be skipped.");
      else if (seen[emailKey]) errors.push("This email is repeated earlier in the file. This row will be skipped.");
      else if (existing[emailKey]) errors.push("This email is already on the client list. This row will be skipped.");
      if (validEmail(email)) seen[emailKey] = true;

      var entity = normalizeEntity(entityRaw);
      var docNames = splitDocs(docsRaw);
      var items = [];
      if (docNames.length) {
        docNames.forEach(function (docName) {
          var mapped = mapDocName(docName);
          items.push(blankItem(mapped.docType, mapped.label, mapped.payer));
        });
        notes.push("Uses the Missing Docs column (" + items.length + (items.length === 1 ? " item)." : " items)."));
      } else {
        items = templateItems(entity.key);
        if (entity.blank) warnings.push("Entity type is blank. A Form 1040 checklist will be used.");
        else if (!entity.known) warnings.push("\"" + entityRaw + "\" is not a built-in checklist (1040, Schedule C, 1120-S, or 1065). A Form 1040 list will be used.");
        else notes.push(ENTITY_TITLES[entity.key] + " checklist, " + items.length + " items.");
      }
      var preparer = preparerRaw;
      if (!preparer) {
        preparer = defaultPreparer || "Unassigned";
        warnings.push(defaultPreparer
          ? "Preparer is blank. Assigned to " + defaultPreparer + "."
          : "Preparer is blank. Assigned to Unassigned.");
      }
      rows.push({
        line: r + 1,
        name: name,
        email: email,
        filing: entityRaw || "1040",
        entityKey: entity.key,
        preparer: preparer,
        items: items,
        errors: errors,
        warnings: warnings,
        notes: notes,
        include: errors.length === 0
      });
    }
    if (!rows.length) return { error: "The file has a header but no client rows.", rows: [] };
    return { error: "", rows: rows };
  }

  function uniqueClientId(name, existing) {
    var base = String(name || "client").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
    if (!base) base = "client";
    var taken = {};
    (existing || []).forEach(function (client) {
      if (client && client.id) taken[client.id] = true;
    });
    if (!taken[base]) return base;
    var n = 2;
    while (taken[base + "-" + n]) n += 1;
    return base + "-" + n;
  }

  function rosterClient(row, settings, existing, now) {
    var today = now || new Date();
    var id = uniqueClientId(row.name, existing);
    var items = (row.items || []).map(function (item, index) {
      var copy = blankItem(item.docType, item.label, item.payer);
      copy.id = id + "-" + (index + 1);
      return copy;
    });
    var fromDocs = (row.notes || []).some(function (note) {
      return note.indexOf("Missing Docs") !== -1;
    });
    return {
      id: id,
      name: row.name,
      entityName: "",
      filing: row.filing || "1040",
      email: row.email,
      phone: "",
      preparer: row.preparer || "Unassigned",
      stage: "requested",
      taxYear: Number(settings && settings.taxYear) || 2026,
      requestedAt: formatISODate(today),
      profile: fromDocs
        ? "Imported from a client roster. The checklist is the Missing Docs list."
        : "Imported from a client roster. The checklist was generated from the entity type.",
      checklist: items,
      sentReminders: [],
      activity: [{
        id: id + "-a1",
        at: today.toISOString(),
        text: "Imported from a CSV roster. " + items.length + (items.length === 1 ? " document is" : " documents are") + " outstanding."
      }]
    };
  }

  function sampleRosterCSV() {
    return [
      "Client Name,Email,Entity Type,Preparer,Missing Docs",
      "\"Chen, Maya\",maya.chen@example.com,1040,Alicia Romero,\"W-2; 1099-INT; Charitable receipts\"",
      "Jordan Hale,jordan.hale@example.com,Schedule C,Ben Cho,",
      "\"Northwind Studio LLC\",sam.okonkwo@example.com,1120-S,Ben Cho,\"Officer W-2; Profit and loss; Schedule K-1\"",
      "\"Cedar Wharf LP\",books@cedarwharf.example,1065,\"Ivers, Naomi\",",
      ""
    ].join("\r\n");
  }

  function exportRosterRows(clients) {
    var rows = [[
      "Client Name", "Email", "Entity Type", "Preparer", "Stage",
      "Received", "Total", "Completion", "Missing Documents"
    ]];
    (clients || []).forEach(function (client) {
      var got = receivedCount(client);
      var total = (client.checklist || []).length;
      var pct = total ? Math.round(got / total * 100) + "%" : "0%";
      var missing = outstandingItems(client).map(function (item) {
        return item.payer ? item.label + " — " + item.payer : item.label;
      }).join("; ");
      rows.push([
        client.name || "",
        client.email || "",
        client.filing || "",
        client.preparer || "",
        stageLabel(client.stage),
        String(got),
        String(total),
        pct,
        missing
      ]);
    });
    return rows;
  }

  function exportFilename(date) {
    return "docchase-missing-docs-" + formatISODate(date || new Date()) + ".csv";
  }

  function greetingName(name) {
    var text = String(name || "").trim();
    if (!text) return "there";
    var comma = text.split(",");
    if (comma.length >= 2 && comma[1].trim()) return comma[1].trim().split(/\s+/)[0];
    return text.split(/\s+/)[0];
  }

  function handoffMessage(client, firmName, options) {
    options = options || {};
    var lines = missingLines(client);
    var firm = String(firmName || "").trim() || "Your firm";
    var year = client.taxYear;
    var first = greetingName(client.name);
    var subject = "Missing " + year + " tax documents — " + firm;
    if (!lines.length) {
      return { ready: false, lines: [], subject: subject, body: "" };
    }
    var bullets = lines.map(function (line) { return "• " + line; }).join("\n");
    var parts = [
      "Hello " + first + ",",
      "",
      firm + " still needs these documents for your " + year + " return:",
      "",
      bullets,
      "",
      "This note lists only what is still missing. Once each item is in, you will not be asked for it again."
    ];
    var link = String(options.checklistUrl || "").trim();
    if (options.includeLink && link) {
      parts.push("");
      parts.push("You can review the current checklist here:");
      parts.push(link);
      parts.push("That page is a snapshot from the firm. Email the files to the office. DocChase does not receive uploads.");
    }
    parts.push("");
    parts.push(firm);
    return { ready: true, lines: lines, subject: subject, body: parts.join("\n") };
  }

  var ADD_ENTITY_CHOICES = [
    { value: "1040", label: "1040", filing: "1040", key: "1040" },
    { value: "Schedule C", label: "Schedule C", filing: "Schedule C", key: "schedule-c" },
    { value: "1120-S", label: "1120-S", filing: "1120-S", key: "1120-s" },
    { value: "1065", label: "1065", filing: "1065", key: "1065" }
  ];

  function addEntityChoices() {
    return ADD_ENTITY_CHOICES.slice();
  }

  function filingForEntityChoice(value) {
    var raw = String(value || "").trim();
    for (var i = 0; i < ADD_ENTITY_CHOICES.length; i += 1) {
      if (ADD_ENTITY_CHOICES[i].value === raw) return ADD_ENTITY_CHOICES[i].filing;
    }
    var entity = normalizeEntity(raw);
    return ENTITY_TITLES[entity.key] ? raw || ENTITY_TITLES[entity.key] : raw || "1040";
  }

  function itemsFromCustomDocs(text) {
    return splitDocs(text).map(function (docName) {
      var mapped = mapDocName(docName);
      return blankItem(mapped.docType, mapped.label, mapped.payer);
    });
  }

  function assignItemIds(clientId, items, existingItems) {
    var taken = {};
    (existingItems || []).forEach(function (item) {
      if (item && item.id) taken[item.id] = true;
    });
    return (items || []).map(function (item, index) {
      var copy = blankItem(item.docType || "other", item.label, item.payer);
      var n = index + 1;
      var id = clientId + "-" + n;
      while (taken[id]) {
        n += 1;
        id = clientId + "-" + n;
      }
      taken[id] = true;
      copy.id = id;
      return copy;
    });
  }

  function emailTaken(email, clients, exceptId) {
    var key = String(email || "").trim().toLowerCase();
    if (!key) return false;
    for (var i = 0; i < (clients || []).length; i += 1) {
      var client = clients[i];
      if (exceptId && client.id === exceptId) continue;
      if (String(client.email || "").trim().toLowerCase() === key) return true;
    }
    return false;
  }

  function validateClientFields(input, clients, exceptId) {
    input = input || {};
    var errors = {};
    var name = String(input.name || "").trim();
    var email = String(input.email || "").trim();
    var preparer = String(input.preparer || "").trim();
    if (!name) errors.name = "Enter the client name.";
    if (!validEmail(email)) errors.email = "Enter a valid email address.";
    else if (emailTaken(email, clients, exceptId)) errors.email = "That email is already on the client list.";
    if (!preparer) errors.preparer = "Choose or enter a preparer.";
    return {
      ok: !errors.name && !errors.email && !errors.preparer,
      errors: errors,
      name: name,
      email: email,
      preparer: preparer,
      entityType: String(input.entityType || input.filing || "1040").trim() || "1040",
      customDocs: String(input.customDocs || "").trim()
    };
  }

  function createClient(input, settings, existing, now) {
    var checked = validateClientFields(input, existing);
    if (!checked.ok) return { ok: false, errors: checked.errors, client: null };
    var today = now || new Date();
    var id = uniqueClientId(checked.name, existing);
    var entity = normalizeEntity(checked.entityType);
    var customItems = itemsFromCustomDocs(checked.customDocs);
    var fromCustom = customItems.length > 0;
    var items = assignItemIds(id, fromCustom ? customItems : templateItems(entity.key));
    var filing = filingForEntityChoice(checked.entityType);
    var client = {
      id: id,
      name: checked.name,
      entityName: "",
      filing: filing,
      email: checked.email,
      phone: "",
      preparer: checked.preparer,
      stage: "requested",
      taxYear: Number(settings && settings.taxYear) || 2026,
      requestedAt: formatISODate(today),
      profile: fromCustom
        ? "Added in this browser. The checklist is the custom starting list."
        : "Added in this browser. The checklist was generated from the entity type.",
      checklist: items,
      sentReminders: [],
      activity: [{
        id: id + "-a1",
        at: today.toISOString(),
        text: "Client added. " + items.length + (items.length === 1 ? " document is" : " documents are") + " outstanding."
      }]
    };
    return { ok: true, errors: {}, client: client };
  }

  function applyClientEdits(client, input, clients) {
    var checked = validateClientFields(input, clients, client && client.id);
    if (!client) return { ok: false, errors: { name: "That client is not in this browser." } };
    if (!checked.ok) return { ok: false, errors: checked.errors };
    var changes = [];
    if (client.name !== checked.name) changes.push("name");
    if (client.email !== checked.email) changes.push("email");
    var filing = filingForEntityChoice(checked.entityType);
    if (client.filing !== filing) changes.push("entity type");
    if (client.preparer !== checked.preparer) changes.push("preparer");
    client.name = checked.name;
    client.email = checked.email;
    client.filing = filing;
    client.preparer = checked.preparer;
    return { ok: true, errors: {}, changes: changes };
  }

  function addChecklistItem(client, label, payer) {
    if (!client) return { ok: false, error: "That client is not in this browser." };
    var text = String(label || "").trim();
    if (!text) return { ok: false, error: "Enter a document label or form name." };
    var mapped = mapDocName(text);
    var source = String(payer || "").trim() || mapped.payer || "";
    var itemLabel = mapped.label || text;
    if (mapped.payer && !String(payer || "").trim()) itemLabel = mapped.label;
    var item = blankItem(mapped.docType, itemLabel, source);
    var assigned = assignItemIds(client.id, [item], client.checklist);
    client.checklist = (client.checklist || []).concat(assigned);
    syncStage(client);
    return { ok: true, item: assigned[0] };
  }

  function removeChecklistItem(client, itemId) {
    if (!client) return { ok: false, error: "That client is not in this browser." };
    var found = null;
    var next = [];
    (client.checklist || []).forEach(function (item) {
      if (item.id === itemId) found = item;
      else next.push(item);
    });
    if (!found) return { ok: false, error: "That document is not on this checklist." };
    client.checklist = next;
    syncStage(client);
    return { ok: true, item: found };
  }

  function itemDisplayName(item) {
    if (!item) return "";
    return item.payer ? item.label + " — " + item.payer : item.label;
  }

  function bytesToBinary(bytes) {
    var chunk = 0x8000;
    var parts = [];
    for (var i = 0; i < bytes.length; i += chunk) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
    }
    return parts.join("");
  }

  function utf8ToBase64Url(text) {
    var encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    var bytes;
    if (encoder) bytes = encoder.encode(String(text || ""));
    else {
      var encoded = unescape(encodeURIComponent(String(text || "")));
      bytes = new Uint8Array(encoded.length);
      for (var i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
    }
    var b64 = typeof btoa === "function"
      ? btoa(bytesToBinary(bytes))
      : Buffer.from(bytes).toString("base64");
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToUtf8(value) {
    var raw = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    if (!raw) throw new Error("empty");
    while (raw.length % 4) raw += "=";
    var bin;
    if (typeof atob === "function") bin = atob(raw);
    else bin = Buffer.from(raw, "base64").toString("binary");
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(bytes);
    var escaped = "";
    for (var j = 0; j < bytes.length; j += 1) escaped += "%" + ("0" + bytes[j].toString(16)).slice(-2);
    return decodeURIComponent(escaped);
  }

  function clientSnapshot(client, settings) {
    settings = settings || {};
    var outstanding = outstandingItems(client).map(itemDisplayName);
    var received = (client.checklist || []).filter(function (item) {
      return item.status === "received";
    }).map(itemDisplayName);
    var payload = {
      v: 1,
      f: String(settings.firmName || "").trim() || "Your firm",
      n: greetingName(client.name),
      y: Number(client.taxYear) || Number(settings.taxYear) || 2026,
      d: String(settings.taxDeadline || "").slice(0, 10),
      o: outstanding,
      r: received
    };
    var reply = String(settings.replyToEmail || "").trim();
    if (reply) payload.e = reply;
    return payload;
  }

  function encodeClientSnapshot(payload) {
    return utf8ToBase64Url(JSON.stringify(payload));
  }

  function decodeClientSnapshot(hash) {
    var raw = String(hash || "");
    var marker = raw.indexOf("d=");
    var token = marker === -1 ? raw.replace(/^#/, "") : raw.slice(marker + 2);
    token = token.split("&")[0].split("#")[0].trim();
    if (!token) return { ok: false, error: "missing", payload: null };
    try {
      var parsed = JSON.parse(base64UrlToUtf8(token));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, error: "malformed", payload: null };
      }
      var firm = String(parsed.f || parsed.firmName || "").trim();
      var first = String(parsed.n || parsed.firstName || "").trim();
      var year = Number(parsed.y != null ? parsed.y : parsed.taxYear);
      var deadline = String(parsed.d || parsed.deadline || "").slice(0, 10);
      var outstanding = parsed.o || parsed.outstanding;
      var received = parsed.r || parsed.received;
      if (!firm || !first || !isFinite(year) || year < 2000 || year > 2100) {
        return { ok: false, error: "malformed", payload: null };
      }
      if (!Array.isArray(outstanding) || !Array.isArray(received)) {
        return { ok: false, error: "malformed", payload: null };
      }
      var reply = String(parsed.e || parsed.replyToEmail || "").trim();
      if (reply && !validEmail(reply)) reply = "";
      return {
        ok: true,
        error: "",
        payload: {
          firmName: firm,
          replyToEmail: reply,
          firstName: first,
          taxYear: year,
          deadline: deadline,
          outstanding: outstanding.map(function (line) { return String(line || "").trim(); }).filter(Boolean),
          received: received.map(function (line) { return String(line || "").trim(); }).filter(Boolean)
        }
      };
    } catch (err) {
      return { ok: false, error: "malformed", payload: null };
    }
  }

  function clientViewUrl(baseHref, payload) {
    var root = String(baseHref || "");
    if (root.slice(-1) !== "/") root += "/";
    return root + "#d=" + encodeClientSnapshot(payload);
  }

  function clientMailto(payload) {
    var firm = payload.firmName || "the firm";
    var year = payload.taxYear;
    var missing = payload.outstanding || [];
    var subject = year + " tax documents for " + firm;
    var lines = [
      "Hello,",
      "",
      "Attached are documents for my " + year + " return with " + firm + "."
    ];
    if (missing.length) {
      lines.push("");
      lines.push("The checklist still lists:");
      missing.forEach(function (line) { lines.push("• " + line); });
    } else {
      lines.push("");
      lines.push("The checklist currently shows nothing outstanding.");
    }
    lines.push("");
    lines.push("Thank you.");
    var recipient = payload.replyToEmail && validEmail(payload.replyToEmail) ? payload.replyToEmail : "";
    return {
      href: "mailto:" + recipient +
        "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(lines.join("\n")),
      subject: subject,
      body: lines.join("\n"),
      recipient: recipient
    };
  }

  function backupPayload(state, now) {
    return {
      kind: "docchase-backup",
      version: 1,
      exportedAt: (now || new Date()).toISOString(),
      settings: state.settings,
      clients: state.clients
    };
  }

  function backupFilename(date) {
    return "docchase-backup-" + formatISODate(date || new Date()) + ".json";
  }

  function validateBackup(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "That file is not a DocChase backup object." };
    }
    var settings = parsed.settings;
    var clients = parsed.clients;
    if (parsed.kind && parsed.kind !== "docchase-backup") {
      return { ok: false, error: "That JSON file is not a DocChase workspace backup." };
    }
    if (parsed.version != null && Number(parsed.version) !== 1) {
      return { ok: false, error: "This backup version is not supported." };
    }
    if (!settings || typeof settings !== "object") {
      return { ok: false, error: "The backup is missing firm settings." };
    }
    if (!settings.cadence || typeof settings.cadence !== "object") {
      return { ok: false, error: "The backup is missing reminder cadence settings." };
    }
    if (!String(settings.firmName || "").trim()) {
      return { ok: false, error: "The backup is missing a firm name." };
    }
    if (!Array.isArray(clients)) {
      return { ok: false, error: "The backup is missing the client list." };
    }
    for (var i = 0; i < clients.length; i += 1) {
      var client = clients[i];
      if (!client || typeof client !== "object") {
        return { ok: false, error: "Client " + (i + 1) + " is not a valid record." };
      }
      if (!String(client.id || "").trim() || !String(client.name || "").trim()) {
        return { ok: false, error: "Client " + (i + 1) + " is missing an id or name." };
      }
      if (!Array.isArray(client.checklist)) {
        return { ok: false, error: client.name + " is missing a checklist." };
      }
    }
    return {
      ok: true,
      error: "",
      state: {
        version: 1,
        settings: settings,
        clients: clients
      }
    };
  }

  root.DocChase = {
    STAGES: STAGES,
    DOC_TYPES: DOC_TYPES,
    stageLabel: stageLabel,
    parseISODate: parseISODate,
    formatISODate: formatISODate,
    formatLong: formatLong,
    formatWhen: formatWhen,
    daysUntil: daysUntil,
    outstandingItems: outstandingItems,
    isComplete: isComplete,
    receivedCount: receivedCount,
    syncStage: syncStage,
    planReminders: planReminders,
    missingLines: missingLines,
    reminderContent: reminderContent,
    classifyFile: classifyFile,
    detectYear: detectYear,
    clientMeta: clientMeta,
    csvEscape: csvEscape,
    toCSV: toCSV,
    parseCSV: parseCSV,
    normalizeEntity: normalizeEntity,
    mapDocName: mapDocName,
    interpretRoster: interpretRoster,
    rosterClient: rosterClient,
    sampleRosterCSV: sampleRosterCSV,
    exportRosterRows: exportRosterRows,
    exportFilename: exportFilename,
    handoffMessage: handoffMessage,
    greetingName: greetingName,
    addEntityChoices: addEntityChoices,
    itemsFromCustomDocs: itemsFromCustomDocs,
    validateClientFields: validateClientFields,
    createClient: createClient,
    applyClientEdits: applyClientEdits,
    addChecklistItem: addChecklistItem,
    removeChecklistItem: removeChecklistItem,
    itemDisplayName: itemDisplayName,
    clientSnapshot: clientSnapshot,
    encodeClientSnapshot: encodeClientSnapshot,
    decodeClientSnapshot: decodeClientSnapshot,
    clientViewUrl: clientViewUrl,
    clientMailto: clientMailto,
    backupPayload: backupPayload,
    backupFilename: backupFilename,
    validateBackup: validateBackup,
    validEmail: validEmail
  };
})(typeof window !== "undefined" ? window : globalThis);
