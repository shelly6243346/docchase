/* Client-facing checklist snapshot. Reads only the URL hash. Nothing is uploaded. */
(function () {
  "use strict";

  function text(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function formatDeadline(iso) {
    var date = DocChase.parseISODate(iso);
    if (isNaN(date.getTime())) return "Filing deadline not set";
    return "Federal due date " + DocChase.formatLong(date);
  }

  function fillList(listId, emptyId, items, ordered) {
    var list = document.getElementById(listId);
    var empty = document.getElementById(emptyId);
    list.innerHTML = "";
    if (!items.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    items.forEach(function (line) {
      var li = document.createElement("li");
      li.textContent = line;
      list.appendChild(li);
    });
    if (ordered) list.setAttribute("aria-label", items.length + " documents still needed");
  }

  function showFallback() {
    document.getElementById("fallback").hidden = false;
    document.getElementById("checklist").hidden = true;
    document.title = "Checklist link · DocChase";
    text("firm-kicker", "Client checklist");
  }

  function render() {
    var decoded = DocChase.decodeClientSnapshot(location.hash);
    if (!decoded.ok) {
      showFallback();
      return;
    }
    var payload = decoded.payload;
    var received = payload.received.length;
    var outstanding = payload.outstanding.length;
    var total = received + outstanding;
    var pct = total ? Math.round(received / total * 100) : 0;
    document.getElementById("fallback").hidden = true;
    document.getElementById("checklist").hidden = false;
    document.title = payload.firmName + " · " + payload.taxYear + " checklist";
    text("firm-kicker", payload.firmName);
    text("hello", payload.firstName + ", here is your " + payload.taxYear + " checklist");
    text("meta", "Tax year " + payload.taxYear + " · " + formatDeadline(payload.deadline));
    text("progress-label", received + " of " + total + " received");
    text("progress-open", outstanding ? outstanding + " still needed" : "Nothing outstanding");
    var bar = document.getElementById("progress-bar");
    bar.setAttribute("aria-valuenow", String(pct));
    bar.setAttribute("aria-valuetext", received + " of " + total + " received");
    document.getElementById("progress-fill").style.width = pct + "%";
    fillList("needed-list", "needed-empty", payload.outstanding, true);
    fillList("received-list", "received-empty", payload.received, false);
    var mail = DocChase.clientMailto(payload);
    var cta = document.getElementById("email-cta");
    cta.href = mail.href;
    cta.textContent = "Email documents to " + payload.firmName;
  }

  document.getElementById("print-btn").addEventListener("click", function () {
    window.print();
  });
  document.getElementById("skip-link").addEventListener("click", function (event) {
    event.preventDefault();
    var main = document.getElementById("main");
    if (main) main.focus();
  });
  window.addEventListener("hashchange", function () {
    if (location.hash === "#main") return;
    render();
  });
  render();
})();
